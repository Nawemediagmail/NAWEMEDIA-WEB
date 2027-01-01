-- BEATRIZ LAB · cuotas del cuaderno (Codex P1 en #81). Solo objetos con prefijo beatriz_.
-- Limita subidas (bytes totales, cantidad y ritmo) y guardados (ritmo) por cuaderno, y pone
-- un techo global para los cuadernos creados desde el navegador, para proteger el Supabase
-- compartido con Miculka. Reversión: ver el final del archivo.

create table if not exists public.beatriz_cuaderno_cuotas (
 workspace_id uuid primary key references public.beatriz_cuaderno_accesos(workspace_id) on delete cascade,
 bytes bigint not null default 0 check (bytes >= 0),
 archivos integer not null default 0 check (archivos >= 0),
 updated_at timestamptz not null default now()
);
alter table public.beatriz_cuaderno_cuotas enable row level security;
revoke all on public.beatriz_cuaderno_cuotas from public, anon, authenticated;
grant select, insert, update, delete on public.beatriz_cuaderno_cuotas to service_role;

-- Reserva cupo antes de subir (p_tipo='subida', p_bytes=tamaño) o antes de guardar texto
-- (p_tipo='guardado', p_bytes=0). Devuelve false si se pasa algún límite.
create or replace function public.beatriz_cuaderno_reservar(p_workspace uuid, p_tipo text, p_bytes bigint)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
declare
 v timestamptz := date_trunc('hour', now());
 v_origen text;
 v_revocado timestamptz;
 v_bytes bigint;
 v_archivos integer;
 v_total bigint;
 hits integer;
 -- Límites por cuaderno (los de código emitido por Náwel son más amplios).
 max_bytes bigint;
 max_archivos integer;
 max_subidas_hora constant integer := 20;
 max_guardados_hora constant integer := 1200;
 -- Techos globales para cuadernos creados desde el navegador.
 max_subidas_navegador_hora constant integer := 60;
 max_guardados_navegador_hora constant integer := 3000;
 -- Techo del bucket para todos los cuadernos.
 max_bytes_total constant bigint := 3221225472; -- 3 GiB
begin
 if p_tipo not in ('subida','guardado') or p_bytes is null or p_bytes < 0 or p_bytes > 9500000 then return false; end if;
 select origen, revoked_at into v_origen, v_revocado from public.beatriz_cuaderno_accesos where workspace_id = p_workspace;
 if not found or v_revocado is not null then return false; end if;
 max_bytes := case when v_origen = 'codigo' then 524288000 else 157286400 end;   -- 500 MiB / 150 MiB
 max_archivos := case when v_origen = 'codigo' then 150 else 40 end;

 if p_tipo = 'guardado' then
  insert into public.beatriz_cuaderno_limites as l(clave,ventana,intentos)
  values ('guardado:'||p_workspace, v, 1) on conflict (clave,ventana) do update set intentos = l.intentos + 1
  returning intentos into hits;
  if hits > max_guardados_hora then return false; end if;
  if v_origen <> 'codigo' then
   insert into public.beatriz_cuaderno_limites as l(clave,ventana,intentos)
   values ('guardado:navegador', v, 1) on conflict (clave,ventana) do update set intentos = l.intentos + 1
   returning intentos into hits;
   if hits > max_guardados_navegador_hora then return false; end if;
  end if;
  return true;
 end if;

 -- Subida: serializar para que dos subidas simultáneas no pasen el tope.
 perform pg_advisory_xact_lock(740923682);
 insert into public.beatriz_cuaderno_limites as l(clave,ventana,intentos)
 values ('subida:'||p_workspace, v, 1) on conflict (clave,ventana) do update set intentos = l.intentos + 1
 returning intentos into hits;
 if hits > max_subidas_hora then return false; end if;
 if v_origen <> 'codigo' then
  insert into public.beatriz_cuaderno_limites as l(clave,ventana,intentos)
  values ('subida:navegador', v, 1) on conflict (clave,ventana) do update set intentos = l.intentos + 1
  returning intentos into hits;
  if hits > max_subidas_navegador_hora then return false; end if;
 end if;
 insert into public.beatriz_cuaderno_cuotas(workspace_id) values (p_workspace) on conflict do nothing;
 select bytes, archivos into v_bytes, v_archivos from public.beatriz_cuaderno_cuotas where workspace_id = p_workspace for update;
 select coalesce(sum(bytes),0) into v_total from public.beatriz_cuaderno_cuotas;
 if v_bytes + p_bytes > max_bytes or v_archivos + 1 > max_archivos or v_total + p_bytes > max_bytes_total then return false; end if;
 update public.beatriz_cuaderno_cuotas set bytes = bytes + p_bytes, archivos = archivos + 1, updated_at = now()
  where workspace_id = p_workspace;
 return true;
end;
$$;

-- Devuelve el cupo si la subida falló después de reservar.
create or replace function public.beatriz_cuaderno_liberar(p_workspace uuid, p_bytes bigint)
returns void language sql security definer set search_path = pg_catalog, public as $$
 update public.beatriz_cuaderno_cuotas
    set bytes = greatest(bytes - greatest(p_bytes,0), 0), archivos = greatest(archivos - 1, 0), updated_at = now()
  where workspace_id = p_workspace;
$$;

revoke all on function public.beatriz_cuaderno_reservar(uuid,text,bigint) from public, anon, authenticated;
revoke all on function public.beatriz_cuaderno_liberar(uuid,bigint) from public, anon, authenticated;
grant execute on function public.beatriz_cuaderno_reservar(uuid,text,bigint) to service_role;
grant execute on function public.beatriz_cuaderno_liberar(uuid,bigint) to service_role;

-- Reversión (después de volver a publicar la función anterior):
-- drop function if exists public.beatriz_cuaderno_reservar(uuid,text,bigint);
-- drop function if exists public.beatriz_cuaderno_liberar(uuid,bigint);
-- drop table if exists public.beatriz_cuaderno_cuotas;
