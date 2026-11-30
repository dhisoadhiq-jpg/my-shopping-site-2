-- Business logic: orders, stock, search, dashboard, staff and audit.
-- Functions that change orders or stock are the only way to change them.

-- ---------------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------------
create or replace function public.request_ip()
returns text
language sql
stable
set search_path = ''
as $$
  select left(split_part(coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for',
    nullif(current_setting('request.headers', true), '')::json ->> 'x-real-ip',
    ''), ',', 1), 64)
$$;

create or replace function public.request_user_agent()
returns text
language sql
stable
set search_path = ''
as $$
  select left(nullif(current_setting('request.headers', true), '')::json ->> 'user-agent', 300)
$$;

create or replace function public.write_audit(
  p_action text, p_entity text, p_entity_id text, p_before jsonb, p_after jsonb, p_actor uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, action, entity, entity_id, before, after, ip, user_agent)
  values (coalesce(p_actor, (select auth.uid())), p_action, p_entity, p_entity_id, p_before, p_after,
          nullif(public.request_ip(), ''), public.request_user_agent());
end;
$$;

-- Row-change audit for staff-managed tables.
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' then
    -- Stock is audited through stock_movements; skip updates that only touch it.
    if (v_old - 'stock' - 'updated_at' - 'search_vector') = (v_new - 'stock' - 'updated_at' - 'search_vector') then
      return new;
    end if;
  end if;
  perform public.write_audit(
    lower(tg_op), tg_table_name,
    coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'key', v_old ->> 'key', v_new ->> 'user_id', v_old ->> 'user_id'),
    v_old - 'search_vector', v_new - 'search_vector'
  );
  return coalesce(new, old);
end;
$$;

