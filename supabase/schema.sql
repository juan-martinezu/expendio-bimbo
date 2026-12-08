-- Expendio Bimbo · esquema. Pegar completo en Supabase → SQL Editor → Run.
-- Se puede volver a correr sin borrar datos.

create table if not exists public.products (
  id           bigint generated always as identity primary key,
  nombre       text not null check (length(trim(nombre)) > 0),
  marca        text not null default 'Bimbo',
  categoria    text not null default 'Otros',
  medida       text not null default '',
  precio       numeric(10,2) not null check (precio >= 0),
  promo_cant   int check (promo_cant >= 2),
  promo_precio numeric(10,2) check (promo_precio >= 0),
  stock        int not null default 0 check (stock >= 0),
  icono        text not null default 'loaf',
  color        text not null default '#e8f1ff',
  activo       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((promo_cant is null) = (promo_precio is null))
);

-- Foto del producto (ver imagenes.sql). En revisión o sin URL = la tienda muestra el ícono.
alter table public.products add column if not exists imagen_url      text check (imagen_url ~ '^https://');
alter table public.products add column if not exists imagen_fuente   text;
alter table public.products add column if not exists imagen_revision boolean not null default false;
alter table public.products add column if not exists imagen_nota     text;

create table if not exists public.orders (
  id         bigint generated always as identity primary key,
  folio      text unique,
  clave      uuid unique,            -- evita pedidos duplicados al reintentar
  cliente    text not null,
  telefono   text not null,
  modo       text not null check (modo in ('tienda','domicilio')),
  direccion  text not null default '',
  hora       text not null default '',
  pago       text not null default '',
  notas      text not null default '',
  subtotal   numeric(10,2) not null default 0,
  envio      numeric(10,2) not null default 0,
  total      numeric(10,2) not null default 0,
  estado     text not null default 'pendiente' check (estado in ('pendiente','entregado','cancelado')),
  created_at timestamptz not null default now()
);

-- Pago en línea con Mercado Pago.
alter table public.orders add column if not exists pago_estado text not null default 'pendiente'
  check (pago_estado in ('pendiente','pagado','reembolsar'));
alter table public.orders add column if not exists mp_preference text;
alter table public.orders add column if not exists mp_payment    text;
alter table public.orders add column if not exists pagado_at     timestamptz;
-- Cuenta del comprador (null = compró sin cuenta).
alter table public.orders add column if not exists user_id uuid references auth.users(id) on delete set null;
create index if not exists orders_user on public.orders (user_id, created_at desc);

create table if not exists public.order_items (
  id          bigint generated always as identity primary key,
  order_id    bigint not null references public.orders(id) on delete cascade,
  product_id  bigint not null references public.products(id),
  nombre      text not null,
  marca       text not null,
  cantidad    int not null check (cantidad > 0),
  precio_unit numeric(10,2) not null,
  importe     numeric(10,2) not null
);

-- Quién es administrador (ver README para agregar tu usuario).
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- Datos del comprador con cuenta, para no volver a escribirlos. Los guarda create_order.
create table if not exists public.perfiles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  nombre     text not null,
  telefono   text not null,
  updated_at timestamptz not null default now()
);
alter table public.perfiles add column if not exists foto_url text;
alter table public.perfiles enable row level security;
drop policy if exists perfil_propio on public.perfiles;
create policy perfil_propio on public.perfiles for select to authenticated using (user_id = auth.uid());
grant select on public.perfiles to authenticated;

-- Foto de perfil: cada quien solo puede escribir su propio archivo <id>/foto.jpg (lectura por enlace público).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatares', 'avatares', true, 307200, array['image/jpeg'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists avatar_ver on storage.objects;
create policy avatar_ver on storage.objects for select to authenticated
  using (bucket_id = 'avatares' and name = auth.uid()::text || '/foto.jpg');
drop policy if exists avatar_subir on storage.objects;
create policy avatar_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'avatares' and name = auth.uid()::text || '/foto.jpg');
drop policy if exists avatar_cambiar on storage.objects;
create policy avatar_cambiar on storage.objects for update to authenticated
  using (bucket_id = 'avatares' and name = auth.uid()::text || '/foto.jpg')
  with check (bucket_id = 'avatares' and name = auth.uid()::text || '/foto.jpg');
drop policy if exists avatar_borrar on storage.objects;
create policy avatar_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'avatares' and name = auth.uid()::text || '/foto.jpg');

