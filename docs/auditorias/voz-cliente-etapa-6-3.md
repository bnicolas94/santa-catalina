# Voz del cliente — etapa 6.3: experiencia de usuario y validación visual

Fecha: 2026-12-11  
Rama: `codex/voz-cliente-etapa-6-3`  
Base de partida: `88fafff`

## Alcance

Se validó exclusivamente la experiencia del formulario público y del panel de enlaces en un entorno local. No se desplegó, no se fusionó con `main`, no se aplicaron migraciones productivas y no se accedió a PDV, CRM, Sheets ni servicios de comunicación.

## Entorno reproducible

- PostgreSQL 17 aislado en Docker, sólo en `127.0.0.1:55433`, base `voz_stage63_local`.
- Esquema sincronizado con `prisma db push --skip-generate`; no se modificaron migraciones.
- Next.js en desarrollo en `http://127.0.0.1:3000`.
- Datos sintéticos: administrador `adminvoz63@local.test`, visor `visorvoz63@local.test`, dos sucursales, un pedido externo, una invitación, un enlace general, cuatro opiniones, un caso y una oportunidad.
- Integraciones externas desactivadas (`SHEETS_*`, Mercado Pago, Excel, recurrencias automáticas y WhatsApp manual).
- `VOZ_LOCAL_QR=true` sólo para habilitar QR de prueba local. El valor no se admite en producción.

## Evidencia funcional

- Contexto libre: HTTP 200; 15 preguntas y 19 categorías originales; modalidad antes de sucursal.
- Contexto individual: HTTP 200; pedido externo fotografiado, modalidad Delivery y sucursal Gutiérrez.
- QR URL: HTTP 200, `pruebaLocal: true`; PNG y SVG HTTP 200.
- Decodificación real del PNG: `http://127.0.0.1:3000/opinion/e/LOCAL-63-GUTIERREZ`.
- Panel administrativo: HTTP 200 con sesión de administrador.
- La emisión es idempotente; la semilla no duplica invitación, caso, oportunidad ni enlace.

## Evidencia visual

Las capturas se obtuvieron con Microsoft Edge headless contra el servidor Next.js local, no con un mockup:

- `docs/auditorias/evidencias/voz-cliente-6-3/formulario-mobile-390x844.png`
- `docs/auditorias/evidencias/voz-cliente-6-3/formulario-desktop-1366x768.png`

La captura móvil confirmó que la modalidad se ve antes de la sucursal. Se corrigieron el desborde de títulos y botones en anchos reducidos, el foco visible de controles y la familia tipográfica de identidad con fallback seguro. La captura desktop confirmó la composición del formulario, barra de progreso, calificación, modalidad y navegación.

No se simuló una respuesta ni se generaron reseñas ficticias adicionales en una base productiva.

## Cambios técnicos

- `urlPublicaVoz` acepta HTTP local sólo fuera de producción, con `VOZ_LOCAL_QR=true` y host loopback/RFC1918; nunca usa el encabezado Host.
- Las respuestas de enlaces y QR indican `pruebaLocal`; el material imprimible muestra `PRUEBA — NO DISTRIBUIR`.
- La UI pública usa Bell MT/Georgia como fallback, foco visible y ajuste de textos largos para móvil.
- Se agregó prueba unitaria para las restricciones del modo QR local.

## Validaciones

Se ejecutaron después de los cambios finales:

| Verificación | Resultado |
|---|---|
| `npx prisma validate` | Aprobado (schema válido) |
| `npx prisma generate` | Aprobado (Prisma Client 6.19.2) |
| TypeScript ERP (`npx tsc --noEmit`) | Aprobado |
| Lint dirigido | Aprobado, sin errores ni advertencias |
| Pruebas Voz del cliente | Aprobado: 61/61 |
| Build Webpack (`npx next build --webpack`) | Aprobado: 236 páginas estáticas |
| Build predeterminado (`npm run build`) | No concluyente por error de junction de Turbopack en Windows; el build Webpack equivalente sí completó |
| Integridad/duplicados/concurrencia | Semilla idempotente, contexto/QR real y pruebas unitarias aprobadas |

## Limitaciones y riesgos

- No se ejecutó una prueba masiva ni auditoría de carga, tal como solicita la etapa.
- La captura headless no sustituye una revisión táctil en un dispositivo físico; el flujo queda preparado para esa revisión manual.
- La base y credenciales son ficticias y locales. El token de invitación sólo se mostró en la salida de preparación local y no se reutiliza en producción.

## Recomendación

La etapa 6.3 queda lista para revisión visual manual sobre el entorno local. Debe mantenerse el bloqueo de despliegue y no iniciar la etapa 6.4 hasta recibir aprobación explícita.
