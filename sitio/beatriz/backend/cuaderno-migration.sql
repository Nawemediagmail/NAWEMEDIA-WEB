create table public.beatriz_cuaderno_accesos (
 workspace_id uuid primary key,
 token_sha256 text not null unique check (token_sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),
 revoked_at timestamptz
);
alter table public.beatriz_cuaderno_accesos enable row level security;
revoke all on public.beatriz_cuaderno_accesos from anon, authenticated, public;
grant select, insert, update, delete on public.beatriz_cuaderno_accesos to service_role;