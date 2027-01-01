-- Esquema mínimo para probar sitio/beatriz/backend/cuaderno-cuotas.sql en un Postgres vacío (no es producción).
do $$ begin
 if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
 if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
 if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.beatriz_cuaderno_accesos (
 workspace_id uuid primary key,
 token_sha256 text not null unique,
 created_at timestamptz not null default now(),
 revoked_at timestamptz,
 origen text not null default 'codigo'
);
create table public.beatriz_cuaderno_limites (
 clave text not null, ventana timestamptz not null, intentos integer not null, primary key (clave, ventana)
);
