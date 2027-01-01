-- Acceso anónimo persistente por navegador. Los cuadernos existentes se conservan.
alter table public.beatriz_cuaderno_accesos
 add column if not exists origen text not null default 'codigo';

create table public.beatriz_cuaderno_limites (
 clave text not null,
 ventana timestamptz not null,
 intentos integer not null,
 primary key (clave, ventana)
);
alter table public.beatriz_cuaderno_limites enable row level security;
revoke all on public.beatriz_cuaderno_limites from public, anon, authenticated;
grant select, insert, update, delete on public.beatriz_cuaderno_limites to service_role;

create or replace function public.beatriz_cuaderno_registrar(p_hash text, p_red text)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
declare
 v timestamptz := date_trunc('hour', now());
 global_hits integer;
 local_hits integer;
 existing_revoked timestamptz;
 w uuid := gen_random_uuid();
begin
 if p_hash !~ '^[a-f0-9]{64}$' or p_red !~ '^[a-f0-9]{64}$' then return false; end if;
 perform pg_advisory_xact_lock(740923681);
 select revoked_at into existing_revoked from public.beatriz_cuaderno_accesos where token_sha256=p_hash;
 if found then return existing_revoked is null; end if;
 insert into public.beatriz_cuaderno_limites as l(clave,ventana,intentos)
 values ('global',v,1) on conflict (clave,ventana) do update set intentos=l.intentos+1
 returning intentos into global_hits;
 insert into public.beatriz_cuaderno_limites as l(clave,ventana,intentos)
 values (p_red,v,1) on conflict (clave,ventana) do update set intentos=l.intentos+1
 returning intentos into local_hits;
 if global_hits>200 or local_hits>20 then return false; end if;
 -- La tabla histórica de respuestas referencia el identificador de acceso temporal.
 -- El registro temporal queda revocado y solo sirve como referencia de integridad.
 insert into public.beatriz_temporal_accesos(workspace_id,token_sha256,expires_at,revoked_at)
 values (w,p_hash,now(),now());
 insert into public.beatriz_cuaderno_accesos(workspace_id,token_sha256,origen)
 values (w,p_hash,'navegador');
 return true;
end;
$$;
revoke all on function public.beatriz_cuaderno_registrar(text,text) from public, anon, authenticated;
grant execute on function public.beatriz_cuaderno_registrar(text,text) to service_role;
