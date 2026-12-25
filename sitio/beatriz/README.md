# BEATRIZ LAB — Entrevista por voz v0.3 (24/12/2026)

Cuestionario de 20 preguntas abiertas en seis capítulos, pensado para Beatriz, con una pregunta por pantalla, botones grandes, dictado, grabación de voz y lectura en español. El botón de lectura utiliza un **guion ampliado de explicación oral** diferente del enunciado breve visible.

## Acceso temporal sin correo electrónico

- Abrir el enlace **privado** enviado a Beatriz: `https://www.nawemedia.com/beatriz/#acceso=<TOKEN>`.
- El token es aleatorio de 256 bits, **no figura en este repositorio ni en el código fuente**. Solamente su hash SHA-256 está en la tabla `public.beatriz_temporal_accesos` del Supabase existente `miculka-logistica`.
- El token llega al navegador en un fragmento URL (el servidor HTTP no lo recibe en la URL). La app lo guarda solo en `sessionStorage` y lo retira de la barra de direcciones. A partir de ahí, lo envía en el cuerpo de solicitudes POST al servicio privado.
- El enlace es una **credencial transferible**: quien lo reciba tendrá acceso a las respuestas mientras no venza. No afirmar que un enlace es imposible de filtrar.
- Acceso vigente durante 48 horas, hasta **26/12/2026 18:57 UTC** (15:57 en Argentina). Se puede revocar manualmente mediante `update public.beatriz_temporal_accesos set revoked_at=now() where workspace_id='<UUID_INTERNO>'`. No borrar datos antes de exportarlos.
- En el enlace público sin fragmento solo hay una demostración que **no guarda** respuestas ni audio. El sistema de autenticación de Miculka no se modifica.

## Almacenamiento temporal

- Supabase compartido: `miculka-logistica`, sin alterar las tablas operativas de Miculka.
- Nuevas tablas `beatriz_temporal_accesos`, `beatriz_temporal_respuestas` y `beatriz_temporal_versiones`. RLS activado y ningún permiso de lectura para `anon` ni `authenticated`.
- El servicio `beatriz-entrevista-temporal` de Supabase Edge Functions verifica el token, la vigencia, el origen permitido y el tipo de operación. Solamente después usa la clave de servicio **del entorno de servidor**, nunca en la página web.
- Código fuente del servicio: `backend/edge-function.ts`. Desplegado en el Supabase existente con `verify_jwt=false` porque realiza su propia validación de credencial por cada solicitud.
- Audios y adjuntos en bucket privado `beatriz-private`, bajo `temporal/<workspace>/.../`. Formatos de audio `webm`, `mp4`, `ogg`, imágenes, PDF, CSV y Excel. Límite efectivo de carga: 9,5 MB por archivo.
- La opción «Grabar voz» conserva el audio **sin transcribirlo** y registra un marcador textual para contabilizar esa pregunta como respondida. El modo demostración no carga archivos.

## Verificaciones realizadas

- Endpoint real de acceso válido devolvió `200` con lista de respuestas y vencimiento.
- Se probó una escritura ficticia a través del endpoint: HTTP `200`; se comprobó en base de datos y luego se borró esa respuesta y su versión de prueba.
- Token inválido devolvió `403`.
- Se verificaron RLS y ausencia de privilegios directos para cuentas anónimas y autenticadas.
- Quedan pendientes pruebas funcionales de grabación/subida y lectura en voz alta en la tablet real, además de validar recarga y continuidad después de cerrar Chrome.

## Guardado (corrección del 24/12/2026)

- Todas las escrituras de texto, incluido el marcador de audio, salen de a una y en orden, con la pregunta fijada al momento de encolarlas.
- Al tocar «Guardar y seguir», «Anterior», «Dejar para después» o «Volver al inicio», el texto y los botones quedan bloqueados hasta que el servidor confirma; si falla, se queda en la misma pregunta con el texto intacto.
- El dictado espera hasta 2,5 s el texto final al detenerse; si llega más tarde, se guarda en la pregunta donde se dictó.
- El marcador «Respuesta grabada en audio adjunto» nunca reemplaza un texto escrito.
- El aviso al cerrar la página cubre cualquier pregunta con cambios sin guardar.
- Tests: `node --test tests/beatriz/*.test.js` (sin dependencias ni red).

## Propuesta de recuperación pendiente de despliegue

- Las grabaciones que fallan permanecen en memoria con opción de reintento. Salir de la pregunta exige confirmación si siguen pendientes. Cerrar o recargar la página elimina ese audio no subido.
- Al pasar a segundo plano se solicita el envío inmediato con `keepalive`, respetando el orden de escrituras. El navegador puede interrumpir solicitudes; no se considera confirmado hasta recibir respuesta.
- El texto pendiente se conserva en `localStorage` por espacio y pregunta, sin guardar el token en esa clave. El contenido queda en texto legible para quien acceda al perfil del navegador; borrar datos del navegador lo elimina. Una huella del enlace permite encontrar el espacio en una recarga sin conexión. Con un enlace renovado, la primera identificación del espacio requiere conexión.
- Los borradores se eliminan tras confirmación del servidor. Se comparan fechas locales y del servidor; relojes incorrectos pueden afectar esa comparación. Un conflicto detectado conserva el borrador y bloquea la edición de esa respuesta para revisión. No evita carreras entre dispositivos: ver propuesta P4.
- El frontend nuevo requiere desplegar conjuntamente la función revisada, que devuelve `workspace_id` y `updated_at` tras validar el token. Este PR no despliega ninguno de los dos.
- La rama de este borrador desactiva sus despliegues automáticos en `sitio/vercel.json`. Retirar esa excepción de rama antes de un eventual merge.

## Tablet Android: validación manual pendiente

Registrar fecha, versión de Chrome y resultado por ítem antes de dar por validada la experiencia. Ninguna prueba siguiente fue realizada en este PR.

| Prueba | Resultado |
| --- | --- |
| Dictado: resultado final después de detener y evento `onend` | Pendiente |
| Dictado con Gboard y bloqueo del campo durante navegación | Pendiente |
| Grabar audio, fallar la subida y reintentar | Pendiente |
| Escuchar una pregunta con lectura en voz alta | Pendiente |
| Escribir, pasar a segundo plano y recuperar | Pendiente |
| Cerrar Chrome, volver a abrir y verificar continuidad | Pendiente |
| Sin conexión, recargar y recuperar la conexión | Pendiente |

## P4: propuesta para concurrencia entre dispositivos

Agregar una versión de servidor por respuesta y efectuar una actualización condicional atómica; ante una discrepancia responder 409 y presentar ambas versiones para elegir o combinar. `BroadcastChannel` solo podría advertir sobre pestañas del mismo navegador y no sustituye la protección entre dispositivos. Requiere diseño y autorización específica; no está implementado aquí.

## Alcance de privacidad

Esta entrevista está destinada a documentar conceptos y metodología. **No ingresar nombres de pacientes, datos clínicos identificables, historias clínicas ni datos de terceros.** El enlace temporal puede circular, y la infraestructura está compartida. Al concluir la entrevista, exportar los textos y audios, revocar el acceso y decidir si migrar el material a almacenamiento independiente.

## Reversión / continuidad

Los cambios nuevos usan prefijo `beatriz_temporal_` y una Edge Function propia. No modificar ni eliminar otros esquemas o funciones de Miculka. Para continuar después de las 48 horas, generar una nueva clave aleatoria, guardar solo su hash en una fila de acceso asociada al **mismo** `workspace_id` y respetar restricciones de unicidad (la implementación actual requiere planificar rotación o actualización controlada del hash de esa fila).
