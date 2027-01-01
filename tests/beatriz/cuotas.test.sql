-- Pruebas de sitio/beatriz/backend/cuaderno-cuotas.sql (psql -v ON_ERROR_STOP=1; falla si algo no se cumple).
insert into public.beatriz_cuaderno_accesos(workspace_id,token_sha256,origen) values
 ('00000000-0000-0000-0000-000000000001', repeat('a',64), 'navegador'),
 ('00000000-0000-0000-0000-000000000002', repeat('b',64), 'codigo'),
 ('00000000-0000-0000-0000-000000000003', repeat('c',64), 'navegador');
update public.beatriz_cuaderno_accesos set revoked_at=now() where workspace_id='00000000-0000-0000-0000-000000000003';

-- Subidas: validación, revocados y ritmo por cuaderno (20 por hora).
do $$
declare w1 uuid := '00000000-0000-0000-0000-000000000001'; i int; n int := 0;
begin
 assert public.beatriz_cuaderno_reservar(w1,'subida',5000000), 'una subida normal debe pasar';
 assert not public.beatriz_cuaderno_reservar(w1,'subida',9500001), 'más de 9,5 MB se rechaza';
 assert not public.beatriz_cuaderno_reservar(w1,'borrar',0), 'tipo desconocido se rechaza';
 assert not public.beatriz_cuaderno_reservar('00000000-0000-0000-0000-000000000003','subida',1), 'revocado se rechaza';
 assert not public.beatriz_cuaderno_reservar('00000000-0000-0000-0000-0000000000ff','guardado',0), 'inexistente se rechaza';
 for i in 1..30 loop if public.beatriz_cuaderno_reservar(w1,'subida',1000) then n := n+1; end if; end loop;
 assert n = 19, format('deben pasar 19 subidas más en la hora, pasaron %s', n);
 perform public.beatriz_cuaderno_liberar(w1, 1000);
 select archivos into n from public.beatriz_cuaderno_cuotas where workspace_id=w1;
 assert n = 19, format('liberar descuenta un archivo, quedan %s', n);
end $$;

-- Topes por cuaderno de navegador: 150 MiB y 40 archivos.
do $$
declare w1 uuid := '00000000-0000-0000-0000-000000000001';
begin
 delete from public.beatriz_cuaderno_limites;
 update public.beatriz_cuaderno_cuotas set bytes = 157286400 - 100, archivos = 5 where workspace_id=w1;
 assert not public.beatriz_cuaderno_reservar(w1,'subida',1000), 'pasa el tope de 150 MiB';
 assert public.beatriz_cuaderno_reservar(w1,'subida',100), 'justo hasta el tope entra';
 delete from public.beatriz_cuaderno_limites;
 update public.beatriz_cuaderno_cuotas set bytes = 0, archivos = 40 where workspace_id=w1;
 assert not public.beatriz_cuaderno_reservar(w1,'subida',1), 'pasa 40 archivos';
end $$;

-- Cuaderno con código: tope mayor y fuera del techo global de navegador (60 subidas por hora).
do $$
declare w2 uuid := '00000000-0000-0000-0000-000000000002';
begin
 delete from public.beatriz_cuaderno_limites;
 insert into public.beatriz_cuaderno_cuotas(workspace_id,bytes,archivos) values (w2, 300000000, 10)
  on conflict (workspace_id) do update set bytes=excluded.bytes, archivos=excluded.archivos;
 assert public.beatriz_cuaderno_reservar(w2,'subida',9000000), 'código: con 300 MB usados entra otro';
 insert into public.beatriz_cuaderno_limites values ('subida:navegador', date_trunc('hour',now()), 60);
 assert not public.beatriz_cuaderno_reservar('00000000-0000-0000-0000-000000000001','subida',1), 'techo global de navegador';
 assert public.beatriz_cuaderno_reservar(w2,'subida',1), 'el techo de navegador no frena al cuaderno con código';
end $$;

-- Guardados: 1200 por hora por cuaderno; techo global de navegador 3000 por hora.
do $$
declare w1 uuid := '00000000-0000-0000-0000-000000000001'; w2 uuid := '00000000-0000-0000-0000-000000000002'; i int; n int := 0;
begin
 delete from public.beatriz_cuaderno_limites;
 for i in 1..1205 loop if public.beatriz_cuaderno_reservar(w1,'guardado',0) then n := n+1; end if; end loop;
 assert n = 1200, format('1200 guardados por hora, pasaron %s', n);
 delete from public.beatriz_cuaderno_limites;
 insert into public.beatriz_cuaderno_limites values ('guardado:navegador', date_trunc('hour',now()), 3000);
 assert not public.beatriz_cuaderno_reservar(w1,'guardado',0), 'techo global de guardados de navegador';
 assert public.beatriz_cuaderno_reservar(w2,'guardado',0), 'el cuaderno con código sigue guardando';
end $$;

-- Techo total del bucket (3 GiB entre todos los cuadernos).
do $$
declare w2 uuid := '00000000-0000-0000-0000-000000000002';
begin
 delete from public.beatriz_cuaderno_limites;
 update public.beatriz_cuaderno_cuotas set bytes = 3221225472 - 10 where workspace_id=w2;
 assert not public.beatriz_cuaderno_reservar('00000000-0000-0000-0000-000000000001','subida',100), 'techo total del bucket';
end $$;

-- Permisos: solo service_role ejecuta y lee.
do $$ begin
 assert not has_function_privilege('anon','public.beatriz_cuaderno_reservar(uuid,text,bigint)','execute'), 'anon no ejecuta';
 assert not has_function_privilege('authenticated','public.beatriz_cuaderno_liberar(uuid,bigint)','execute'), 'authenticated no ejecuta';
 assert not has_table_privilege('anon','public.beatriz_cuaderno_cuotas','select'), 'anon no lee cuotas';
 assert has_function_privilege('service_role','public.beatriz_cuaderno_reservar(uuid,text,bigint)','execute'), 'service_role ejecuta';
end $$;
select 'cuotas: todas las pruebas pasaron' as resultado;
