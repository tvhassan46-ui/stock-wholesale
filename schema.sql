-- =============================================================================
--  stock — wholesale ordering platform
--  Complete Supabase / PostgreSQL schema.
--  Run this whole file once in the Supabase SQL editor.
--
--  Security model
--    admin    : full access
--    staff    : products + orders, no financial analytics, no deletes
--    customer : own orders and public catalogue data only
--
--  Prices are NEVER read from the browser. place_order() reads the product
--  rows, locks them, calculates every total on the server and checks stock.
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Enums
-- ─────────────────────────────────────────────────────────────────────────────
do $$ begin
  create type public.user_role as enum ('admin', 'staff', 'customer');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_status as enum ('new', 'confirming', 'preparing', 'ready', 'delivered', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum ('unpaid', 'partial', 'paid');
exception when duplicate_object then null; end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Tables
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        public.user_role not null default 'customer',
  full_name   text,
  phone       text,
  shop_name   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name_ar     text not null,
  name_fr     text,
  image_url   text,
  sort_order  int not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.brands (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  logo_url    text,
  created_at  timestamptz not null default now()
);

create table if not exists public.products (
  id             uuid primary key default gen_random_uuid(),
  sku            text unique,
  name_ar        text not null,
  name_fr        text,
  description_ar text,
  description_fr text,
  category_id    uuid references public.categories (id) on delete set null,
  brand_id       uuid references public.brands (id) on delete set null,
  image_url      text,
  barcode        text,
  pack_qty       int not null default 1 check (pack_qty > 0),
  pack_price     numeric(12, 2) not null default 0 check (pack_price >= 0),
  unit_price     numeric(12, 2) generated always as (round(pack_price / nullif(pack_qty, 0), 2)) stored,
  retail_unit_price numeric(12, 2) not null default 0 check (retail_unit_price >= 0),
  purchase_price numeric(12, 2) not null default 0 check (purchase_price >= 0),
  stock_qty      int not null default 0 check (stock_qty >= 0),
  min_stock      int not null default 5 check (min_stock >= 0),
  discount       numeric(5, 2) not null default 0 check (discount >= 0 and discount <= 100),
  is_active      boolean not null default true,
  is_new         boolean not null default false,
  is_bestseller  boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.orders (
  id             uuid primary key default gen_random_uuid(),
  order_number   text not null unique,
  client_token   text unique,
  user_id        uuid references auth.users (id) on delete set null,
  customer_name  text not null,
  phone          text not null,
  shop_name      text,
  address        text not null,
  notes          text,
  subtotal       numeric(12, 2) not null default 0,
  discount       numeric(12, 2) not null default 0,
  delivery_fee   numeric(12, 2) not null default 0,
  total          numeric(12, 2) not null default 0,
  status         public.order_status not null default 'new',
  payment_status public.payment_status not null default 'unpaid',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.order_items (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  name_ar    text not null,
  image_url  text,
  pack_qty   int not null default 1,
  qty        int not null check (qty > 0),
  pack_price numeric(12, 2) not null default 0,
  unit_price numeric(12, 2) not null default 0,
  line_total numeric(12, 2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders (id) on delete cascade,
  amount     numeric(12, 2) not null check (amount >= 0),
  method     text not null default 'cash',
  status     text not null default 'paid',
  reference  text,
  paid_at    timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null unique references public.orders (id) on delete cascade,
  invoice_number text not null unique,
  total          numeric(12, 2) not null default 0,
  paid           numeric(12, 2) not null default 0,
  balance        numeric(12, 2) not null default 0,
  issued_at      timestamptz not null default now()
);

create table if not exists public.settings (
  id               boolean primary key default true check (id),
  store_name       text not null default 'stock',
  logo_url         text default '/assets/logo.svg',
  phone            text,
  whatsapp         text,
  email            text,
  address          text,
  min_order        numeric(12, 2) not null default 300,
  delivery_fee     numeric(12, 2) not null default 25,
  free_delivery_from numeric(12, 2) not null default 1500,
  promo_percent    numeric(5, 2) not null default 1 check (promo_percent >= 0 and promo_percent <= 100),
  currency         text not null default 'د.م.',
  banners          jsonb not null default '[]'::jsonb,
  banner_messages  jsonb not null default '[]'::jsonb,
  business_info    text,
  updated_at       timestamptz not null default now()
);

insert into public.settings (id) values (true) on conflict (id) do nothing;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Indexes
-- ─────────────────────────────────────────────────────────────────────────────
create index if not exists products_category_idx on public.products (category_id);
create index if not exists products_active_idx on public.products (is_active);
create index if not exists products_name_trgm_idx on public.products using gin (name_ar gin_trgm_ops);
create index if not exists products_barcode_idx on public.products (barcode);
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_phone_idx on public.orders (phone);
create index if not exists orders_status_idx on public.orders (status);
create index if not exists orders_user_idx on public.orders (user_id);
create index if not exists order_items_order_idx on public.order_items (order_id);
create index if not exists payments_order_idx on public.payments (order_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. updated_at trigger
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$ declare t text;
begin
  foreach t in array array['profiles', 'products', 'orders', 'settings'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Helpers
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.current_role()
returns public.user_role
language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'customer'::public.user_role);
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role() in ('admin', 'staff');
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role() = 'admin';
$$;

create or replace function public.normalize_phone(p text)
returns text language plpgsql immutable as $$
declare v text := regexp_replace(coalesce(p, ''), '[^0-9+]', '', 'g');
begin
  if v like '+212%' then v := '0' || substr(v, 5);
  elsif v like '00212%' then v := '0' || substr(v, 6);
  elsif v like '212%' and length(v) > 9 then v := '0' || substr(v, 4);
  end if;
  return v;
end $$;

-- Create a customer profile for every new auth user. Role is always customer,
-- never taken from client metadata.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, role, full_name, phone)
  values (new.id, 'customer', new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'phone')
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- A user may edit his own profile but not his own role.
create or replace function public.protect_profile_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    new.role := old.role;
  end if;
  return new;
end $$;

drop trigger if exists protect_role on public.profiles;
create trigger protect_role before update on public.profiles
for each row execute function public.protect_profile_role();

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. place_order — the only way a customer can create an order
--    p_payload: {
--      customer_name, phone, shop_name, address, notes, client_token,
--      items: [{ product_id, qty }]
--    }
-- ─────────────────────────────────────────────────────────────────────────────
create sequence if not exists public.order_number_seq start 1001;

create or replace function public.place_order(p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_name    text := btrim(coalesce(p_payload ->> 'customer_name', ''));
  v_phone   text := public.normalize_phone(p_payload ->> 'phone');
  v_shop    text := btrim(coalesce(p_payload ->> 'shop_name', ''));
  v_address text := btrim(coalesce(p_payload ->> 'address', ''));
  v_notes   text := nullif(btrim(coalesce(p_payload ->> 'notes', '')), '');
  v_token   text := nullif(btrim(coalesce(p_payload ->> 'client_token', '')), '');
  v_items   jsonb := coalesce(p_payload -> 'items', '[]'::jsonb);
  v_item    record;
  v_product public.products%rowtype;
  v_settings public.settings%rowtype;
  v_existing public.orders%rowtype;
  v_order_id uuid;
  v_number  text;
  v_subtotal numeric(12, 2) := 0;
  v_discount numeric(12, 2) := 0;
  v_delivery numeric(12, 2) := 0;
  v_total    numeric(12, 2) := 0;
  v_line     numeric(12, 2);
  v_qty      int;
begin
  -- idempotency: the same client token never creates two orders
  if v_token is not null then
    select * into v_existing from public.orders where client_token = v_token;
    if found then
      return jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
                                'total', v_existing.total, 'status', v_existing.status, 'duplicate', true);
    end if;
  end if;

  if length(v_name) < 2 then
    raise exception 'المرجو إدخال الاسم الكامل' using errcode = '22023';
  end if;
  if v_phone !~ '^0[5-7][0-9]{8}$' then
    raise exception 'رقم الهاتف غير صحيح، مثال: 0612345678' using errcode = '22023';
  end if;
  if length(v_address) < 5 then
    raise exception 'المرجو إدخال عنوان التوصيل' using errcode = '22023';
  end if;
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'السلة فارغة' using errcode = '22023';
  end if;
  if jsonb_array_length(v_items) > 200 then
    raise exception 'عدد الأسطر في الطلبية كبير جدا' using errcode = '22023';
  end if;

  select * into v_settings from public.settings where id = true;
  if v_settings is null then
    raise exception 'إعدادات المتجر غير مضبوطة' using errcode = '22023';
  end if;

  v_number := 'ORD-' || to_char(now(), 'YYMMDD') || '-' || nextval('public.order_number_seq');

  insert into public.orders (order_number, client_token, user_id, customer_name, phone, shop_name, address, notes)
  values (v_number, v_token, auth.uid(), v_name, v_phone, nullif(v_shop, ''), v_address, v_notes)
  returning id into v_order_id;

  for v_item in
    select (x ->> 'product_id')::uuid as product_id, coalesce((x ->> 'qty')::int, 1) as qty
    from jsonb_array_elements(v_items) as x
  loop
    v_qty := v_item.qty;
    if v_qty is null or v_qty < 1 or v_qty > 999 then
      raise exception 'كمية غير صحيحة' using errcode = '22023';
    end if;

    -- lock the row: two simultaneous orders cannot oversell the same pack
    select * into v_product from public.products
      where id = v_item.product_id and is_active
      for update;
    if not found then
      raise exception 'منتج غير متوفر أو تم حذفه' using errcode = '22023';
    end if;
    if v_product.stock_qty < v_qty then
      raise exception 'الكمية المتوفرة من «%» هي % فقط', v_product.name_ar, v_product.stock_qty using errcode = '22023';
    end if;

    v_line := round(v_product.pack_price * (1 - v_product.discount / 100), 2) * v_qty;

    insert into public.order_items (order_id, product_id, name_ar, image_url, pack_qty, qty, pack_price, unit_price, line_total)
    values (v_order_id, v_product.id, v_product.name_ar, v_product.image_url, v_product.pack_qty, v_qty,
            round(v_product.pack_price * (1 - v_product.discount / 100), 2),
            round(v_product.pack_price * (1 - v_product.discount / 100) / v_product.pack_qty, 2),
            v_line);

    update public.products set stock_qty = stock_qty - v_qty where id = v_product.id;
    v_subtotal := v_subtotal + v_line;
  end loop;

  if v_subtotal < v_settings.min_order then
    raise exception 'الحد الأدنى للطلبية هو % %', to_char(v_settings.min_order, 'FM999999990.00'), v_settings.currency
      using errcode = '22023';
  end if;

  v_discount := round(v_subtotal * v_settings.promo_percent / 100, 2);
  v_delivery := case when v_subtotal >= v_settings.free_delivery_from then 0 else v_settings.delivery_fee end;
  v_total := round(v_subtotal - v_discount + v_delivery, 2);

  update public.orders
     set subtotal = v_subtotal, discount = v_discount, delivery_fee = v_delivery, total = v_total
   where id = v_order_id;

  insert into public.invoices (order_id, invoice_number, total, paid, balance)
  values (v_order_id, replace(v_number, 'ORD', 'INV'), v_total, 0, v_total)
  on conflict (order_id) do nothing;

  return jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'subtotal', v_subtotal,
                            'discount', v_discount, 'delivery_fee', v_delivery, 'total', v_total,
                            'status', 'new', 'duplicate', false);
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. track_order — guest tracking with order number + phone
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.track_order(p_order_number text, p_phone text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_order public.orders%rowtype; v_items jsonb;
begin
  select * into v_order from public.orders
   where upper(order_number) = upper(btrim(p_order_number))
     and phone = public.normalize_phone(p_phone);
  if not found then
    raise exception 'لم نجد طلبية بهذا الرقم والهاتف' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('product_id', product_id, 'name_ar', name_ar, 'pack_qty', pack_qty,
           'qty', qty, 'pack_price', pack_price, 'unit_price', unit_price, 'line_total', line_total)), '[]'::jsonb)
    into v_items from public.order_items where order_id = v_order.id;
  return jsonb_build_object('order_number', v_order.order_number, 'status', v_order.status,
    'total', v_order.total, 'delivery_fee', v_order.delivery_fee, 'discount', v_order.discount,
    'subtotal', v_order.subtotal, 'address', v_order.address, 'created_at', v_order.created_at,
    'payment_status', v_order.payment_status, 'items', v_items);
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. set_order_status — restocks automatically when an order is cancelled
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.set_order_status(p_order_id uuid, p_status public.order_status)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_old public.orders%rowtype; i record;
begin
  if not public.is_staff() then
    raise exception 'صلاحيات غير كافية' using errcode = '42501';
  end if;
  select * into v_old from public.orders where id = p_order_id for update;
  if not found then raise exception 'طلبية غير موجودة' using errcode = '22023'; end if;
  if v_old.status = p_status then return jsonb_build_object('status', p_status); end if;

  if p_status = 'cancelled' and v_old.status <> 'cancelled' then
    for i in select product_id, qty from public.order_items where order_id = p_order_id and product_id is not null loop
      update public.products set stock_qty = stock_qty + i.qty where id = i.product_id;
    end loop;
  elsif v_old.status = 'cancelled' and p_status <> 'cancelled' then
    for i in select product_id, qty from public.order_items where order_id = p_order_id and product_id is not null loop
      if (select stock_qty from public.products where id = i.product_id) < i.qty then
        raise exception 'لا يمكن إعادة تنشيط الطلبية: المخزون غير كاف' using errcode = '22023';
      end if;
      update public.products set stock_qty = stock_qty - i.qty where id = i.product_id;
    end loop;
  end if;

  update public.orders set status = p_status where id = p_order_id;
  return jsonb_build_object('status', p_status);
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 9. Dashboard + customers (staff see operations, admin sees money too)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.get_dashboard_stats()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_admin boolean := public.is_admin();
  v jsonb;
begin
  if not public.is_staff() then
    raise exception 'صلاحيات غير كافية' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total_sales',        case when v_admin then coalesce(sum(total) filter (where status = 'delivered'), 0) else null end,
    'today_revenue',      case when v_admin then coalesce(sum(total) filter (where created_at::date = current_date and status <> 'cancelled'), 0) else null end,
    'month_revenue',      case when v_admin then coalesce(sum(total) filter (where created_at >= date_trunc('month', now()) and status <> 'cancelled'), 0) else null end,
    'total_orders',       count(*),
    'pending_orders',     count(*) filter (where status in ('new', 'confirming')),
    'delivered_orders',   count(*) filter (where status = 'delivered'),
    'cancelled_orders',   count(*) filter (where status = 'cancelled'),
    'customers',          count(distinct phone),
    'avg_basket',         case when v_admin then coalesce(round(avg(total) filter (where status <> 'cancelled'), 2), 0) else null end
  ) into v from public.orders;

  return v || jsonb_build_object(
    'products',        (select count(*) from public.products),
    'active_products', (select count(*) from public.products where is_active),
    'low_stock',       (select count(*) from public.products where stock_qty <= min_stock)
  );
end $$;

create or replace function public.get_customers()
returns table (
  phone text, customer_name text, shop_name text, address text,
  orders_count bigint, total_spent numeric, last_order timestamptz, outstanding numeric
)
language sql stable security definer set search_path = public as $$
  select o.phone,
         (array_agg(o.customer_name order by o.created_at desc))[1],
         (array_agg(o.shop_name order by o.created_at desc))[1],
         (array_agg(o.address order by o.created_at desc))[1],
         count(*),
         coalesce(sum(o.total) filter (where o.status <> 'cancelled'), 0),
         max(o.created_at),
         coalesce(sum(o.total) filter (where o.payment_status <> 'paid' and o.status <> 'cancelled'), 0)
  from public.orders o
  where public.is_admin()
  group by o.phone
  order by max(o.created_at) desc;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 10. Row Level Security
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.profiles   enable row level security;
alter table public.categories enable row level security;
alter table public.brands     enable row level security;
alter table public.products   enable row level security;
alter table public.orders     enable row level security;
alter table public.order_items enable row level security;
alter table public.payments   enable row level security;
alter table public.invoices   enable row level security;
alter table public.settings   enable row level security;

-- profiles
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select
  using (id = auth.uid() or public.is_staff());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());
