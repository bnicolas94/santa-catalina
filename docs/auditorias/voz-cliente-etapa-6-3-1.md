# Voz del cliente — etapa 6.3.1: corrección y cierre visual

Fecha: 2026-12-11  
Rama: `codex/voz-cliente-etapa-6-3`  
Base: `eff2dd8`

## Correcciones realizadas

- Se agregó `viewport` explícito (`width=device-width`, escala inicial 1) a la ruta pública. La captura anterior demostraba que el navegador móvil estaba componiendo la página con un viewport de escritorio; éste era el origen raíz del recorte horizontal, no un problema que deba ocultarse con `overflow-x: hidden`.
- Se mantuvieron los ajustes de ancho, salto de texto, botones y foco visible de la etapa 6.3.
- Los QR locales descargables reciben nombres `santa-catalina-qr-prueba-local.png/svg` y el material mantiene la advertencia `PRUEBA — NO DISTRIBUIR` fuera del área de lectura.
- El endpoint público de recepción ya no devuelve Prisma, SQLSTATE ni cantidad de reintentos. Responde el código funcional estable `CONFLICTO_SERIALIZACION`; los registros de servidor sólo conservan un aviso sanitizado.
- El preparador local no imprime contraseñas ni tokens. Guarda, sólo bajo pedido local, el enlace de prueba en `.local-voz/voz-stage63-invitacion.url`, excluido de Git. La ruta se puede cambiar con `VOZ_LOCAL_TOKEN_FILE`. PostgreSQL conserva únicamente el hash del token.
- La semilla local separa los enlaces de Gutiérrez y Villa Elisa, mantiene opiniones libres y vinculadas, carga respuestas representativas para los nueve aspectos, crea casos y oportunidades sintéticos en estados distintos y no recrea una invitación para pedidos ya respondidos.

## Verificación visual

La captura `docs/auditorias/evidencias/voz-cliente-6-3/formulario-mobile-390x844.png` de la etapa anterior reproduce el defecto UX-004 y se conserva como evidencia histórica. Se incorporó la corrección de raíz (viewport explícito), pero no se declara el defecto cerrado todavía: en esta ejecución Edge headless dejó de producir archivos de captura aun contra `example.com`, por lo que no se pudo obtener una captura posterior confiable ni medir `document.documentElement.scrollWidth` mediante navegador automatizado.

Quedan pendientes de confirmación real en navegador para 360×800, 390×844, 412×915, 768×1024, 1366×768 y 1920×1080, incluidos los cuatro pasos y el panel administrativo. No se debe considerar UX-004/005 aceptado hasta contar con esas capturas y mediciones.

## Entorno y limitaciones

- La base Docker `voz_stage63_local` no estaba iniciada al intentar repetir la semilla; Docker Desktop devolvió `permission denied` sobre `dockerDesktopLinuxEngine`. No se modificó ninguna base productiva ni se inició una migración.
- No se ejecutaron pruebas masivas ni auditorías de rendimiento.
- El QR local sigue limitado a desarrollo y loopback/RFC1918. Producción continúa exigiendo `VOZ_URL_PUBLICA` HTTPS canónica; una configuración HTTP privada no habilita URLs en producción.

## Validaciones de código

| Verificación | Resultado |
|---|---|
| TypeScript (`npx tsc --noEmit`) | Aprobado |
| ESLint dirigido | Aprobado; CSS fue omitido por configuración ESLint, sin errores TypeScript/TSX |
| Pruebas Voz del cliente | 62/62 aprobadas; incluye sanitización de conflictos y URL local producción vs red privada |
| Prisma validate/generate | Sin cambio de schema; no se ejecutaron migraciones |
| Build Webpack | Aprobado: compilación y 236 páginas estáticas |
| Integración PostgreSQL | Pendiente: Docker aislado no disponible |

## Pendientes obligatorios antes del cierre

1. Iniciar Docker Desktop/PostgreSQL aislado y repetir la semilla antes y después de consumir la invitación.
2. Ejecutar navegador real con mediciones de ancho y capturas de los cuatro pasos en las seis resoluciones.
3. Revisar visualmente los paneles administrativos indicados y guardar evidencias de estados de carga, error, vacío, filtros y paginación.
4. Repetir build Webpack y suite del módulo, actualizar esta tabla con resultados reales.

No se desplegó, no se fusionó con `main`, no se aplicaron migraciones productivas y no se avanzó a la etapa 6.4.
