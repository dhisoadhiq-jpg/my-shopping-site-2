-- Roles, permissions, permission checks and Row Level Security.
-- Every staff permission requires a session verified with MFA (aal2).

-- ---------------------------------------------------------------------------
-- Roles and permissions
-- ---------------------------------------------------------------------------
insert into public.roles (code, name, description) values
  ('super_admin', 'Super Admin', 'Everything, including users, roles, settings and the audit log'),
  ('product_manager', 'Product Manager', 'Products, categories, images, stock and dashboard'),
  ('order_manager', 'Order Manager', 'Orders, bank slips, order status, stock adjustments, export and dashboard'),
  ('viewer', 'Viewer', 'Dashboard and orders, with customer contact details hidden');

insert into public.permissions (code, description) values
  ('dashboard.view', 'See the dashboard'),
  ('catalog.read', 'See all products, including drafts, and stock history'),
  ('products.manage', 'Create and edit products, variants, images and categories'),
  ('stock.adjust', 'Adjust stock levels'),
  ('orders.view', 'See orders (contact details masked unless orders.contact)'),
  ('orders.contact', 'See customer contact details on orders'),
  ('orders.slips', 'See bank slips'),
  ('orders.manage', 'Approve, reject, deliver and edit orders'),
  ('orders.export', 'Export orders to CSV'),
  ('customers.manage', 'See and disable customer accounts'),
  ('users.manage', 'Invite staff and assign roles'),
  ('settings.manage', 'Change shop settings, bank accounts and delivery areas'),
  ('audit.view', 'See the audit log');

insert into public.role_permissions (role_code, permission_code)
select 'super_admin', code from public.permissions;

insert into public.role_permissions (role_code, permission_code) values
  ('product_manager', 'dashboard.view'),
  ('product_manager', 'catalog.read'),
  ('product_manager', 'products.manage'),
  ('product_manager', 'stock.adjust'),
  ('order_manager', 'dashboard.view'),
  ('order_manager', 'catalog.read'),
  ('order_manager', 'stock.adjust'),
  ('order_manager', 'orders.view'),
  ('order_manager', 'orders.contact'),
  ('order_manager', 'orders.slips'),
  ('order_manager', 'orders.manage'),
  ('order_manager', 'orders.export'),
  ('viewer', 'dashboard.view'),
  ('viewer', 'catalog.read'),
  ('viewer', 'orders.view');

-- ---------------------------------------------------------------------------
-- Permission checks
-- ---------------------------------------------------------------------------

-- True when the current session is MFA-verified.
create or replace function public.is_aal2()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
$$;

-- The current user's active staff role, or null. Does not require MFA
-- (used to send staff to the MFA screen).
create or replace function public.staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.role_code from public.staff_members s
  where s.user_id = (select auth.uid()) and s.is_active
$$;

create or replace function public.has_permission(p_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_aal2() and exists (
    select 1
    from public.staff_members s
    join public.role_permissions rp on rp.role_code = s.role_code
    where s.user_id = (select auth.uid())
      and s.is_active
      and rp.permission_code = p_code
  )
$$;

create or replace function public.my_permissions()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(rp.permission_code order by rp.permission_code), '{}')
  from public.staff_members s
  join public.role_permissions rp on rp.role_code = s.role_code
  where s.user_id = (select auth.uid()) and s.is_active and public.is_aal2()
$$;

revoke execute on function public.staff_role() from public, anon;
revoke execute on function public.has_permission(text) from public;
revoke execute on function public.my_permissions() from public, anon;
grant execute on function public.staff_role() to authenticated;
grant execute on function public.has_permission(text) to anon, authenticated;
grant execute on function public.my_permissions() to authenticated;

-- ---------------------------------------------------------------------------
-- Table privileges: start from nothing, then grant what each role needs.
-- RLS policies below decide which rows.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Public catalog and shop info
grant select on public.categories, public.products, public.product_variants, public.product_images,
  public.delivery_areas, public.bank_accounts, public.settings to anon, authenticated;

-- Customers
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
grant select, insert, update, delete on public.addresses to authenticated;
grant select on public.orders, public.order_items, public.order_status_history, public.payment_slips to authenticated;

-- Staff (rows limited by RLS + has_permission)
grant insert, update, delete on public.categories, public.products, public.product_images to authenticated;
grant insert (id, product_id, sku, options, price, compare_at_price, low_stock_threshold, weight_grams, image_id, is_active, position)
  on public.product_variants to authenticated;