drop policy if exists profiles_admin_all on public.profiles;
create policy profiles_admin_all on public.profiles for all
  using (public.is_admin()) with check (public.is_admin());

-- categories
drop policy if exists categories_read on public.categories;
create policy categories_read on public.categories for select
  using (is_active or public.is_staff());
drop policy if exists categories_write on public.categories;
create policy categories_write on public.categories for all
  using (public.is_staff()) with check (public.is_staff());

-- brands
drop policy if exists brands_read on public.brands;
create policy brands_read on public.brands for select using (true);
drop policy if exists brands_write on public.brands;
create policy brands_write on public.brands for all
  using (public.is_staff()) with check (public.is_staff());

-- products
drop policy if exists products_read on public.products;
create policy products_read on public.products for select
  using (is_active or public.is_staff());
drop policy if exists products_insert on public.products;
create policy products_insert on public.products for insert
  with check (public.is_staff());
drop policy if exists products_update on public.products;
create policy products_update on public.products for update
  using (public.is_staff()) with check (public.is_staff());
drop policy if exists products_delete on public.products;
create policy products_delete on public.products for delete
  using (public.is_admin());

-- orders: read own or staff, no direct insert (RPC only), staff update, admin delete
drop policy if exists orders_read on public.orders;
create policy orders_read on public.orders for select
  using (user_id = auth.uid() or public.is_staff());
