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
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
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

-- Table grants for the Data API (RLS above still limits rows)
grant usage on schema public to anon, authenticated;
grant select on public.categories, public.brands, public.products, public.settings to anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.categories, public.brands, public.products to authenticated;
grant select, update, delete on public.orders to authenticated;
grant select, insert, update, delete on public.order_items, public.payments, public.invoices to authenticated;
grant update on public.settings to authenticated;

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
-- 14. Seed: categories, brands, products and settings (matches js/demo.js)

-- Seed the shop catalogue from the storefront data.

insert into public.categories (slug, name_ar, name_fr, image_url, sort_order, is_active) values
  ('softdrinks', 'مشروبات غازية', 'Boissons gazeuses', '/assets/categories/softdrinks.jpg', 1, true),
  ('water', 'ماء', 'Eau', '/assets/categories/water.jpg', 2, true),
  ('sugar-coffee-tea', 'سكر وقهوة وأتاي', 'Sucre, café et thé', '/assets/categories/sugar-coffee-tea.jpg', 3, true),
  ('biscuits', 'بسكويت', 'Biscuits', '/assets/categories/biscuits.jpg', 4, true),
  ('food', 'مواد غذائية', 'Épicerie', '/assets/categories/food.jpg', 5, true),
  ('cleaning', 'مواد تنظيف المنزل', 'Produits ménagers', '/assets/categories/cleaning.jpg', 6, true),
  ('oils', 'زيوت', 'Huiles', '/assets/categories/oils.jpg', 7, true),
  ('dairy', 'حليب ومشتقاته', 'Produits laitiers', '/assets/categories/dairy.jpg', 8, true),
  ('cans', 'معلبات', 'Conserves', '/assets/categories/cans.jpg', 9, true),
  ('sweets', 'حلويات', 'Confiseries', '/assets/categories/sweets.jpg', 10, true)
on conflict (slug) do update set
  name_ar = excluded.name_ar, name_fr = excluded.name_fr, image_url = excluded.image_url,
  sort_order = excluded.sort_order, is_active = excluded.is_active;

insert into public.brands (name) values
  ('Red Bull'),
  ('Coca-Cola'),
  ('Sidi Ali'),
  ('Aïcha'),
  ('Nestlé'),
  ('Centrale Danone'),
  ('Lesieur'),
  ('Carrefour'),
  ('Tuc'),
  ('Tide'),
  ('Mondelez'),
  ('Oulmès'),
  ('Tamtad'),
  ('Zvijezda'),
  ('La Vache qui rit'),
  ('M&M''s'),
  ('Président'),
  ('Danone'),
  ('Sultan')
on conflict (name) do nothing;

insert into public.products (sku, name_ar, name_fr, description_ar, description_fr, category_id, brand_id, image_url, barcode,
  pack_qty, pack_price, retail_unit_price, purchase_price, stock_qty, min_stock, discount, is_active, is_new, is_bestseller, created_at)
