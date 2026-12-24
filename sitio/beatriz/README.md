# BEATRIZ LAB — Entrevista por voz v0.1

Primera herramienta para Beatriz, licenciada en Psicología y autora de sus investigaciones en Terapia Regenerativa.

## Interfaz
- Una pregunta por pantalla y controles grandes.
- 20 preguntas abiertas, en 6 capítulos. Se puede pasar, volver y continuar.
- Botón Hablar con Web Speech API cuando está disponible; alternativa: micrófono del teclado Android.
- Botón para escuchar la pregunta en voz alta.
- Transcripción editable y autoguardado en Supabase cada 1,3 segundos.
- Adjuntos privados de fotos, cuadros, planillas y documentos, 10 MB por archivo.
- El modo demo **no guarda respuestas** y no debe utilizarse con datos personales.

## Ruta
`sitio/beatriz/index.html` -> `https://www.nawemedia.com/beatriz/`
Integrar en el Vercel existente sin cambiar la home ni Modelo 369.

## Para habilitar guardado real
1. Decisión temporal: reutilizar proyecto **miculka-logistica** del Supabase de NAWEMEDIA (no crear proyecto nuevo). **No aplicar la migración aún sin comprobar aislamiento de usuarios y rutas críticas existentes.**
2. Antes de cualquier cambio: respaldo/rollback verificado de Miculka, inventario de Auth, políticas RLS y pruebas que demuestren que un usuario nuevo no obtiene acceso a datos logísticos.
3. Aplicar `schema.sql` en el mismo proyecto: crea SOLO tablas `beatriz_*`, un helper `beatriz_private` y bucket privado `beatriz-private`. No altera tablas preexistentes.
4. Invitar a Beatriz desde Supabase Auth **sin modificar configuraciones globales de Auth** que afecten a Miculka. Si el método OTP no está permitido actualmente, adaptar el login sin cambiar Auth global ni forzar el registro libre.
5. Dar alta manual de su UUID en `public.beatriz_autorizados`. Sin esto no se pueden leer/escribir respuestas o adjuntos. Nunca incluir UUID real ni secretos en el repositorio.
6. Configurar `config.js` con la URL y clave **publicable** de miculka-logistica (nunca `service_role` ni claves secretas).
7. Agregar la Redirect URL exacta para `https://www.nawemedia.com/beatriz/` **sin reemplazar las existentes**, cuando el acceso esté aprobado.
8. Probar con una cuenta autorizada y otra no autorizada: RLS lectura/escritura, archivos privados y negación de acceso a datos de Miculka.
9. Validar en la tablet el dictado; Web Speech API es opcional y puede fallar en ciertos navegadores. Para transcripción robusta, diseñar backend privado y consentimiento explícito.
10. Publicar solo después de verificar persistencia y seguridad; más adelante migrar a base independiente mediante exportación/importación de tablas `beatriz_*` y archivos del bucket.

## Datos y privacidad
No ingresar identidades de pacientes, historias clínicas, datos médicos ni información de terceros. Esta entrevista inicial sirve exclusivamente para relevar la metodología profesional de Beatriz. Datos sensibles requieren otro sistema con garantías adicionales.

## Estado
Esta rama sigue en revisión y no debe fusionarse con `main` mientras falten pruebas de privacidad, compatibilidad de Auth, conexión, y dictado. La reutilización de la base de Miculka será temporal. No se almacenan historias clínicas.