drop policy if exists orders_update on public.orders;
create policy orders_update on public.orders for update
  using (public.is_staff()) with check (public.is_staff());
drop policy if exists orders_delete on public.orders;
create policy orders_delete on public.orders for delete using (public.is_admin());

-- order_items
drop policy if exists order_items_read on public.order_items;
create policy order_items_read on public.order_items for select
  using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_staff())));
drop policy if exists order_items_write on public.order_items;
create policy order_items_write on public.order_items for all
  using (public.is_staff()) with check (public.is_staff());

-- payments
drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select
  using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_staff())));
drop policy if exists payments_write on public.payments;
create policy payments_write on public.payments for all
  using (public.is_staff()) with check (public.is_staff());

-- invoices
drop policy if exists invoices_read on public.invoices;
create policy invoices_read on public.invoices for select
  using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_staff())));
drop policy if exists invoices_write on public.invoices;
create policy invoices_write on public.invoices for all
  using (public.is_staff()) with check (public.is_staff());

-- settings: everyone reads branding, only admin writes
drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select using (true);
drop policy if exists settings_update on public.settings;
create policy settings_update on public.settings for update
  using (public.is_admin()) with check (public.is_admin());

-- ─────────────────────────────────────────────────────────────────────────────
-- 11. Function grants
-- ─────────────────────────────────────────────────────────────────────────────
revoke all on function public.place_order(jsonb) from public;
grant execute on function public.place_order(jsonb) to anon, authenticated;
grant execute on function public.track_order(text, text) to anon, authenticated;
grant execute on function public.set_order_status(uuid, public.order_status) to authenticated;
grant execute on function public.get_dashboard_stats() to authenticated;
grant execute on function public.get_customers() to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 12. Realtime for the admin board
-- ─────────────────────────────────────────────────────────────────────────────
do $$ begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 13. Storage bucket for product images
-- ─────────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('products', 'products', true, 5242880, array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do nothing;

drop policy if exists "product images public read" on storage.objects;
create policy "product images public read" on storage.objects for select
  using (bucket_id = 'products');

drop policy if exists "product images staff write" on storage.objects;
create policy "product images staff write" on storage.objects for insert to authenticated
  with check (bucket_id = 'products' and public.is_staff());

drop policy if exists "product images staff update" on storage.objects;
create policy "product images staff update" on storage.objects for update to authenticated
  using (bucket_id = 'products' and public.is_staff());

drop policy if exists "product images admin delete" on storage.objects;
create policy "product images admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'products' and public.is_admin());

-- ─────────────────────────────────────────────────────────────────────────────
-- 14. Seed: categories, brands, sample products
-- ─────────────────────────────────────────────────────────────────────────────
insert into public.categories (slug, name_ar, name_fr, image_url, sort_order) values
  ('softdrinks', 'مشروبات غازية', 'Boissons gazeuses', '/assets/categories/softdrinks.jpg', 1),
  ('water', 'ماء', 'Eau', '/assets/categories/water.jpg', 2),
  ('sugar-coffee-tea', 'سكر وقهوة وأتاي', 'Sucre, café et thé', '/assets/categories/sugar-coffee-tea.jpg', 3),
  ('biscuits', 'بسكويت', 'Biscuits', '/assets/categories/biscuits.jpg', 4),
  ('food', 'مواد غذائية', 'Épicerie', '/assets/categories/food.jpg', 5),
  ('cleaning', 'مواد تنظيف المنزل', 'Produits ménagers', '/assets/categories/cleaning.jpg', 6),
  ('oils', 'زيوت', 'Huiles', '/assets/categories/oils.jpg', 7),
  ('dairy', 'حليب ومشتقاته', 'Produits laitiers', '/assets/categories/dairy.jpg', 8),
  ('cans', 'معلبات', 'Conserves', '/assets/categories/cans.jpg', 9),
  ('sweets', 'حلويات', 'Confiseries', '/assets/categories/sweets.jpg', 10)
on conflict (slug) do nothing;

insert into public.brands (name) values
  ('Red Bull'), ('Coca-Cola'), ('Sidi Ali'), ('Aïcha'), ('Nestlé'), ('Centrale Danone'),
  ('Lesieur'), ('Carrefour'), ('Tuc'), ('Tide'), ('Mondelez'), ('Oulmès'), ('Tamtad'), ('Zvijezda'),
  ('La Vache qui rit'), ('M&M''s'), ('Président'), ('Danone'), ('Sultan')
on conflict (name) do nothing;

insert into public.products (sku, name_ar, name_fr, category_id, brand_id, image_url, barcode,
  pack_qty, pack_price, purchase_price, stock_qty, min_stock, discount, is_new, is_bestseller, description_ar)
select
  v.sku, v.name_ar, v.name_fr,
  (select id from public.categories where slug = v.cat),
  (select id from public.brands where name = v.brand),
  '/assets/categories/' || v.cat || '.jpg', v.barcode,
  v.pack_qty, v.pack_price, v.purchase_price, v.stock, v.min_stock, v.discount, v.is_new, v.is_best, v.descr
from (values
  ('RB-250', 'ريد بول 25 cl', 'Red Bull 25 cl', 'softdrinks', 'Red Bull', '9002490100070', 24, 410.00, 330.00, 120, 12, 0, false, true, 'باكية كاملة 24 حبة من ريد بول، مشروب الطاقة الأكثر طلبا عند التجار.'),
  ('CC-33', 'كوكا كولا 33 cl', 'Coca-Cola 33 cl', 'softdrinks', 'Coca-Cola', '5449000000996', 24, 168.00, 132.00, 240, 24, 5, false, true, 'باكية 24 قنينة كوكا كولا 33 cl، ثمن الجملة.'),
  ('HAW-150', 'ماء سيدي علي 1.5 L', 'Sidi Ali 1.5 L', 'water', 'Sidi Ali', '6111242100017', 6, 33.00, 27.50, 400, 40, 0, false, true, 'باكية 6 قنينات ماء معدني سيدي علي 1.5 لتر.'),
  ('AIN-050', 'ماء عين سايس 0.5 L', 'Aïn Saïss 0.5 L', 'water', 'Aïcha', '6111204000012', 12, 26.40, 21.00, 300, 30, 0, true, false, 'باكية 12 قنينة ماء عين سايس 0.5 لتر.'),
  ('SUG-5', 'سكر السنابل 5 Kg', 'Sucre 5 kg', 'sugar-coffee-tea', 'Aïcha', '6111145000023', 1, 52.00, 48.00, 180, 20, 0, false, true, 'كيس سكر 5 كيلوغرام، مناسب للمقاهي والحوانت.'),
  ('CAF-250', 'قهوة محمصة 250 g', 'Café moulu 250 g', 'sugar-coffee-tea', 'Aïcha', '6111145000177', 12, 252.00, 216.00, 90, 10, 3, false, false, 'باكية 12 علبة قهوة محمصة 250 غ.'),
  ('TEA-100', 'أتاي أخضر 100 g', 'Thé vert 100 g', 'sugar-coffee-tea', 'Aïcha', '6111145000337', 24, 336.00, 276.00, 70, 8, 0, false, false, 'باكية 24 علبة أتاي أخضر 100 غ.'),
  ('TUC-100', 'بسكويت توك 100 g', 'TUC 100 g', 'biscuits', 'Tuc', '7622210995028', 24, 168.00, 132.00, 150, 15, 0, false, true, 'باكية 24 علبة بسكويت مالح توك.'),
  ('ORE-154', 'بسكويت أوريو', 'Oreo', 'biscuits', 'Nestlé', '7622210449283', 24, 216.00, 174.00, 110, 12, 8, false, false, 'باكية 24 علبة أوريو بالشوكولاتة.'),
  ('RIC-1', 'أرز 1 Kg', 'Riz 1 kg', 'food', 'Carrefour', '3560070976478', 10, 130.00, 108.00, 130, 15, 0, false, false, 'باكية 10 أكياس أرز 1 كيلوغرام.'),
  ('PAS-500', 'معكرونة 500 g', 'Pâtes 500 g', 'food', 'Carrefour', '3560070976485', 20, 96.00, 76.00, 200, 20, 0, true, false, 'باكية 20 علبة معكرونة 500 غ.'),
  ('JAV-1', 'جافيل 1 L', 'Javel 1 L', 'cleaning', 'Ariel', '6111001000012', 12, 72.00, 57.00, 160, 16, 0, false, false, 'باكية 12 قنينة جافيل 1 لتر.'),
  ('ARI-4', 'مسحوق غسيل أريال 4 Kg', 'Ariel 4 kg', 'cleaning', 'Ariel', '8001841012342', 4, 340.00, 296.00, 60, 6, 5, false, true, 'باكية 4 أكياس مسحوق غسيل أريال 4 كلغ.'),
  ('OIL-5', 'زيت الطهي 5 L', 'Huile de table 5 L', 'oils', 'Lesieur', '3560070123450', 4, 372.00, 330.00, 80, 8, 0, false, true, 'باكية 4 قنينات زيت الطهي 5 لتر.'),
  ('OIL-1', 'زيت الزيتون 1 L', 'Huile d''olive 1 L', 'oils', 'Lesieur', '3560070123467', 6, 450.00, 396.00, 45, 5, 0, true, false, 'باكية 6 قنينات زيت زيتون 1 لتر.'),
  ('MIL-1', 'حليب سنطرال 1 L', 'Lait Centrale 1 L', 'dairy', 'Centrale Danone', '6111036000014', 12, 90.00, 78.00, 140, 14, 0, false, true, 'باكية 12 علبة حليب 1 لتر.'),
  ('YOG-4', 'ياغورت طبيعي ×4', 'Yaourt nature ×4', 'dairy', 'Centrale Danone', '6111036000199', 6, 84.00, 69.00, 90, 10, 0, false, false, 'باكية 6 علب ياغورت طبيعي.'),
  ('TOM-400', 'معلبات طماطم 400 g', 'Tomate concentrée 400 g', 'cans', 'Carrefour', '3560070555123', 12, 144.00, 117.00, 120, 12, 0, false, false, 'باكية 12 علبة مركز طماطم 400 غ.'),
  ('TUN-185', 'تونة 185 g', 'Thon 185 g', 'cans', 'Carrefour', '3560070555130', 24, 288.00, 240.00, 100, 10, 2, false, true, 'باكية 24 علبة تونة 185 غ.'),
  ('CHO-100', 'شوكولاتة 100 g', 'Chocolat 100 g', 'sweets', 'Nestlé', '7613035156815', 24, 336.00, 276.00, 95, 10, 10, true, false, 'باكية 24 لوح شوكولاتة 100 غ.')
) as v(sku, name_ar, name_fr, cat, brand, barcode, pack_qty, pack_price, purchase_price, stock, min_stock, discount, is_new, is_best, descr)
on conflict (sku) do nothing;

-- After the seed, promote yourself to admin once:
--   update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');