values
  ('RB-250', 'ريد بول 25 cl', 'Red Bull 25 cl', 'باكية كاملة 24 حبة من ريد بول، مشروب الطاقة الأكثر طلبا عند التجار. مناسب للمقاهي والمحلات.', 'Red Bull 25 cl — prix de gros, 24 pièces par pack.',
   (select id from public.categories where slug = 'softdrinks'), (select id from public.brands where name = 'Red Bull'), '/assets/products/red-bull.jpg', '9002490100070',
   24, 410, 19, 336.2, 120, 10, 0,
   true, false, true, now() - interval '1 days'),
  ('CC-33', 'كوكا كولا 33 cl', 'Coca-Cola 33 cl', 'كوكا كولا 33 cl — ثمن الجملة، 24 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Coca-Cola 33 cl — prix de gros, 24 pièces par pack.',
   (select id from public.categories where slug = 'softdrinks'), (select id from public.brands where name = 'Coca-Cola'), '/assets/products/coca-cola.jpg', '6111000000074',
   24, 168, 8, 137.76, 240, 10, 5,
   true, false, true, now() - interval '2 days'),
  ('FA-33', 'فانطا 33 cl', 'Fanta 33 cl', 'فانطا 33 cl — ثمن الجملة، 24 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Fanta 33 cl — prix de gros, 24 pièces par pack.',
   (select id from public.categories where slug = 'softdrinks'), (select id from public.brands where name = 'Coca-Cola'), '/assets/products/fanta.jpg', '6111000000111',
   24, 156, 7.5, 127.92, 180, 10, 0,
   true, false, false, now() - interval '3 days'),
  ('SP-33', 'سبرايت 33 cl', 'Sprite 33 cl', 'سبرايت 33 cl — ثمن الجملة، 24 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Sprite 33 cl — prix de gros, 24 pièces par pack.',
   (select id from public.categories where slug = 'softdrinks'), (select id from public.brands where name = 'Coca-Cola'), '/assets/products/sprite.jpg', '6111000000148',
   24, 156, 7.5, 127.92, 90, 10, 0,
   true, false, false, now() - interval '4 days'),
  ('OUL-100', 'ماء أولماس غازي 1 L', 'Oulmès gazeuse 1 L', 'ماء أولماس غازي 1 L — ثمن الجملة، 6 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Oulmès gazeuse 1 L — prix de gros, 6 pièces par pack.',
   (select id from public.categories where slug = 'softdrinks'), (select id from public.brands where name = 'Oulmès'), '/assets/products/oulmes.jpg', '6111000000185',
   6, 42, 8, 34.44, 60, 6, 0,
   true, false, false, now() - interval '5 days'),
  ('HAW-150', 'ماء سيدي علي 1.5 L', 'Sidi Ali 1.5 L', 'ماء سيدي علي 1.5 L — ثمن الجملة، 6 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Sidi Ali 1.5 L — prix de gros, 6 pièces par pack.',
   (select id from public.categories where slug = 'water'), (select id from public.brands where name = 'Sidi Ali'), '/assets/products/sidi-ali.jpg', '6111242100017',
   6, 33, 6, 27.06, 400, 10, 0,
   true, false, true, now() - interval '6 days'),
  ('AIN-050', 'ماء عين سايس 0.5 L', 'Aïn Saïss 0.5 L', 'ماء عين سايس 0.5 L — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Aïn Saïss 0.5 L — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'water'), (select id from public.brands where name = 'Aïcha'), '/assets/products/ain-saiss.jpg', '6111000000259',
   12, 26.4, 2.5, 21.65, 300, 10, 0,
   true, true, false, now() - interval '7 days'),
  ('HAW-050', 'ماء سيدي علي 0.5 L', 'Sidi Ali 0.5 L', 'ماء سيدي علي 0.5 L — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Sidi Ali 0.5 L — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'water'), (select id from public.brands where name = 'Sidi Ali'), '/assets/products/sidi-ali-05.jpg', '6111000000296',
   12, 29.4, 2.8, 24.11, 250, 10, 0,
   true, false, false, now() - interval '8 days'),
  ('SUG-5', 'سكر 5 Kg', 'Sucre 5 kg', 'سكر 5 Kg — ثمن الجملة، 1 كيس في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Sucre 5 kg — prix de gros, 1 pièces par pack.',
   (select id from public.categories where slug = 'sugar-coffee-tea'), (select id from public.brands where name = 'Aïcha'), '/assets/products/cosumar-sugar.jpg', '6111000000333',
   1, 52, 56, 42.64, 180, 20, 0,
   true, false, true, now() - interval '9 days'),
  ('SUG-2', 'سكر 2 Kg', 'Sucre 2 kg', 'سكر 2 Kg — ثمن الجملة، 1 كيس في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Sucre 2 kg — prix de gros, 1 pièces par pack.',
   (select id from public.categories where slug = 'sugar-coffee-tea'), (select id from public.brands where name = 'Aïcha'), '/assets/products/cosumar-sugar.jpg', '6111000000370',
   1, 24, 26, 19.68, 90, 10, 0,
   true, false, false, now() - interval '10 days'),
  ('CAF-250', 'قهوة محمصة 250 g', 'Café moulu 250 g', 'قهوة محمصة 250 g — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Café moulu 250 g — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'sugar-coffee-tea'), (select id from public.brands where name = 'Aïcha'), '/assets/products/aicha-coffee.jpg', '6111000000407',
   12, 252, 23, 206.64, 90, 10, 3,
   true, false, false, now() - interval '11 days'),
  ('TEA-100', 'أتاي أخضر سلطان 100 g', 'Thé vert Sultan 100 g', 'أتاي أخضر سلطان 100 g — ثمن الجملة، 24 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Thé vert Sultan 100 g — prix de gros, 24 pièces par pack.',
   (select id from public.categories where slug = 'sugar-coffee-tea'), (select id from public.brands where name = 'Sultan'), '/assets/products/sultan-green-tea.jpg', '6111000000444',
   24, 336, 15, 275.52, 8, 10, 0,
   true, false, false, now() - interval '12 days'),
  ('TUC-100', 'بسكويت توك 100 g', 'TUC 100 g', 'بسكويت توك 100 g — ثمن الجملة، 24 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'TUC 100 g — prix de gros, 24 pièces par pack.',
   (select id from public.categories where slug = 'biscuits'), (select id from public.brands where name = 'Tuc'), '/assets/products/tuc-original.jpg', '6111000000481',
   24, 168, 8, 137.76, 150, 10, 0,
   true, false, true, now() - interval '13 days'),
  ('ORE-154', 'بسكويت أوريو', 'Oreo', 'بسكويت أوريو — ثمن الجملة، 24 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Oreo — prix de gros, 24 pièces par pack.',
   (select id from public.categories where slug = 'biscuits'), (select id from public.brands where name = 'Nestlé'), '/assets/products/oreo.jpg', '6111000000518',
   24, 216, 10, 177.12, 110, 10, 8,
   true, false, false, now() - interval '14 days'),
  ('BN-80', 'بسكويت بيمو 80 g', 'Bimo 80 g', 'بسكويت بيمو 80 g — ثمن الجملة، 36 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Bimo 80 g — prix de gros, 36 pièces par pack.',
   (select id from public.categories where slug = 'biscuits'), (select id from public.brands where name = 'Mondelez'), '/assets/products/butter-biscuits.jpg', '6111000000555',
   36, 129.6, 4.5, 106.27, 200, 10, 0,
   true, false, false, now() - interval '15 days'),
  ('RIC-1', 'أرز 1 Kg', 'Riz 1 kg', 'أرز 1 Kg — ثمن الجملة، 10 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Riz 1 kg — prix de gros, 10 pièces par pack.',
   (select id from public.categories where slug = 'food'), (select id from public.brands where name = 'Carrefour'), '/assets/products/basmati-rice.jpg', '6111000000592',
   10, 130, 14, 106.6, 130, 10, 0,
   true, false, false, now() - interval '16 days'),
  ('PAS-500', 'معكرونة 500 g', 'Pâtes 500 g', 'معكرونة 500 g — ثمن الجملة، 20 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Pâtes 500 g — prix de gros, 20 pièces par pack.',
   (select id from public.categories where slug = 'food'), (select id from public.brands where name = 'Carrefour'), '/assets/products/barilla-spaghetti.jpg', '6111000000629',
   20, 96, 5.5, 78.72, 200, 10, 0,
   true, true, false, now() - interval '17 days'),
  ('LEN-500', 'عدس 500 g', 'Lentilles 500 g', 'عدس 500 g — ثمن الجملة، 20 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Lentilles 500 g — prix de gros, 20 pièces par pack.',
   (select id from public.categories where slug = 'food'), (select id from public.brands where name = 'Carrefour'), '/assets/products/lentilles-vertes.jpg', '6111000000666',
   20, 118, 6.5, 96.76, 75, 10, 0,
   true, false, false, now() - interval '18 days'),
  ('TOMAT-400', 'مركز طماطم عائشة 400 g', 'Concentré de tomate Aïcha 400 g', 'مركز طماطم عائشة 400 g — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Concentré de tomate Aïcha 400 g — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'food'), (select id from public.brands where name = 'Aïcha'), '/assets/products/aicha-tomato-paste.jpg', '6111000000703',
   12, 144, 13, 118.08, 120, 10, 0,
   true, false, false, now() - interval '19 days'),
  ('JAV-1', 'جافيل 1 L', 'Javel 1 L', 'جافيل 1 L — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Javel 1 L — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'cleaning'), (select id from public.brands where name = 'Tide'), '/assets/products/bleach.jpg', '6111000000740',
   12, 72, 7, 59.04, 160, 10, 0,
   true, false, false, now() - interval '20 days'),
  ('TID-6', 'مسحوق غسيل تايد 6 Kg', 'Tide 6 kg', 'كيس مسحوق غسيل تايد 6 كلغ، تنظيف قوي للثياب البيضاء والملونة. مناسب للحوانت.', 'Tide 6 kg — prix de gros, 1 pièces par pack.',
   (select id from public.categories where slug = 'cleaning'), (select id from public.brands where name = 'Tide'), '/assets/products/tide.jpg', '6111000000777',
   1, 112, 135, 91.84, 120, 10, 5,
   true, false, true, now() - interval '21 days'),
  ('SAV-100', 'صابون سائل 500 ml', 'Savon liquide 500 ml', 'صابون سائل 500 ml — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Savon liquide 500 ml — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'cleaning'), (select id from public.brands where name = 'Tide'), '/assets/products/liquid-soap.jpg', '6111000000814',
   12, 132, 13, 108.24, 100, 10, 0,
   true, true, false, now() - interval '22 days'),
  ('EPG-4', 'إسفنج 4 قطع', 'Éponges ×4', 'إسفنج 4 قطع — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Éponges ×4 — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'cleaning'), (select id from public.brands where name = 'Tide'), '/assets/products/sponges.jpg', '6111000000851',
   12, 60, 6, 49.2, 140, 10, 0,
   true, false, false, now() - interval '23 days'),
  ('OIL-5', 'زيت المائدة ليزيور 5 L', 'Huile de table Lesieur 5 L', 'زيت المائدة ليزيور 5 L — ثمن الجملة، 4 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Huile de table Lesieur 5 L — prix de gros, 4 pièces par pack.',
   (select id from public.categories where slug = 'oils'), (select id from public.brands where name = 'Lesieur'), '/assets/products/lesieur-oil.jpg', '6111000000888',
   4, 372, 100, 305.04, 80, 10, 0,
   true, false, true, now() - interval '24 days'),
  ('OIL-1', 'زيت المائدة ليزيور 1 L', 'Huile de table Lesieur 1 L', 'زيت المائدة ليزيور 1 L — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Huile de table Lesieur 1 L — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'oils'), (select id from public.brands where name = 'Lesieur'), '/assets/products/lesieur-oil.jpg', '6111000000925',
   12, 228, 20.5, 186.96, 110, 10, 0,
   true, false, false, now() - interval '25 days'),
  ('OLV-1', 'زيت الزيتون 1 L', 'Huile d’olive 1 L', 'زيت الزيتون 1 L — ثمن الجملة، 6 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Huile d’olive 1 L — prix de gros, 6 pièces par pack.',
   (select id from public.categories where slug = 'oils'), (select id from public.brands where name = 'Lesieur'), '/assets/products/lesieur-olive-oil.jpg', '6111000000962',
   6, 450, 82, 369, 45, 10, 0,
   true, true, false, now() - interval '26 days'),
  ('MIL-1', 'حليب سنطرال 1 L', 'Lait Centrale 1 L', 'حليب سنطرال 1 L — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Lait Centrale 1 L — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'dairy'), (select id from public.brands where name = 'Centrale Danone'), '/assets/products/centrale-milk.jpg', '6111000000999',
   12, 90, 8.5, 73.8, 140, 10, 0,
   true, false, true, now() - interval '27 days'),
  ('YOG-4', 'ياغورت دانون طبيعي ×4', 'Yaourt Danone nature ×4', 'ياغورت دانون طبيعي ×4 — ثمن الجملة، 6 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Yaourt Danone nature ×4 — prix de gros, 6 pièces par pack.',
   (select id from public.categories where slug = 'dairy'), (select id from public.brands where name = 'Danone'), '/assets/products/danone-yaourt.jpg', '6111000001036',
   6, 84, 15, 68.88, 90, 10, 0,
   true, false, false, now() - interval '28 days'),
  ('LVR-12', 'جبن مثلثات لافاش كيري 12 قطعة', 'La Vache qui rit 12 portions', 'جبن مثلثات لافاش كيري 12 قطعة — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'La Vache qui rit 12 portions — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'dairy'), (select id from public.brands where name = 'La Vache qui rit'), '/assets/products/vache-qui-rit.jpg', '6111000001073',
   12, 138, 13, 113.16, 70, 10, 4,
   true, false, false, now() - interval '29 days'),
  ('BTR-250', 'زبدة بريزيدون 250 g', 'Beurre Président 250 g', 'زبدة بريزيدون 250 g — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Beurre Président 250 g — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'dairy'), (select id from public.brands where name = 'Président'), '/assets/products/president-butter.jpg', '6111000001110',
   12, 216, 20, 177.12, 55, 10, 0,
   true, false, false, now() - interval '30 days'),
  ('TOM-400', 'معلبات طماطم 400 g', 'Tomate en conserve 400 g', 'معلبات طماطم 400 g — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Tomate en conserve 400 g — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'cans'), (select id from public.brands where name = 'Carrefour'), '/assets/products/tomates-concassees.jpg', '6111000001147',
   12, 144, 13.5, 118.08, 120, 10, 0,
   true, false, false, now() - interval '31 days'),
  ('TUN-185', 'تونة بالطماطم 185 g', 'Thon à la tomate 185 g', 'باكية 24 علبة تونة بالطماطم 185 غ، مكون أساسي فالحوانت والمقاهي.', 'Thon à la tomate 185 g — prix de gros, 24 pièces par pack.',
   (select id from public.categories where slug = 'cans'), (select id from public.brands where name = 'Zvijezda'), '/assets/products/tuna.jpg', '6111000001184',
   24, 288, 14, 236.16, 100, 10, 2,
   true, false, true, now() - interval '32 days'),
  ('SARD-125', 'سردين 125 g', 'Sardines 125 g', 'سردين 125 g — ثمن الجملة، 24 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Sardines 125 g — prix de gros, 24 pièces par pack.',
   (select id from public.categories where slug = 'cans'), (select id from public.brands where name = 'Carrefour'), '/assets/products/sardines.jpg', '6111000001221',
   24, 216, 10, 177.12, 85, 10, 0,
   true, false, false, now() - interval '33 days'),
  ('TAM-800', 'حمص مطبوخ 800 g', 'Pois chiches cuits 800 g', 'باكية 6 علب حمص مطبوخ 800 غ، جاهز للاستعمال.', 'Pois chiches cuits 800 g — prix de gros, 6 pièces par pack.',
   (select id from public.categories where slug = 'cans'), (select id from public.brands where name = 'Tamtad'), '/assets/products/tamtad-chickpeas.jpg', '6111000001258',
   6, 78, 16, 63.96, 65, 10, 0,
   true, false, false, now() - interval '34 days'),
  ('CHO-100', 'شوكولاتة 100 g', 'Chocolat 100 g', 'شوكولاتة 100 g — ثمن الجملة، 24 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Chocolat 100 g — prix de gros, 24 pièces par pack.',
   (select id from public.categories where slug = 'sweets'), (select id from public.brands where name = 'Nestlé'), '/assets/products/nestle-chocolat.jpg', '6111000001295',
   24, 336, 15, 275.52, 95, 10, 10,
   true, true, false, now() - interval '35 days'),
  ('MMS-330', 'حلويات M&M''s بالفول السوداني 330 g', 'Bonbons M&M''s cacahuète 330 g', 'حلويات M&M''s بالفول السوداني 330 g — ثمن الجملة، 12 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Bonbons M&M''s cacahuète 330 g — prix de gros, 12 pièces par pack.',
   (select id from public.categories where slug = 'sweets'), (select id from public.brands where name = 'M&M''s'), '/assets/products/mms-peanut.jpg', '6111000001332',
   12, 180, 17, 147.6, 6, 8, 0,
   true, false, false, now() - interval '36 days'),
  ('CHW-30', 'علكة 30 قطعة', 'Chewing-gum ×30', 'علكة 30 قطعة — ثمن الجملة، 20 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Chewing-gum ×30 — prix de gros, 20 pièces par pack.',
   (select id from public.categories where slug = 'sweets'), (select id from public.brands where name = 'Mondelez'), '/assets/products/mentos-gum.jpg', '6111000001369',
   20, 100, 6, 82, 130, 10, 0,
   true, false, false, now() - interval '37 days'),
  ('WAF-60', 'ويفر شوكولاتة', 'Gaufrettes chocolat', 'ويفر شوكولاتة — ثمن الجملة، 24 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Gaufrettes chocolat — prix de gros, 24 pièces par pack.',
   (select id from public.categories where slug = 'sweets'), (select id from public.brands where name = 'Mondelez'), '/assets/products/milka-wafers.jpg', '6111000001406',
   24, 132, 6.5, 108.24, 110, 10, 0,
   true, false, false, now() - interval '38 days'),
  ('NRG-250', 'مشروب طاقة 250 ml', 'Boisson énergisante 250 ml', 'مشروب طاقة 250 ml — ثمن الجملة، 24 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Boisson énergisante 250 ml — prix de gros, 24 pièces par pack.',
   (select id from public.categories where slug = 'softdrinks'), (select id from public.brands where name = 'Red Bull'), '/assets/products/energy-can.jpg', '6111000001443',
   24, 264, 12, 216.48, 70, 10, 0,
   false, false, false, now() - interval '39 days'),
  ('ICE-2', 'شاي مثلج 2 L', 'Thé glacé 2 L', 'شاي مثلج 2 L — ثمن الجملة، 6 حبات في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.', 'Thé glacé 2 L — prix de gros, 6 pièces par pack.',
   (select id from public.categories where slug = 'softdrinks'), (select id from public.brands where name = 'Coca-Cola'), '/assets/products/green-tea.jpg', '6111000001480',
   6, 78, 15, 63.96, 0, 10, 0,
   true, false, false, now() - interval '40 days')
