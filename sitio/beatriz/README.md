# BEATRIZ LAB — Entrevista por voz v0.1

Primera herramienta para Beatriz, licenciada en Psicología y autora de sus investigaciones en Terapia Regenerativa.

## Interfaz
- Una pregunta por pantalla y controles grandes.
- 20 preguntas abiertas, en 6 capítulos. Se puede pasar, volver y continuar.
- Botón Hablar con reconocimiento de voz cuando está disponible. Si falla o no está soportado, pasa a «Grabar voz» (MediaRecorder) con escucha previa; para dictado de texto también se puede usar el micrófono del teclado Android.
- Lectura de preguntas con SpeechSynthesis: informa inicio, finalización y errores; Chrome externo es la opción preferida cuando el navegador integrado no permite voz.
- En modo demostración las grabaciones permanecen solamente en la pestaña actual; no se suben ni se transcriben.
- Botón para escuchar la pregunta en voz alta.
- Transcripción editable y autoguardado en Supabase cada 1,3 segundos.
- Adjuntos privados de fotos, cuadros, planillas y documentos, 10 MB por archivo.
- El modo demo **no guarda respuestas** y no debe utilizarse con datos personales.

## Ruta
`sitio/beatriz/index.html` -> `https://www.nawemedia.com/beatriz/`
Integrar en el Vercel existente sin cambiar la home ni Modelo 369.

## Implementación verificada — 24/12/2026
- Reutilizado el proyecto Supabase activo `miculka-logistica`, por limitación de cantidad de proyectos.
- Migración `beatriz_lab_entrevista_v01_aislado` aplicada correctamente.
- Tablas `beatriz_autorizados`, `beatriz_entrevista_respuestas` y `beatriz_entrevista_versiones` con RLS.
- Bucket `beatriz-private` privado con límite 10 MB por archivo y MIME permitidos.
- Correo de Beatriz autorizado mediante SQL administrativo. El correo **no** está guardado en el repositorio.
- Configurado `config.js` con URL de Supabase y clave publicable, nunca secreta.
- Pruebas SQL con JWT simulado: correo autorizado ve permiso, correo no autorizado no ve permiso; ninguno ve recorridos/paradas/facturas de Miculka.
- Código web en rama y vista previa Vercel probada por HTTP (200). SDK fijado a 2.121.0.

## Antes de habilitar a Beatriz
1. En el panel Supabase **Authentication → URL Configuration**, agregar `https://www.nawemedia.com/beatriz/` a **Redirect URLs**, sin cambiar la URL principal ni las demás permitidas.
2. Verificar que Auth admita alta por email+enlace. La app usa `signInWithOtp` con `shouldCreateUser:true`, pero solo el correo autorizado en `beatriz_autorizados` puede acceder a la base.
3. Hacer una prueba real de correo, sesión, guardado y recuperación de respuesta, adjuntos, y prueba negativa de otra cuenta.
4. Validar micrófono en la tablet de Beatriz. Web Speech es soporte variable; si falla, dictar con micrófono del teclado. **El audio no se conserva**, solo la transcripción editada.
5. No incorporar nombres ni datos identificables de pacientes. Para historias clínicas se requiere una arquitectura de privacidad distinta.

### Reversibilidad
Las estructuras nuevas están identificadas con `beatriz_` y `beatriz-private`. No se modificó ninguna tabla preexistente de Miculka. No eliminar estos objetos si ya contienen respuestas; exportarlos primero.

## Datos y privacidad
No ingresar identidades de pacientes, historias clínicas, datos médicos ni información de terceros. Esta entrevista inicial sirve exclusivamente para relevar la metodología profesional de Beatriz. Datos sensibles requieren otro sistema con garantías adicionales.

## Estado
La reutilización de la base de Miculka es temporal; no se almacenan historias clínicas. El despliegue web puede publicarse con acceso restringido, pero el uso real depende de habilitar Auth Redirect y validar sesión/guardado desde la tablet.

## Corrección voz v0.2 (24/12/2026)
- Botones de voz ahora informan errores directamente al lado de los controles.
- `SpeechRecognition` puede fallar en navegadores embebidos, incluso si existe la API; la grabación `MediaRecorder` es alternativa explícita y no implica transcripción automática.
- Si el dispositivo no autoriza micrófono o síntesis, se explica cómo abrir la aplicación en Chrome externo y se proporciona un botón para copiar el enlace.
- Se añadió `audio/webm`, `audio/mp4` y `audio/ogg` al bucket privado `beatriz-private`, conservando el límite de 10 MB. Migración `beatriz_private_permitir_notas_de_voz_v02` aplicada y verificada.
- Queda pendiente **prueba real de micrófono, TTS, subida y recuperación desde la tablet de Beatriz**; el navegador puede denegar esos permisos.