-- El comprador edita su perfil. La foto solo puede ser su propio archivo (null = sin foto).
create or replace function public.save_profile(p_nombre text, p_telefono text, p_foto text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_nombre text := trim(coalesce(p_nombre, ''));
  v_tel    text := regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g');
begin
  if auth.uid() is null then raise exception 'Entra a tu cuenta.'; end if;
  if v_nombre = '' or length(v_nombre) > 80 then raise exception 'Escribe tu nombre.'; end if;
  if length(v_tel) < 10 or length(v_tel) > 15 then raise exception 'Escribe un teléfono de 10 dígitos.'; end if;
  if p_foto is not null and p_foto !~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/avatares/'
                                       || auth.uid()::text || '/foto\.jpg(\?v=[0-9]+)?$') then
    raise exception 'La foto no es válida.';
  end if;
  insert into perfiles (user_id, nombre, telefono, foto_url) values (auth.uid(), v_nombre, v_tel, p_foto)
  on conflict (user_id) do update set nombre = excluded.nombre, telefono = excluded.telefono,
    foto_url = excluded.foto_url, updated_at = now();
end $$;
revoke execute on function public.save_profile(text, text, text) from public, anon;
grant execute on function public.save_profile(text, text, text) to authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from admins where user_id = auth.uid()) $$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as
$$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

/* ---------- permisos ---------- */
alter table public.products    enable row level security;
alter table public.orders      enable row level security;
alter table public.order_items enable row level security;
alter table public.admins      enable row level security;   -- sin políticas: nadie la lee ni escribe desde la web

drop policy if exists productos_publicos on public.products;
create policy productos_publicos on public.products for select to anon, authenticated using (activo);
drop policy if exists productos_admin_ver on public.products;
create policy productos_admin_ver on public.products for select to authenticated using (public.is_admin());
drop policy if exists productos_admin_alta on public.products;
create policy productos_admin_alta on public.products for insert to authenticated with check (public.is_admin());
drop policy if exists productos_admin_cambio on public.products;
create policy productos_admin_cambio on public.products for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Pedidos: el admin solo los lee; se crean y cambian únicamente con las funciones de abajo.
drop policy if exists pedidos_admin_ver on public.orders;
create policy pedidos_admin_ver on public.orders for select to authenticated using (public.is_admin());
drop policy if exists partidas_admin_ver on public.order_items;
create policy partidas_admin_ver on public.order_items for select to authenticated using (public.is_admin());

-- El comprador con cuenta ve solo sus pedidos.
drop policy if exists pedidos_cliente_ver on public.orders;
create policy pedidos_cliente_ver on public.orders for select to authenticated using (user_id = auth.uid());
drop policy if exists partidas_cliente_ver on public.order_items;
create policy partidas_cliente_ver on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));

grant select on public.products to anon, authenticated;
grant insert, update on public.products to authenticated;
grant select on public.orders, public.order_items to authenticated;
-- La función mp-checkout lee el pedido y guarda el id del cobro.
grant select, update (mp_preference) on public.orders to service_role;