on conflict (sku) do update set
  name_ar = excluded.name_ar, name_fr = excluded.name_fr,
  description_ar = excluded.description_ar, description_fr = excluded.description_fr,
  category_id = excluded.category_id, brand_id = excluded.brand_id,
  image_url = excluded.image_url, barcode = excluded.barcode,
  pack_qty = excluded.pack_qty, pack_price = excluded.pack_price,
  retail_unit_price = excluded.retail_unit_price, purchase_price = excluded.purchase_price,
  stock_qty = excluded.stock_qty, min_stock = excluded.min_stock, discount = excluded.discount,
  is_active = excluded.is_active, is_new = excluded.is_new, is_bestseller = excluded.is_bestseller;

update public.settings set
  store_name = 'stock',
  logo_url = '/assets/logo.svg',
  phone = '0522 33 44 55',
  whatsapp = '212610591514',
  email = 'contact@stock.ma',
  address = 'زنقة 12، حي الصناعي، الدار البيضاء',
  min_order = 300,
  delivery_fee = 25,
  free_delivery_from = 1500,
  promo_percent = 1,
  currency = 'د.م.',
  banners = '[{"url":"/assets/banners/banner-1.svg","link":""},{"url":"/assets/banners/banner-2.svg","link":""},{"url":"/assets/banners/banner-3.svg","link":""}]'::jsonb,
  banner_messages = '["روميز 1% على كل طلبية","توصيل مجاني فوق 1500 د.م.","منتجات جديدة كل أسبوع"]'::jsonb,
  business_info = 'توزيع مواد غذائية بالجملة — الدار البيضاء. أوقات العمل: الاثنين إلى السبت، 8:00 – 19:00.'
where id = true;

-- After the seed, promote yourself to admin once:
--   update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');
