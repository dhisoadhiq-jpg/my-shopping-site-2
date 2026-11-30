-- Fihaara schema: tables, types, indexes and housekeeping triggers.
-- Money is stored as integer laari (1 MVR = 100 laari).

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.order_status as enum ('pending', 'slip_uploaded', 'approved', 'delivered', 'rejected');
create type public.product_status as enum ('draft', 'active', 'archived');
create type public.stock_reason as enum ('order', 'release', 'adjustment', 'restock', 'correction');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Immutable wrapper so tags can be part of a generated column.
create or replace function public.immutable_array_to_string(text[], text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$ select array_to_string($1, $2) $$;

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 120),
  phone text check (char_length(phone) <= 20),
  is_disabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.roles (
  code text primary key,
  name text not null,
  description text not null default ''
);

create table public.permissions (
  code text primary key,
  description text not null default ''
);

create table public.role_permissions (
  role_code text not null references public.roles (code) on delete cascade,
  permission_code text not null references public.permissions (code) on delete cascade,
  primary key (role_code, permission_code)
);

create table public.staff_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role_code text not null references public.roles (code),
  is_active boolean not null default true,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Shop settings
-- ---------------------------------------------------------------------------
create table public.settings (
  key text primary key check (key ~ '^[a-z_]{2,40}$'),
  value jsonb not null,
  is_public boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.delivery_areas (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 80),
  fee integer not null default 0 check (fee >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  bank_name text not null check (char_length(bank_name) between 2 and 80),
  account_name text not null check (char_length(account_name) between 2 and 120),
  account_number text not null check (char_length(account_number) between 4 and 40),
  currency text not null default 'MVR' check (currency ~ '^[A-Z]{3}$'),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  label text not null default 'Home' check (char_length(label) <= 40),
  recipient_name text not null check (char_length(recipient_name) between 2 and 120),
  phone text not null check (char_length(phone) <= 20),
  delivery_area_id uuid references public.delivery_areas (id) on delete set null,
  island text not null check (char_length(island) <= 80),
  address_line text not null check (char_length(address_line) between 3 and 300),
  notes text check (char_length(notes) <= 500),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories (id) on delete restrict,
  name text not null check (char_length(name) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 100),
  description text check (char_length(description) <= 1000),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);

-- Categories are at most two levels deep.
create or replace function public.check_category_depth()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_id is not null then
    if exists (select 1 from public.categories c where c.id = new.parent_id and c.parent_id is not null) then
      raise exception 'Categories can only be two levels deep' using errcode = '22023';
    end if;
    if exists (select 1 from public.categories c where c.parent_id = new.id) then
      raise exception 'A category with sub-categories cannot be moved under another category' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

create trigger categories_depth before insert or update of parent_id on public.categories
  for each row execute function public.check_category_depth();

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id) on delete restrict,
  name text not null check (char_length(name) between 2 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 180),
  description text not null default '' check (char_length(description) <= 10000),
  brand text check (char_length(brand) <= 80),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  -- [{ "name": "Size", "values": ["S", "M"] }], at most 3 options
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) <= 3),
  status public.product_status not null default 'draft',
  is_featured boolean not null default false,
  seo_title text check (char_length(seo_title) <= 70),
  seo_description text check (char_length(seo_description) <= 170),
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(brand, '') || ' ' || public.immutable_array_to_string(tags, ' ')), 'B') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  -- Storage key prefix in the "products" bucket; files are <path>-<width>.webp
  path text not null unique check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'),
  alt text not null check (char_length(alt) between 1 and 200),
  position integer not null default 0,
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  created_at timestamptz not null default now()
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null unique check (sku ~ '^[A-Za-z0-9._-]{1,64}$'),
  -- { "Size": "M", "Colour": "Red" }
  options jsonb not null default '{}' check (jsonb_typeof(options) = 'object'),
  price integer not null check (price > 0 and price < 100000000),
  compare_at_price integer check (compare_at_price is null or compare_at_price > price),
  stock integer not null default 0 check (stock >= 0),
  low_stock_threshold integer not null default 3 check (low_stock_threshold >= 0),
  weight_grams integer check (weight_grams is null or weight_grams >= 0),
  image_id uuid references public.product_images (id) on delete set null,
  is_active boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, options)
);