grant update (sku, options, price, compare_at_price, low_stock_threshold, weight_grams, image_id, is_active, position)
  on public.product_variants to authenticated;
grant delete on public.product_variants to authenticated;
grant insert, update, delete on public.delivery_areas, public.bank_accounts, public.settings to authenticated;
grant select on public.stock_movements, public.audit_log, public.staff_members,
  public.roles, public.permissions, public.role_permissions to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.staff_members enable row level security;
alter table public.settings enable row level security;
alter table public.delivery_areas enable row level security;
alter table public.bank_accounts enable row level security;
alter table public.addresses enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;
alter table public.stock_movements enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payment_slips enable row level security;
alter table public.order_status_history enable row level security;
alter table public.audit_log enable row level security;
alter table public.rate_limits enable row level security;

-- Profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.has_permission('customers.manage')));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Roles and permissions are not secret
create policy roles_select on public.roles for select to authenticated using (true);
create policy permissions_select on public.permissions for select to authenticated using (true);
create policy role_permissions_select on public.role_permissions for select to authenticated using (true);

-- Staff list: own row, or user managers (writes go through functions)
create policy staff_select on public.staff_members for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_permission('users.manage')));

-- Settings
create policy settings_select on public.settings for select to anon, authenticated
  using (is_public or (select public.has_permission('settings.manage')));
create policy settings_write on public.settings for all to authenticated
  using ((select public.has_permission('settings.manage')))
  with check ((select public.has_permission('settings.manage')));

-- Delivery areas and bank accounts
create policy delivery_areas_select on public.delivery_areas for select to anon, authenticated
  using (is_active or (select public.has_permission('settings.manage')));
create policy delivery_areas_write on public.delivery_areas for all to authenticated
  using ((select public.has_permission('settings.manage')))
  with check ((select public.has_permission('settings.manage')));
create policy bank_accounts_select on public.bank_accounts for select to anon, authenticated
  using (is_active or (select public.has_permission('settings.manage')));
create policy bank_accounts_write on public.bank_accounts for all to authenticated
  using ((select public.has_permission('settings.manage')))
  with check ((select public.has_permission('settings.manage')));

-- Addresses: own only
create policy addresses_own on public.addresses for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Catalog
create policy categories_select on public.categories for select to anon, authenticated
  using (is_active or (select public.has_permission('catalog.read')));
create policy categories_write on public.categories for all to authenticated
  using ((select public.has_permission('products.manage')))
  with check ((select public.has_permission('products.manage')));

create policy products_select on public.products for select to anon, authenticated
  using (
    (status = 'active' and exists (select 1 from public.categories c where c.id = category_id and c.is_active))
    or (select public.has_permission('catalog.read'))
  );
create policy products_write on public.products for all to authenticated
  using ((select public.has_permission('products.manage')))
  with check ((select public.has_permission('products.manage')));

create policy images_select on public.product_images for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id));
create policy images_write on public.product_images for all to authenticated
  using ((select public.has_permission('products.manage')))
  with check ((select public.has_permission('products.manage')));

create policy variants_select on public.product_variants for select to anon, authenticated
  using (
    (is_active and exists (select 1 from public.products p where p.id = product_id))
    or (select public.has_permission('catalog.read'))
  );
create policy variants_write on public.product_variants for all to authenticated
  using ((select public.has_permission('products.manage')))
  with check ((select public.has_permission('products.manage')));

create policy stock_movements_select on public.stock_movements for select to authenticated
  using ((select public.has_permission('catalog.read')));

-- Orders: customers see their own; staff with contact permission see all.
-- Viewers (orders.view only) use the masked admin_* functions instead.
create policy orders_select on public.orders for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_permission('orders.contact')));
create policy order_items_select on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));
create policy order_history_select on public.order_status_history for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));
create policy payment_slips_select on public.payment_slips for select to authenticated
  using (
    exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid()))
    or (select public.has_permission('orders.slips'))
  );

-- Audit log: read-only for auditors; nobody can change it.
create policy audit_select on public.audit_log for select to authenticated
  using ((select public.has_permission('audit.view')));

create or replace function public.prevent_audit_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'The audit log cannot be changed' using errcode = '42501';
end;
$$;

create trigger audit_log_immutable before update or delete on public.audit_log
  for each row execute function public.prevent_audit_change();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function public.prevent_audit_change();

-- rate_limits: RLS on, no policies: only security definer functions use it.