create trigger audit_categories after insert or update or delete on public.categories for each row execute function public.audit_row_change();
create trigger audit_products after insert or update or delete on public.products for each row execute function public.audit_row_change();
create trigger audit_variants after insert or update or delete on public.product_variants for each row execute function public.audit_row_change();
create trigger audit_images after insert or delete on public.product_images for each row execute function public.audit_row_change();
create trigger audit_settings after insert or update or delete on public.settings for each row execute function public.audit_row_change();
create trigger audit_delivery_areas after insert or update or delete on public.delivery_areas for each row execute function public.audit_row_change();
create trigger audit_bank_accounts after insert or update or delete on public.bank_accounts for each row execute function public.audit_row_change();
create trigger audit_staff after insert or update or delete on public.staff_members for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------------
-- Settings helpers
-- ---------------------------------------------------------------------------
create or replace function public.setting_int(p_key text, p_default integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select (value #>> '{}')::integer from public.settings where key = p_key), p_default)
$$;

create or replace function public.next_order_number()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select coalesce((select value #>> '{}' from public.settings where key = 'order_prefix'), 'FH')
    || '-' || to_char(now() at time zone 'Indian/Maldives', 'YYYY')
    || '-' || lpad(nextval('public.order_number_seq')::text, 6, '0')
$$;

-- ---------------------------------------------------------------------------
-- Rate limiting (fixed window). Returns true when the request is allowed.
-- ---------------------------------------------------------------------------
create or replace function public.rate_limit_hit(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count integer;
begin
  insert into public.rate_limits as r (key, window_start, count)
  values (left(p_key, 200), v_window, 1)
  on conflict (key, window_start) do update set count = r.count + 1
  returning count into v_count;
  return v_count <= p_max;
end;
$$;

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------

-- Places an order. Called only by the server (service role) after it has
-- checked the bot challenge and rate limits. Prices come from the database.
create or replace function public.place_order(
  p_user_id uuid,
  p_items jsonb,          -- [{ "variant_id": uuid, "quantity": int }]
  p_contact jsonb,        -- { "name", "email", "phone" }
  p_delivery jsonb,       -- { "area_id", "island", "address_line", "notes" }
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.orders;
  v_order_id uuid := gen_random_uuid();
  v_area public.delivery_areas;
  v_subtotal integer := 0;
  v_line record;
  v_count integer;
  v_number text;
  v_due timestamptz;
  v_cart jsonb;
begin
  select * into v_existing from public.orders where idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
                              'total', v_existing.total, 'payment_due_at', v_existing.payment_due_at, 'duplicate', true);
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART' using errcode = 'P0001';
  end if;

  -- Merge duplicate lines and validate quantities.
  select coalesce(jsonb_agg(jsonb_build_object('variant_id', m.variant_id, 'quantity', m.quantity)), '[]'::jsonb)
  into v_cart
  from (
    select (i ->> 'variant_id')::uuid as variant_id, sum((i ->> 'quantity')::integer)::integer as quantity
    from jsonb_array_elements(p_items) i
    group by 1
  ) m;

  select count(*) into v_count from jsonb_to_recordset(v_cart) as c(variant_id uuid, quantity integer);
  if v_count > 50 then raise exception 'TOO_MANY_ITEMS' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_to_recordset(v_cart) as c(variant_id uuid, quantity integer) where c.quantity < 1 or c.quantity > 99) then
    raise exception 'BAD_QUANTITY' using errcode = 'P0001';
  end if;

  select * into v_area from public.delivery_areas where id = (p_delivery ->> 'area_id')::uuid and is_active;
  if not found then raise exception 'BAD_DELIVERY_AREA' using errcode = 'P0001'; end if;

  -- Lock the variant rows in a fixed order so concurrent checkouts cannot oversell.
  perform 1 from public.product_variants v where v.id in (select c.variant_id from jsonb_to_recordset(v_cart) as c(variant_id uuid, quantity integer)) order by v.id for update;

  for v_line in
    select c.variant_id, c.quantity, v.price, v.stock, v.sku, v.options, v.is_active,
           p.id as product_id, p.name as product_name, p.status, cat.is_active as category_active,
           (select pi.path from public.product_images pi
             where pi.id = v.image_id or (v.image_id is null and pi.product_id = p.id)
             order by (pi.id = v.image_id) desc nulls last, pi.position limit 1) as image_path
    from jsonb_to_recordset(v_cart) as c(variant_id uuid, quantity integer)
    left join public.product_variants v on v.id = c.variant_id
    left join public.products p on p.id = v.product_id
    left join public.categories cat on cat.id = p.category_id
  loop
    if v_line.product_id is null or not coalesce(v_line.is_active, false) or v_line.status <> 'active' or not coalesce(v_line.category_active, false) then
      raise exception 'UNAVAILABLE:%', coalesce(v_line.product_name, 'An item') using errcode = 'P0001';
    end if;
    if v_line.stock < v_line.quantity then
      raise exception 'OUT_OF_STOCK:%', v_line.product_name ||
        case when v_line.options <> '{}'::jsonb
          then ' (' || (select string_agg(value, ', ') from jsonb_each_text(v_line.options)) || ')' else '' end
        || ' - only ' || v_line.stock || ' left' using errcode = 'P0001';
    end if;
    v_subtotal := v_subtotal + v_line.price * v_line.quantity;
  end loop;

  v_number := public.next_order_number();
  v_due := now() + make_interval(hours => public.setting_int('payment_window_hours', 48));

  insert into public.orders (
    id, order_number, user_id, customer_name, email, phone,
    delivery_area_id, delivery_area_name, island, address_line, delivery_notes,
    subtotal, delivery_fee, total, status, payment_due_at, idempotency_key, notified_status
  ) values (
    v_order_id, v_number, p_user_id,
    left(trim(p_contact ->> 'name'), 120), lower(left(trim(p_contact ->> 'email'), 254)), left(trim(p_contact ->> 'phone'), 20),
    v_area.id, v_area.name, left(trim(p_delivery ->> 'island'), 80), left(trim(p_delivery ->> 'address_line'), 300),
    nullif(left(trim(coalesce(p_delivery ->> 'notes', '')), 500), ''),
    v_subtotal, v_area.fee, v_subtotal + v_area.fee, 'pending', v_due, p_idempotency_key, 'pending'
  );

  insert into public.order_items (order_id, variant_id, product_id, product_name, sku, options, image_path, unit_price, quantity, line_total)
  select v_order_id, v.id, p.id, p.name, v.sku, v.options,
         (select pi.path from public.product_images pi
           where pi.id = v.image_id or (v.image_id is null and pi.product_id = p.id)
           order by (pi.id = v.image_id) desc nulls last, pi.position limit 1),
         v.price, c.quantity, v.price * c.quantity
  from jsonb_to_recordset(v_cart) as c(variant_id uuid, quantity integer)
  join public.product_variants v on v.id = c.variant_id
  join public.products p on p.id = v.product_id;

  with upd as (
    update public.product_variants v set stock = v.stock - c.quantity
    from jsonb_to_recordset(v_cart) as c(variant_id uuid, quantity integer) where v.id = c.variant_id
    returning v.id, c.quantity, v.stock
  )
  insert into public.stock_movements (variant_id, change, stock_after, reason, order_id, actor_id)
  select id, -quantity, stock, 'order', v_order_id, p_user_id from upd;

  insert into public.order_status_history (order_id, from_status, to_status, actor_id, note)
  values (v_order_id, null, 'pending', p_user_id, 'Order placed');

  return jsonb_build_object('order_id', v_order_id, 'order_number', v_number,
                            'total', v_subtotal + v_area.fee, 'payment_due_at', v_due, 'duplicate', false);
end;
$$;

-- Internal status change. Callers check permissions first.
create or replace function public.apply_order_status(
  p_order_id uuid, p_to public.order_status, p_actor uuid, p_reason text, p_note text
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_from public.order_status;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002'; end if;
  v_from := v_order.status;

  if not (
    (v_from = 'pending' and p_to in ('slip_uploaded', 'rejected')) or
    (v_from = 'slip_uploaded' and p_to in ('approved', 'pending', 'rejected')) or
    (v_from = 'approved' and p_to in ('delivered', 'rejected'))
  ) then
    raise exception 'BAD_TRANSITION:% to %', v_from, p_to using errcode = 'P0001';
  end if;

  if p_to = 'rejected' then
    if p_reason is null or p_reason not in (
      'payment_not_received', 'payment_window_expired', 'slip_invalid', 'amount_mismatch',
      'out_of_stock', 'customer_request', 'cannot_fulfil', 'other') then
      raise exception 'REASON_REQUIRED' using errcode = 'P0001';
    end if;
    -- Give the reserved stock back.
    with upd as (
      update public.product_variants v set stock = v.stock + i.quantity
      from public.order_items i
      where i.order_id = p_order_id and i.variant_id = v.id
      returning v.id, i.quantity, v.stock
    )
    insert into public.stock_movements (variant_id, change, stock_after, reason, order_id, actor_id, note)
    select id, quantity, stock, 'release', p_order_id, p_actor, 'Order ' || v_order.order_number || ' rejected' from upd;

    update public.orders set status = 'rejected', reject_reason = p_reason,
      reject_note = nullif(left(p_note, 1000), ''), rejected_at = now()
    where id = p_order_id returning * into v_order;
  elsif p_to = 'approved' then
    if not exists (select 1 from public.payment_slips where order_id = p_order_id and is_current) then
      raise exception 'NO_SLIP' using errcode = 'P0001';
    end if;
    update public.orders set status = 'approved', approved_at = now() where id = p_order_id returning * into v_order;
  elsif p_to = 'delivered' then
    update public.orders set status = 'delivered', delivered_at = now() where id = p_order_id returning * into v_order;
  elsif p_to = 'pending' then
    -- Slip sent back: customer must upload a new one; give them 24 more hours.
    if coalesce(trim(p_note), '') = '' then raise exception 'NOTE_REQUIRED' using errcode = 'P0001'; end if;
    update public.payment_slips set is_current = false where order_id = p_order_id;
    update public.orders set status = 'pending', payment_due_at = greatest(payment_due_at, now()) + interval '24 hours',
      reminder_sent_at = null
    where id = p_order_id returning * into v_order;
  elsif p_to = 'slip_uploaded' then
    update public.orders set status = 'slip_uploaded' where id = p_order_id returning * into v_order;
  end if;

  insert into public.order_status_history (order_id, from_status, to_status, actor_id, note)
  values (p_order_id, v_from, p_to, p_actor,
          nullif(concat_ws(' - ', case when p_to = 'rejected' then replace(p_reason, '_', ' ') end, nullif(trim(p_note), '')), ''));

  perform public.write_audit('status:' || p_to, 'orders', p_order_id::text,
    jsonb_build_object('status', v_from), jsonb_build_object('status', p_to, 'reason', p_reason, 'note', p_note), p_actor);

  return v_order;
end;
$$;

-- Staff status change, with permission checks.
create or replace function public.set_order_status(
  p_order_id uuid, p_to public.order_status, p_reason text default null, p_note text default null
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  if not public.has_permission('orders.manage') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_order from public.orders where id = p_order_id;
  if not found then raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002'; end if;

  if p_to = 'slip_uploaded' then
    raise exception 'BAD_TRANSITION:only customers upload slips' using errcode = 'P0001';
  end if;
  if v_order.status = 'approved' and p_to = 'rejected' and not public.has_permission('settings.manage') then
    raise exception 'FORBIDDEN:only a Super Admin can reject an approved order' using errcode = '42501';
  end if;
  if p_to = 'approved' and v_order.user_id = (select auth.uid()) then
    raise exception 'FORBIDDEN:you cannot approve your own order' using errcode = '42501';
  end if;

  return public.apply_order_status(p_order_id, p_to, (select auth.uid()), p_reason, p_note);
end;
$$;

-- Records a bank slip. Called by the server after it has checked who may
-- upload for this order and has stored the file.
create or replace function public.attach_slip(
  p_order_id uuid, p_path text, p_mime text, p_size integer,
  p_transfer_ref text, p_transfer_date date, p_actor uuid
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_order.status not in ('pending', 'slip_uploaded') then
    raise exception 'SLIP_NOT_ALLOWED' using errcode = 'P0001';
  end if;

  update public.payment_slips set is_current = false where order_id = p_order_id;
  insert into public.payment_slips (order_id, path, mime, size_bytes, transfer_ref, transfer_date, uploaded_by, is_current)
  values (p_order_id, p_path, p_mime, p_size, nullif(left(trim(coalesce(p_transfer_ref, '')), 80), ''), p_transfer_date, p_actor, true);

  if v_order.status = 'pending' then
    v_order := public.apply_order_status(p_order_id, 'slip_uploaded', p_actor, null, 'Bank slip uploaded');
  else
    insert into public.order_status_history (order_id, from_status, to_status, actor_id, note)
    values (p_order_id, 'slip_uploaded', 'slip_uploaded', p_actor, 'Bank slip replaced');
  end if;
  return v_order;
end;
$$;

-- Staff edit of delivery details before delivery.
create or replace function public.update_order_delivery(
  p_order_id uuid, p_island text, p_address_line text, p_notes text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.orders;
begin
  if not public.has_permission('orders.manage') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into v_before from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_before.status in ('delivered', 'rejected') then raise exception 'ORDER_CLOSED' using errcode = 'P0001'; end if;
  update public.orders set island = left(trim(p_island), 80), address_line = left(trim(p_address_line), 300),
    delivery_notes = nullif(left(trim(coalesce(p_notes, '')), 500), '')
  where id = p_order_id;
  perform public.write_audit('update_delivery', 'orders', p_order_id::text,
    jsonb_build_object('island', v_before.island, 'address_line', v_before.address_line, 'delivery_notes', v_before.delivery_notes),
    jsonb_build_object('island', p_island, 'address_line', p_address_line, 'delivery_notes', p_notes));
end;
$$;

-- Unpaid orders past their deadline are rejected and their stock released.
create or replace function public.expire_unpaid_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select id from public.orders where status = 'pending' and payment_due_at < now() order by payment_due_at limit 500
  loop
    perform public.apply_order_status(v_id, 'rejected', null, 'payment_window_expired', 'Payment not received in time');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- A signed-in customer claims guest orders placed with their verified email.
create or replace function public.claim_guest_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_count integer;
begin
  select lower(email) into v_email from auth.users
  where id = (select auth.uid()) and email_confirmed_at is not null;
  if v_email is null then return 0; end if;
  update public.orders set user_id = (select auth.uid()) where user_id is null and lower(email) = v_email;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Stock
-- ---------------------------------------------------------------------------
create or replace function public.adjust_stock(
  p_variant_id uuid, p_change integer, p_reason public.stock_reason, p_note text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stock integer;
begin
  if not public.has_permission('stock.adjust') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_change = 0 or abs(p_change) > 100000 then raise exception 'BAD_CHANGE' using errcode = 'P0001'; end if;
  if p_reason not in ('adjustment', 'restock', 'correction') then raise exception 'BAD_REASON' using errcode = 'P0001'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'NOTE_REQUIRED' using errcode = 'P0001'; end if;

  update public.product_variants set stock = stock + p_change where id = p_variant_id returning stock into v_stock;
  if not found then raise exception 'VARIANT_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_stock < 0 then raise exception 'STOCK_BELOW_ZERO' using errcode = 'P0001'; end if;

  insert into public.stock_movements (variant_id, change, stock_after, reason, actor_id, note)
  values (p_variant_id, p_change, v_stock, p_reason, (select auth.uid()), left(trim(p_note), 500));
  return v_stock;
end;
$$;

-- ---------------------------------------------------------------------------
-- Catalog search
-- ---------------------------------------------------------------------------

-- Category id plus its sub-categories.
create or replace function public.category_tree_ids(p_slug text)
returns uuid[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(c.id), '{}')
  from public.categories c
  where c.slug = p_slug
     or c.parent_id = (select id from public.categories where slug = p_slug)
$$;

create or replace function public.search_products(
  p_query text default null,
  p_category text default null,
  p_min_price integer default null,
  p_max_price integer default null,
  p_in_stock boolean default false,
  p_on_sale boolean default false,
  p_options jsonb default '{}',   -- { "Size": ["M", "L"], "Colour": ["Red"] }
  p_sort text default 'relevance',
  p_limit integer default 24,
  p_offset integer default 0,
  p_featured boolean default false
)
returns table (
  id uuid, name text, slug text, brand text, min_price integer, max_compare_price integer,
  in_stock boolean, image_path text, image_alt text, category_name text, total_count bigint
)
language sql
stable
set search_path = ''
as $$
  with q as (
    select nullif(left(trim(coalesce(p_query, '')), 100), '') as text
  ),
  cats as (
    select case when p_category is null then null else public.category_tree_ids(p_category) end as ids
  ),
  matched_variants as (
    select v.*
    from public.product_variants v
    where v.is_active
      and (p_options is null or p_options = '{}'::jsonb or not exists (
        select 1 from jsonb_each(p_options) f
        where jsonb_typeof(f.value) = 'array' and jsonb_array_length(f.value) > 0
          and not ((v.options ->> f.key) = any (array(select jsonb_array_elements_text(f.value))))
      ))
      and (not p_in_stock or v.stock > 0)
      and (not p_on_sale or v.compare_at_price is not null)
  ),
  base as (
    select p.id, p.name, p.slug, p.brand, p.created_at, c.name as category_name,
           min(mv.price) as min_price,
           max(mv.compare_at_price) as max_compare_price,
           bool_or(mv.stock > 0) as in_stock,
           case when (select text from q) is null then 0
                else ts_rank(p.search_vector, websearch_to_tsquery('simple', (select text from q)))
                     + extensions.similarity(p.name, (select text from q)) end as rank
    from public.products p
    join public.categories c on c.id = p.category_id and c.is_active
    join matched_variants mv on mv.product_id = p.id
    where p.status = 'active'
      and (not p_featured or p.is_featured)
      and ((select ids from cats) is null or p.category_id = any ((select ids from cats)::uuid[]))
      and (
        (select text from q) is null
        or p.search_vector @@ websearch_to_tsquery('simple', (select text from q))
        or extensions.word_similarity((select text from q), p.name) > 0.4
        or p.name ilike '%' || replace(replace((select text from q), '%', ''), '_', '') || '%'
        or exists (select 1 from public.product_variants sv where sv.product_id = p.id and sv.sku ilike (select text from q) || '%')
      )
    group by p.id, c.name
  ),
  priced as (
    select * from base
    where (p_min_price is null or min_price >= p_min_price)
      and (p_max_price is null or min_price <= p_max_price)
  )
  select b.id, b.name, b.slug, b.brand, b.min_price, b.max_compare_price, b.in_stock,
         img.path, img.alt, b.category_name, count(*) over () as total_count
  from priced b
  left join lateral (
    select pi.path, pi.alt from public.product_images pi where pi.product_id = b.id order by pi.position limit 1
  ) img on true
  order by
    case when p_sort = 'price_asc' then b.min_price end asc nulls last,
    case when p_sort = 'price_desc' then b.min_price end desc nulls last,
    case when p_sort = 'relevance' and (select text from q) is not null then b.rank end desc nulls last,
    b.in_stock desc,
    b.created_at desc
  limit least(greatest(coalesce(p_limit, 24), 1), 96)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

-- Option values and price range available in a category (or everywhere).
create or replace function public.catalog_facets(p_category text default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with prods as (
    select p.id from public.products p
    join public.categories c on c.id = p.category_id and c.is_active
    where p.status = 'active'
      and (p_category is null or p.category_id = any (public.category_tree_ids(p_category)))
  ),
  vars as (
    select v.* from public.product_variants v join prods on prods.id = v.product_id where v.is_active
  ),
  opts as (
    select o.key, jsonb_agg(distinct o.value order by o.value) as vals
    from vars, jsonb_each_text(vars.options) o
    group by o.key
  )
  select jsonb_build_object(
    'min_price', (select min(price) from vars),
    'max_price', (select max(price) from vars),
    'options', coalesce((select jsonb_object_agg(key, vals) from opts), '{}'::jsonb)
  )
$$;

-- ---------------------------------------------------------------------------
-- Admin: orders (contact details masked without orders.contact)
-- ---------------------------------------------------------------------------
create or replace function public.mask_text(p text, p_keep integer default 3)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p is null then null
              when char_length(p) <= p_keep then repeat('*', char_length(p))
              else left(p, p_keep) || repeat('*', least(char_length(p) - p_keep, 8)) end
$$;

create or replace function public.admin_orders_list(
  p_status public.order_status default null,
  p_search text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_overdue boolean default false,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id uuid, order_number text, customer_name text, email text, phone text, delivery_area_name text,
  island text, total integer, status public.order_status, payment_due_at timestamptz,
  created_at timestamptz, item_count bigint, total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_contact boolean := public.has_permission('orders.contact');
  v_search text := nullif(left(trim(coalesce(p_search, '')), 100), '');
begin
  if not public.has_permission('orders.view') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  select o.id, o.order_number,
         case when v_contact then o.customer_name else public.mask_text(o.customer_name, 2) end,
         case when v_contact then o.email else public.mask_text(o.email, 2) end,
         case when v_contact then o.phone else public.mask_text(o.phone, 3) end,
         o.delivery_area_name, o.island, o.total, o.status, o.payment_due_at, o.created_at,
         (select coalesce(sum(i.quantity), 0) from public.order_items i where i.order_id = o.id),
         count(*) over ()
  from public.orders o
  where (p_status is null or o.status = p_status)
    and (p_from is null or o.created_at >= p_from)
    and (p_to is null or o.created_at < p_to)
    and (not p_overdue or (o.status = 'pending' and o.payment_due_at < now() + interval '12 hours'))
    and (v_search is null
         or o.order_number ilike '%' || v_search || '%'
         or (v_contact and (o.customer_name ilike '%' || v_search || '%'
                             or o.email ilike '%' || v_search || '%'
                             or o.phone ilike '%' || v_search || '%')))
  order by o.created_at desc
  limit least(greatest(p_limit, 1), 5000) offset greatest(p_offset, 0);
end;
$$;

create or replace function public.admin_order_detail(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_contact boolean := public.has_permission('orders.contact');
  v_slips boolean := public.has_permission('orders.slips');
  v_order public.orders;
begin
  if not public.has_permission('orders.view') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into v_order from public.orders where id = p_order_id;
  if not found then return null; end if;

  return to_jsonb(v_order) - 'idempotency_key'
    || case when v_contact then '{}'::jsonb else jsonb_build_object(
         'customer_name', public.mask_text(v_order.customer_name, 2),
         'email', public.mask_text(v_order.email, 2),
         'phone', public.mask_text(v_order.phone, 3),
         'address_line', public.mask_text(v_order.address_line, 4)) end
    || jsonb_build_object(
      'contact_visible', v_contact,
      'items', (select coalesce(jsonb_agg(to_jsonb(i) order by i.product_name), '[]') from public.order_items i where i.order_id = p_order_id),
      'history', (select coalesce(jsonb_agg(jsonb_build_object(
                    'from_status', h.from_status, 'to_status', h.to_status, 'note', h.note, 'created_at', h.created_at,
                    'actor_email', (select u.email from auth.users u join public.staff_members s on s.user_id = u.id where u.id = h.actor_id))
                    order by h.created_at), '[]')
                  from public.order_status_history h where h.order_id = p_order_id),
      'slips', case when v_slips then (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', s.id, 'mime', s.mime, 'size_bytes', s.size_bytes, 'transfer_ref', s.transfer_ref,
                    'transfer_date', s.transfer_date, 'is_current', s.is_current, 'created_at', s.created_at)
                    order by s.created_at desc), '[]')
                  from public.payment_slips s where s.order_id = p_order_id) else null end
    );
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: dashboard
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_stats(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.has_permission('dashboard.view') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;

  with paid as (
    select * from public.orders
    where status in ('approved', 'delivered') and coalesce(approved_at, created_at) >= p_from and coalesce(approved_at, created_at) < p_to
  ),
  in_range as (
    select * from public.orders where created_at >= p_from and created_at < p_to
  )
  select jsonb_build_object(
    'revenue', (select coalesce(sum(total), 0) from paid),
    'paid_orders', (select count(*) from paid),
    'aov', (select coalesce(round(avg(total)), 0) from paid),
    'orders_by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from
                          (select status, count(*) n from in_range group by status) s),
    'orders_total', (select count(*) from in_range),
    'awaiting_review', (select count(*) from public.orders where status = 'slip_uploaded'),
    'oldest_review_at', (select min(h.created_at) from public.orders o
                          join public.order_status_history h on h.order_id = o.id and h.to_status = 'slip_uploaded'
                          where o.status = 'slip_uploaded'),
    'awaiting_payment', (select count(*) from public.orders where status = 'pending'),
    'expiring_soon', (select count(*) from public.orders where status = 'pending' and payment_due_at < now() + interval '12 hours'),
    'awaiting_delivery', (select count(*) from public.orders where status = 'approved'),
    'revenue_by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'revenue', coalesce(r.revenue, 0)) order by d.day), '[]')
                       from generate_series((p_from at time zone 'Indian/Maldives')::date,
                                            ((p_to - interval '1 second') at time zone 'Indian/Maldives')::date, interval '1 day') as d(day)
                       left join (select (coalesce(approved_at, created_at) at time zone 'Indian/Maldives')::date as day, sum(total) revenue
                                  from paid group by 1) r on r.day = d.day::date),
    'top_products', (select coalesce(jsonb_agg(t order by t.revenue desc), '[]') from (
                       select i.product_name, i.sku, i.options, sum(i.quantity) as units, sum(i.line_total) as revenue
                       from public.order_items i join paid on paid.id = i.order_id
                       group by i.product_name, i.sku, i.options order by sum(i.line_total) desc limit 10) t),
    'low_stock', (select coalesce(jsonb_agg(t order by t.stock), '[]') from (
                    select v.id, p.id as product_id, p.name, v.sku, v.options, v.stock, v.low_stock_threshold
                    from public.product_variants v join public.products p on p.id = v.product_id
                    where v.is_active and p.status = 'active' and v.stock <= v.low_stock_threshold
                    order by v.stock limit 20) t),
    'rejected', (select count(*) from in_range where status = 'rejected'),
    'closed', (select count(*) from in_range where status in ('rejected', 'delivered', 'approved')),
    'reject_reasons', (select coalesce(jsonb_object_agg(reject_reason, n), '{}') from
                        (select reject_reason, count(*) n from in_range where status = 'rejected' group by reject_reason) r),
    'new_customers', (select count(*) from public.profiles pr
                       where pr.created_at >= p_from and pr.created_at < p_to
                         and not exists (select 1 from public.staff_members s where s.user_id = pr.id))
  ) into v_result;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: staff and customers
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_staff()
returns table (user_id uuid, email text, full_name text, role_code text, is_active boolean,
               last_sign_in_at timestamptz, mfa_enabled boolean, invited_at timestamptz, confirmed boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('users.manage') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  select s.user_id, u.email::text, p.full_name, s.role_code, s.is_active, u.last_sign_in_at,
         exists (select 1 from auth.mfa_factors f where f.user_id = s.user_id and f.status = 'verified'),
         s.created_at, u.email_confirmed_at is not null
  from public.staff_members s
  join auth.users u on u.id = s.user_id
  left join public.profiles p on p.id = s.user_id
  order by s.created_at;
end;
$$;

-- Add or change a staff member. Guards the last Super Admin.
create or replace function public.admin_set_staff(p_user_id uuid, p_role text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current public.staff_members;
begin
  if not public.has_permission('users.manage') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_user_id = (select auth.uid()) then raise exception 'CANNOT_CHANGE_SELF' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.roles where code = p_role) then raise exception 'BAD_ROLE' using errcode = 'P0001'; end if;

  -- Serialise staff changes so two admins cannot remove the last Super Admin together.
  perform pg_advisory_xact_lock(hashtext('staff_members'));

  select * into v_current from public.staff_members where user_id = p_user_id;
  if found and v_current.role_code = 'super_admin' and v_current.is_active
     and (p_role <> 'super_admin' or not p_active)
     and (select count(*) from public.staff_members where role_code = 'super_admin' and is_active) <= 1 then
    raise exception 'LAST_SUPER_ADMIN' using errcode = 'P0001';
  end if;

  insert into public.staff_members (user_id, role_code, is_active, invited_by)
  values (p_user_id, p_role, p_active, (select auth.uid()))
  on conflict (user_id) do update set role_code = excluded.role_code, is_active = excluded.is_active;
end;
$$;

create or replace function public.admin_remove_staff(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('users.manage') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_user_id = (select auth.uid()) then raise exception 'CANNOT_CHANGE_SELF' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('staff_members'));
  if exists (select 1 from public.staff_members where user_id = p_user_id and role_code = 'super_admin' and is_active)
     and (select count(*) from public.staff_members where role_code = 'super_admin' and is_active) <= 1 then
    raise exception 'LAST_SUPER_ADMIN' using errcode = 'P0001';
  end if;
  delete from public.staff_members where user_id = p_user_id;
end;
$$;

create or replace function public.admin_list_customers(p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns table (id uuid, email text, full_name text, phone text, is_disabled boolean, created_at timestamptz,
               order_count bigint, total_spent bigint, total_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := nullif(left(trim(coalesce(p_search, '')), 100), '');
begin
  if not public.has_permission('customers.manage') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return query
  select p.id, u.email::text, p.full_name, p.phone, p.is_disabled, p.created_at,
         (select count(*) from public.orders o where o.user_id = p.id),
         (select coalesce(sum(o.total), 0) from public.orders o where o.user_id = p.id and o.status in ('approved', 'delivered')),
         count(*) over ()
  from public.profiles p
  join auth.users u on u.id = p.id
  where not exists (select 1 from public.staff_members s where s.user_id = p.id)
    and (v_search is null or u.email ilike '%' || v_search || '%' or p.full_name ilike '%' || v_search || '%' or p.phone ilike '%' || v_search || '%')
  order by p.created_at desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end;
$$;

create or replace function public.admin_set_customer_disabled(p_user_id uuid, p_disabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('customers.manage') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if exists (select 1 from public.staff_members where user_id = p_user_id) then
    raise exception 'USE_STAFF_SCREEN' using errcode = 'P0001';
  end if;
  update public.profiles set is_disabled = p_disabled where id = p_user_id;
  perform public.write_audit(case when p_disabled then 'disable' else 'enable' end, 'customers', p_user_id::text, null, null);
end;
$$;

-- Slip files due for deletion (12 months after delivery, 90 days after rejection).
create or replace function public.slips_due_for_purge(p_limit integer default 200)
returns table (id uuid, path text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.path from public.payment_slips s join public.orders o on o.id = s.order_id
  where (o.status = 'delivered' and o.delivered_at < now() - interval '12 months')
     or (o.status = 'rejected' and o.rejected_at < now() - interval '90 days')
  limit p_limit
$$;

create or replace function public.prune_rate_limits()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.rate_limits where window_start < now() - interval '1 day'
$$;

-- Looks up an existing account by email (server only, used when inviting staff).
create or replace function public.user_id_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

-- Public
grant execute on function public.has_permission(text) to anon, authenticated;
grant execute on function public.search_products(text, text, integer, integer, boolean, boolean, jsonb, text, integer, integer, boolean) to anon, authenticated;
grant execute on function public.catalog_facets(text) to anon, authenticated;
grant execute on function public.category_tree_ids(text) to anon, authenticated;
grant execute on function public.immutable_array_to_string(text[], text) to anon, authenticated;
grant execute on function public.is_aal2() to anon, authenticated;

-- Signed-in users (each function checks its own permission)
grant execute on function public.staff_role() to authenticated;
grant execute on function public.my_permissions() to authenticated;
grant execute on function public.claim_guest_orders() to authenticated;
grant execute on function public.set_order_status(uuid, public.order_status, text, text) to authenticated;
grant execute on function public.update_order_delivery(uuid, text, text, text) to authenticated;
grant execute on function public.adjust_stock(uuid, integer, public.stock_reason, text) to authenticated;
grant execute on function public.admin_orders_list(public.order_status, text, timestamptz, timestamptz, boolean, integer, integer) to authenticated;
grant execute on function public.admin_order_detail(uuid) to authenticated;
grant execute on function public.dashboard_stats(timestamptz, timestamptz) to authenticated;
grant execute on function public.admin_list_staff() to authenticated;
grant execute on function public.admin_set_staff(uuid, text, boolean) to authenticated;
grant execute on function public.admin_remove_staff(uuid) to authenticated;
grant execute on function public.admin_list_customers(text, integer, integer) to authenticated;
grant execute on function public.admin_set_customer_disabled(uuid, boolean) to authenticated;

-- Server only (service role)
grant execute on function public.place_order(uuid, jsonb, jsonb, jsonb, uuid) to service_role;
grant execute on function public.attach_slip(uuid, text, text, integer, text, date, uuid) to service_role;
grant execute on function public.expire_unpaid_orders() to service_role;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;
grant execute on function public.slips_due_for_purge(integer) to service_role;
grant execute on function public.prune_rate_limits() to service_role;
grant execute on function public.user_id_by_email(text) to service_role;