create table public.stock_movements (
  id bigint generated always as identity primary key,
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  change integer not null check (change <> 0),
  stock_after integer not null,
  reason public.stock_reason not null,
  order_id uuid,
  actor_id uuid references auth.users (id) on delete set null,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid references auth.users (id) on delete set null,
  customer_name text not null check (char_length(customer_name) between 2 and 120),
  email text not null check (char_length(email) <= 254),
  phone text not null check (char_length(phone) <= 20),
  delivery_area_id uuid references public.delivery_areas (id) on delete set null,
  delivery_area_name text not null,
  island text not null check (char_length(island) <= 80),
  address_line text not null check (char_length(address_line) <= 300),
  delivery_notes text check (char_length(delivery_notes) <= 500),
  subtotal integer not null check (subtotal >= 0),
  delivery_fee integer not null check (delivery_fee >= 0),
  total integer not null check (total >= 0),
  status public.order_status not null default 'pending',
  payment_due_at timestamptz not null,
  reject_reason text,
  reject_note text check (char_length(reject_note) <= 1000),
  idempotency_key uuid not null unique,
  reminder_sent_at timestamptz,
  notified_status public.order_status,
  approved_at timestamptz,
  delivered_at timestamptz,
  rejected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total = subtotal + delivery_fee)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  sku text not null,
  options jsonb not null default '{}',
  image_path text,
  unit_price integer not null check (unit_price >= 0),
  quantity integer not null check (quantity between 1 and 99),
  line_total integer not null,
  check (line_total = unit_price * quantity)
);

create table public.payment_slips (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  path text not null unique,
  mime text not null check (mime in ('image/webp', 'application/pdf')),
  size_bytes integer not null check (size_bytes > 0),
  transfer_ref text check (char_length(transfer_ref) <= 80),
  transfer_date date,
  uploaded_by uuid references auth.users (id) on delete set null,
  is_current boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  actor_id uuid references auth.users (id) on delete set null,
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Audit and rate limiting
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);

create sequence public.order_number_seq start 1;

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index categories_parent_idx on public.categories (parent_id);
create index products_category_idx on public.products (category_id);
create index products_status_idx on public.products (status, created_at desc);
create index products_search_idx on public.products using gin (search_vector);
create index products_name_trgm_idx on public.products using gin (name extensions.gin_trgm_ops);
create index products_tags_idx on public.products using gin (tags);
create index variants_product_idx on public.product_variants (product_id);
create index variants_options_idx on public.product_variants using gin (options);
create index variants_sku_trgm_idx on public.product_variants using gin (sku extensions.gin_trgm_ops);
create index images_product_idx on public.product_images (product_id, position);
create index stock_movements_variant_idx on public.stock_movements (variant_id, created_at desc);
create index addresses_user_idx on public.addresses (user_id);
create index orders_status_idx on public.orders (status, created_at desc);
create index orders_created_idx on public.orders (created_at desc);
create index orders_user_idx on public.orders (user_id);
create index orders_email_idx on public.orders (lower(email));
create index orders_phone_idx on public.orders (phone);
create index orders_due_idx on public.orders (payment_due_at) where status = 'pending';
create index order_items_order_idx on public.order_items (order_id);
create index order_items_variant_idx on public.order_items (variant_id);
create index payment_slips_order_idx on public.payment_slips (order_id);
create index order_history_order_idx on public.order_status_history (order_id, created_at);
create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);
create index staff_members_role_idx on public.staff_members (role_code);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();
create trigger staff_members_updated before update on public.staff_members for each row execute function public.set_updated_at();
create trigger settings_updated before update on public.settings for each row execute function public.set_updated_at();
create trigger delivery_areas_updated before update on public.delivery_areas for each row execute function public.set_updated_at();
create trigger bank_accounts_updated before update on public.bank_accounts for each row execute function public.set_updated_at();
create trigger addresses_updated before update on public.addresses for each row execute function public.set_updated_at();
create trigger categories_updated before update on public.categories for each row execute function public.set_updated_at();
create trigger products_updated before update on public.products for each row execute function public.set_updated_at();
create trigger variants_updated before update on public.product_variants for each row execute function public.set_updated_at();
create trigger orders_updated before update on public.orders for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- New users get a profile row
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    left(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 120),
    left(nullif(trim(new.raw_user_meta_data ->> 'phone'), ''), 20)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
