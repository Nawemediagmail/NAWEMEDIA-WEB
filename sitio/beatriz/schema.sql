-- BEATRIZ LAB / Entrevista inicial v0.1
-- Ejecutar SOLO en un proyecto Supabase independiente de los demás negocios.
-- Contiene datos de conocimiento personal, NO historias clínicas.
begin;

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
revoke all on public.beatriz_entrevista_respuestas from anon;
grant select,insert,update on public.beatriz_entrevista_respuestas to authenticated;

create policy "Beatriz: leer mis respuestas"
on public.beatriz_entrevista_respuestas for select to authenticated
using (owner_id = (select auth.uid()));

create policy "Beatriz: crear mis respuestas"
on public.beatriz_entrevista_respuestas for insert to authenticated
with check (owner_id = (select auth.uid()));

create policy "Beatriz: actualizar mis respuestas"
on public.beatriz_entrevista_respuestas for update to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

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
using (owner_id = (select auth.uid()));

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

insert into storage.buckets(id,name,public,file_size_limit)
values ('beatriz-private','beatriz-private',false,10485760)
on conflict (id) do update set public=false,file_size_limit=10485760;

create policy "Beatriz: subir mis archivos"
on storage.objects for insert to authenticated
with check (
 bucket_id = 'beatriz-private'
 and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "Beatriz: ver mis archivos"
on storage.objects for select to authenticated
using (
 bucket_id = 'beatriz-private'
 and (storage.foldername(name))[1] = (select auth.uid())::text
);

commit;

-- Después: desactivar altas abiertas en Supabase Auth; invitar únicamente a
-- Beatriz y establecer Site URL y Redirect URL https://www.nawemedia.com/beatriz/
-- Probar que otro usuario autenticado NO puede leer ni escribir datos ajenos.
