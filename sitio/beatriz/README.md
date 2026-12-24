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
1. Crear proyecto Supabase **independiente** de Miculka Logística (la creación puede tener costo).
2. Aplicar `schema.sql` solamente en esa nueva base.
3. Desactivar el registro público de usuarios, habilitar ingreso OTP por email e invitar a Beatriz.
4. Permitir en Auth Site URL y Redirect URL: `https://www.nawemedia.com/beatriz/`.
5. Configurar `config.js` con URL pública y clave publicable del nuevo proyecto (nunca `service_role` ni secretas).
6. Probar Auth, lectura/escritura, acceso denegado entre cuentas distintas y adjuntos privados.
7. Validar en la tablet real el dictado de voz; si Web Speech no funciona, implementar transcripción de audio por backend privado, con consentimiento y presupuesto explícitos.
8. Solo entonces publicar la ruta para uso habitual.

## Datos y privacidad
No ingresar identidades de pacientes, historias clínicas, datos médicos ni información de terceros. Esta entrevista inicial sirve exclusivamente para relevar la metodología profesional de Beatriz. Datos sensibles requieren otro sistema con garantías adicionales.

## Estado
Esta rama es para revisión y no debe fusionarse con `main` mientras falte Supabase independiente y las pruebas de privacidad y dictado.