/* ---------- crear pedido (público) ---------- */
create or replace function public.create_order(cliente jsonb, items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_clave   uuid := nullif(cliente->>'clave','')::uuid;
  v_nombre  text := trim(coalesce(cliente->>'nombre',''));
  v_tel     text := regexp_replace(coalesce(cliente->>'telefono',''), '\D', '', 'g');
  v_modo    text := coalesce(cliente->>'modo','');
  v_pago    text := coalesce(cliente->>'pago','');
  v_order   orders%rowtype;
  v_prod    products%rowtype;
  v_item    record;
  v_importe numeric;
  v_sub     numeric := 0;
begin
  if v_clave is not null then
    perform pg_advisory_xact_lock(hashtext(v_clave::text));
    select * into v_order from orders o where o.clave = v_clave;
  end if;

  if v_order.id is null then
    if v_nombre = '' or length(v_nombre) > 80 then raise exception 'Escribe tu nombre.'; end if;
    if length(v_tel) < 10 or length(v_tel) > 15 then raise exception 'Escribe un teléfono de 10 dígitos.'; end if;
    if v_modo <> 'tienda' then raise exception 'Por ahora solo puedes recoger en tienda.'; end if;
    if v_pago not in ('Mercado Pago','En tienda') then raise exception 'Elige cómo vas a pagar.'; end if;
    if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 1 and 100 then
      raise exception 'El pedido está vacío o es demasiado grande.';
    end if;

    insert into orders (clave, user_id, cliente, telefono, modo, hora, pago, notas)
    values (v_clave, auth.uid(), v_nombre, v_tel, v_modo,
            left(coalesce(cliente->>'hora',''), 40),
            v_pago,
            left(trim(coalesce(cliente->>'notas','')), 500))
    returning * into v_order;

    if auth.uid() is not null then
      insert into perfiles (user_id, nombre, telefono) values (auth.uid(), v_nombre, v_tel)
      on conflict (user_id) do update set nombre = excluded.nombre, telefono = excluded.telefono, updated_at = now();
    end if;

    -- Orden por id: dos pedidos simultáneos bloquean filas en el mismo orden.
    for v_item in
      select (e->>'id')::bigint as pid, sum((e->>'cantidad')::int) as cant
      from jsonb_array_elements(items) e
      group by 1 order by 1
    loop
      if v_item.cant is null or v_item.cant < 1 or v_item.cant > 100 then
        raise exception 'Cantidad no válida.';
      end if;
      select * into v_prod from products p where p.id = v_item.pid and p.activo for update;
      if not found then raise exception 'Un producto de tu pedido ya no está disponible.'; end if;
      if v_prod.stock < v_item.cant then
        raise exception 'Solo quedan % de % (%).', v_prod.stock, v_prod.nombre, v_prod.marca;
      end if;

      if v_prod.promo_cant is null then
        v_importe := v_item.cant * v_prod.precio;
      else
        v_importe := (v_item.cant / v_prod.promo_cant) * v_prod.promo_precio
                   + (v_item.cant % v_prod.promo_cant) * v_prod.precio;
      end if;

      update products set stock = stock - v_item.cant where id = v_prod.id;
      insert into order_items (order_id, product_id, nombre, marca, cantidad, precio_unit, importe)
      values (v_order.id, v_prod.id, v_prod.nombre, v_prod.marca, v_item.cant, v_prod.precio, v_importe);
      v_sub := v_sub + v_importe;
    end loop;

    update orders set folio = 'P-' || lpad(v_order.id::text, 5, '0'),
                      subtotal = v_sub, total = v_sub
    where id = v_order.id
    returning * into v_order;
  end if;

  return jsonb_build_object(
    'folio', v_order.folio, 'subtotal', v_order.subtotal, 'envio', v_order.envio, 'total', v_order.total,
    'partidas', (select jsonb_agg(jsonb_build_object(
                   'nombre', i.nombre, 'marca', i.marca, 'cantidad', i.cantidad, 'importe', i.importe) order by i.id)
                 from order_items i where i.order_id = v_order.id));
end $$;

/* ---------- pago en línea ---------- */
-- Estado y ticket de un pedido. La clave (uuid al azar) la tiene quien lo hizo y quien reciba su ticket.
create or replace function public.order_status(p_clave uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('folio', o.folio, 'total', o.total, 'hora', o.hora, 'estado', o.estado, 'pago', o.pago, 'pago_estado', o.pago_estado,
    'cliente', o.cliente, 'tel_fin', right(o.telefono, 4), 'notas', o.notas, 'creado', o.created_at,
    'partidas', (select jsonb_agg(jsonb_build_object(
                   'nombre', i.nombre, 'marca', i.marca, 'cantidad', i.cantidad, 'importe', i.importe,
                   'precio_unit', case when i.importe = i.cantidad * i.precio_unit then i.precio_unit end,
                   'icono', p.icono, 'color', p.color) order by i.id)
                 from order_items i join products p on p.id = i.product_id where i.order_id = o.id))
  from orders o where o.clave = p_clave
$$;

-- El cliente eligió pago en línea por error: lo cambia a pago en tienda (deja de vencer a los 30 min).
-- Si aun así llega un pago de un enlace ya abierto, mark_paid lo marca como pagado.
create or replace function public.switch_to_store(p_clave uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update orders set pago = 'En tienda'
  where clave = p_clave and estado = 'pendiente' and pago_estado = 'pendiente' and pago = 'Mercado Pago';
  if not found then raise exception 'Este pedido ya no se puede cambiar (está pagado o cancelado).'; end if;
end $$;

-- El cliente cancela su pedido sin pagar y las piezas regresan.
create or replace function public.cancel_my_order(p_clave uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_order orders%rowtype;
begin
  select * into v_order from orders where clave = p_clave for update;
  if not found or v_order.estado <> 'pendiente' then raise exception 'Este pedido ya no se puede cancelar.'; end if;
  if v_order.pago_estado = 'pagado' then
    raise exception 'Ya está pagado: escríbenos por WhatsApp para cancelarlo y devolverte tu dinero.';
  end if;
  update orders set estado = 'cancelado' where id = v_order.id;
  update products p set stock = p.stock + i.cantidad
  from order_items i where i.order_id = v_order.id and i.product_id = p.id;
end $$;

-- La llama solo la función mp-webhook, con datos consultados directamente a Mercado Pago.
create or replace function public.mark_paid(p_order bigint, p_payment text, p_amount numeric) returns text
language plpgsql security definer set search_path = public as $$
declare v_order orders%rowtype;
begin
  select * into v_order from orders where id = p_order for update;
  if not found then return 'sin_pedido'; end if;
  if v_order.mp_payment = p_payment then return 'repetido'; end if;
  if v_order.mp_payment is not null then return 'pago_doble'; end if;
  if p_amount is distinct from v_order.total then return 'monto_distinto'; end if;
  -- Si pagó cuando ya se había cancelado, hay que devolverle el dinero.
  update orders set mp_payment = p_payment, pagado_at = now(),
         pago_estado = case when estado = 'cancelado' then 'reembolsar' else 'pagado' end
  where id = p_order;
  return 'ok';
end $$;

-- Cancela los pedidos sin pagar después de 30 minutos y regresa las piezas.
create or replace function public.expire_unpaid() returns int
language plpgsql security definer set search_path = public as $$
declare v_order record; v_total int := 0;
begin
  for v_order in
    update orders set estado = 'cancelado'
    where estado = 'pendiente' and pago_estado = 'pendiente' and pago = 'Mercado Pago'
      and created_at < now() - interval '30 minutes'
    returning id
  loop
    update products p set stock = p.stock + i.cantidad
    from order_items i where i.order_id = v_order.id and i.product_id = p.id;
    v_total := v_total + 1;
  end loop;
  return v_total;
end $$;

create extension if not exists pg_cron;
select cron.schedule('expirar-pedidos', '*/5 * * * *', 'select public.expire_unpaid()');

-- Avisos en vivo del panel de administración (las políticas siguen aplicando: solo el admin recibe todo).
do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders') then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;

/* ---------- acciones de administrador ---------- */
create or replace function public.cancel_order(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado.'; end if;
  update orders set estado = 'cancelado',
         pago_estado = case when pago_estado = 'pagado' then 'reembolsar' else pago_estado end
  where id = p_id and estado = 'pendiente';
  if not found then raise exception 'Solo se pueden cancelar pedidos pendientes.'; end if;
  update products p set stock = p.stock + i.cantidad
  from order_items i where i.order_id = p_id and i.product_id = p.id;
end $$;

create or replace function public.deliver_order(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'No autorizado.'; end if;
  update orders set estado = 'entregado'
  where id = p_id and estado = 'pendiente' and (pago <> 'Mercado Pago' or pago_estado = 'pagado');
  if not found then raise exception 'El pedido no está pagado o ya no está pendiente.'; end if;
end $$;

-- Suma (o resta, con número negativo) existencias sin pisar ventas simultáneas.
create or replace function public.add_stock(p_id bigint, p_cant int) returns int
language plpgsql security definer set search_path = public as $$
declare v_stock int;
begin
  if not is_admin() then raise exception 'No autorizado.'; end if;
  update products set stock = stock + p_cant where id = p_id and stock + p_cant >= 0
  returning stock into v_stock;
  if not found then raise exception 'La existencia no puede quedar en negativo.'; end if;
  return v_stock;
end $$;

revoke execute on function public.create_order(jsonb, jsonb), public.cancel_order(bigint),
  public.deliver_order(bigint), public.add_stock(bigint, int), public.is_admin() from public, anon, authenticated;
grant execute on function public.create_order(jsonb, jsonb) to anon, authenticated;
grant execute on function public.cancel_order(bigint), public.deliver_order(bigint),
  public.add_stock(bigint, int), public.is_admin() to authenticated;

revoke execute on function public.order_status(uuid), public.mark_paid(bigint, text, numeric),
  public.expire_unpaid() from public, anon, authenticated;
grant execute on function public.order_status(uuid) to anon, authenticated;
grant execute on function public.mark_paid(bigint, text, numeric) to service_role;

revoke execute on function public.switch_to_store(uuid), public.cancel_my_order(uuid) from public;
grant execute on function public.switch_to_store(uuid), public.cancel_my_order(uuid) to anon, authenticated;
