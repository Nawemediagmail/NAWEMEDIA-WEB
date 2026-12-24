-- BEATRIZ LAB / Entrevista inicial v0.1
-- Aplicar en el Supabase existente miculka-logistica SOLO tras auditoría y autorización.
-- No modifica tablas o funciones de Miculka; agrega objetos con prefijo beatriz_.
-- Contiene datos de conocimiento personal, NO historias clínicas.
begin;

-- Acceso individual: solamente personas autorizadas manualmente.
-- La tabla no concede escrituras al cliente, y cada usuario solo puede verse a sí mismo.
create table if not exists public.beatriz_autorizados (
  email text primary key,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  constraint beatriz_autorizados_email_lowercase check (email = lower(email))
);
alter table public.beatriz_autorizados enable row level security;
revoke all on public.beatriz_autorizados from anon, authenticated;
grant select on public.beatriz_autorizados to authenticated;
create policy "Beatriz: verificar mi autorización"
on public.beatriz_autorizados for select to authenticated
using (
  activo
  and (select auth.uid()) is not null
  and email = lower((select auth.jwt() ->> 'email'))
);

-- Autorizar correos solo con SQL administrativo (NUNCA escribir datos privados en GitHub).
-- insert into public.beatriz_autorizados(email) values ('correo-confirmado');


create table if not exists public.beatriz_entrevista_respuestas (
  owner_id uuid not null references auth.users(id) on delete cascade,
  clave text not null check (clave ~ '^[A-F][0-9]+$'),
  texto text not null default '',
  estado text not null default 'borrador' check (estado in ('borrador','revisado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, clave)
);
alter table public.beatriz_entrevista_respuestas enable row level security;
revoke all on public.beatriz_entrevista_respuestas from anon, authenticated;
grant select,insert,update on public.beatriz_entrevista_respuestas to authenticated;

create policy "Beatriz: leer mis respuestas"
on public.beatriz_entrevista_respuestas for select to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.beatriz_autorizados a where a.email = lower((select auth.jwt() ->> 'email')) and a.activo));

create policy "Beatriz: crear mis respuestas"
on public.beatriz_entrevista_respuestas for insert to authenticated
with check (owner_id = (select auth.uid()) and exists (select 1 from public.beatriz_autorizados a where a.email = lower((select auth.jwt() ->> 'email')) and a.activo));

create policy "Beatriz: actualizar mis respuestas"
on public.beatriz_entrevista_respuestas for update to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.beatriz_autorizados a where a.email = lower((select auth.jwt() ->> 'email')) and a.activo))
with check (owner_id = (select auth.uid()) and exists (select 1 from public.beatriz_autorizados a where a.email = lower((select auth.jwt() ->> 'email')) and a.activo));

create table if not exists public.beatriz_entrevista_versiones (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  clave text not null,
  texto text not null,
  estado text not null,
  recorded_at timestamptz not null default now()
);
create index if not exists idx_beatriz_versiones_owner_clave
on public.beatriz_entrevista_versiones(owner_id,clave,recorded_at desc);
alter table public.beatriz_entrevista_versiones enable row level security;
revoke all on public.beatriz_entrevista_versiones from anon,authenticated;
grant select on public.beatriz_entrevista_versiones to authenticated;
create policy "Beatriz: leer mis versiones"
on public.beatriz_entrevista_versiones for select to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.beatriz_autorizados a where a.email = lower((select auth.jwt() ->> 'email')) and a.activo));

create schema if not exists beatriz_private;
revoke all on schema beatriz_private from public,anon,authenticated;

create or replace function beatriz_private.guardar_version_respuesta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
 if TG_OP = 'INSERT' then
  insert into public.beatriz_entrevista_versiones(owner_id,clave,texto,estado)
  values (new.owner_id,new.clave,new.texto,new.estado);
 elsif old.texto is distinct from new.texto or old.estado is distinct from new.estado then
  insert into public.beatriz_entrevista_versiones(owner_id,clave,texto,estado)
  values (new.owner_id,new.clave,new.texto,new.estado);
 end if;
 return new;
end;
$$;
revoke all on function beatriz_private.guardar_version_respuesta() from public,anon,authenticated;

drop trigger if exists beatriz_guardar_version on public.beatriz_entrevista_respuestas;
create trigger beatriz_guardar_version
after insert or update on public.beatriz_entrevista_respuestas
for each row execute function beatriz_private.guardar_version_respuesta();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('beatriz-private','beatriz-private',false,10485760,ARRAY['image/jpeg','image/png','image/webp','application/pdf','text/csv','application/csv','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

create policy "Beatriz: subir mis archivos"
on storage.objects for insert to authenticated
with check (
 bucket_id = 'beatriz-private'
 and (storage.foldername(name))[1] = (select auth.uid())::text
 and exists (select 1 from public.beatriz_autorizados a where a.email = lower((select auth.jwt() ->> 'email')) and a.activo)
);

create policy "Beatriz: ver mis archivos"
on storage.objects for select to authenticated
using (
 bucket_id = 'beatriz-private'
 and (storage.foldername(name))[1] = (select auth.uid())::text
 and exists (select 1 from public.beatriz_autorizados a where a.email = lower((select auth.jwt() ->> 'email')) and a.activo)
);

commit;

-- No cambiar configuraciones globales de Miculka Auth.
-- Autorizar el correo de Beatriz vía tabla beatriz_autorizados solo con SQL admin.
-- Para acceso por enlace, añadir Redirect URL exacta de /beatriz/ SIN reemplazar las existentes.
-- Probar que las cuentas no autorizadas NO ven datos de Miculka ni Beatriz.
