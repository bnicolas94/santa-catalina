# Auditoría de Voz del cliente — etapa 6.1

Base auditada: 7280aea. Revisión de controladores, servicios, permisos, contratos, consultas y pruebas. Las comprobaciones que cambian datos se limitan a PostgreSQL aislado con datos ficticios. El resultado no habilita producción.

## Inventario y matriz

Prefijo de API: /api/voz-cliente. ADMIN conserva los permisos efectivos según la sesión y debe estar activo.

| Ruta relativa | Métodos | Permiso | Operación |
|---|---|---|---|
| /publico/contexto, /publico/enviar | POST | Público condicionado | Contexto firmado y recepción |
| /formularios | GET, POST | Configuración | Consultar y publicar versiones |
| /configuracion | GET, PATCH | Configuración | Consultar y actualizar |
| /opiniones, /opiniones/[id] | GET | Ver o Casos | Listado y detalle con acceso diferenciado a contacto |
| /opiniones/[id]/revision | POST | Casos | Marcar revisión |
| /casos, /casos/[id] | GET/POST, PATCH respectivamente | Casos | Listado, creación y cambios |
| /casos/[id]/compensaciones | POST | Casos | Registro informativo |
| /resumen | GET | Estadísticas | Agregados |
| /metadatos | GET | Ver, Casos, Estadísticas, Oportunidades o Configuración | Catálogos |
| /exportar | GET | Según tipo: Ver, Estadísticas o Casos | CSV |
| /oportunidades, /oportunidades/[id] | GET/POST, GET/PATCH respectivamente | Oportunidades | Consulta y cambios |
| /oportunidades/[id]/{acciones,evaluaciones,evidencias,consolidar} | POST | Oportunidades | Acciones, efectividad, evidencia y consolidación |
| /oportunidades/[id]/diario | GET, POST | Oportunidades y Diario | Consultar y vincular |
| /oportunidades/{resumen,exportar,buscar-opiniones} | GET | Oportunidades | Totales, CSV y búsqueda |
| /recurrencias | GET, POST | Oportunidades | Historial y corrida manual |
| /invitaciones/pedidos | POST | Invitaciones | Lectura de fuentes |
| /invitaciones | POST, PATCH | Invitaciones | Emitir, revocar o confirmar envío |
| /invitaciones/{[id],gestion} | GET | Invitaciones | Historial, bandeja, estadísticas y CSV |
| /invitaciones/enlaces | GET, POST | Invitaciones | Listar y guardar enlaces |
| /invitaciones/enlaces/qr | GET | Invitaciones | Validar disponibilidad y generar material |

Páginas: /voz-cliente y /opinion con acceso libre, /i/[token] o /e/[codigo]. Implementación bajo lib/voz-cliente. El detector se inicia desde instrumentation.ts y comparte bloqueo con la ejecución manual. La lectura externa está acotada a consulta y verificación de pedidos; el QR se genera localmente. No se identificaron duplicados de ruta en el inventario.

## Hallazgos y correcciones

| Severidad | Ubicación y escenario | Impacto y comportamiento esperado | Corrección y regresión |
|---|---|---|---|
| Alto | lib/auth.ts y lib/voz-cliente/api.ts: una sesión existente de un empleado dado de baja retenía permisos | Acceso administrativo después de la baja; la API debe rechazarlo | Comprobar empleado activo en ambas puertas de autorización de Voz. Caso HTTP con ADMIN sintético inactivo |
| Medio | Controladores con request.json o request.text: lectura completa previa al límite | Consumo de memoria y aceptación de formatos impropios; cortar por bytes antes de interpretar | Lector acotado común y Content-Type JSON. Caso HTTP de formato; los POST sin cuerpo se revisan por separado |
| Bajo | Exportación de sucursales y agrupaciones en /invitaciones/gestion | Celdas no calculables vacías y totales repetidos que pueden sumarse erróneamente | N/D y exclusión de metadatos globales del CSV. Métodos y denominadores existentes conservados |
| Bajo | gestion-invitaciones.ts, rendimiento con filtro de sede | Un enlace sin participación podía desaparecer por filtrar la unión en WHERE | Filtrar sede de opinión en JOIN y conservar fila cero según sede predeterminada. Participación explícita separa un cero de una opinión sin sede |

## Revisión de integridad y riesgos residuales

Los valores de filtros SQL se parametrizan y los nombres dinámicos de columna salen de un mapa fijo. React interpola texto y los CSV neutralizan fórmulas. Los controladores validan campos seleccionados; la revisión no certifica cada combinación de entradas. JSON acotado reduce la superficie de peticiones simples en escrituras con cuerpo. La revisión de CSRF de operaciones sin cuerpo y de políticas del proxy queda pendiente.

Los tokens se guardan como hash y el original sólo se entrega al crear. La página pública usa política de referencia restrictiva; el token viaja en la ruta pública y puede quedar en historial del navegador, logs de acceso o herramientas de infraestructura. Revisar esa retención antes de habilitar tráfico. El detalle administrativo proyecta sólo campos de auditoría previstos. Los datos de contacto requieren consentimiento para el seguimiento de opiniones. WhatsApp manual conserva una autorización separada. Sheets se procesa en el servidor para búsqueda y selección, sin depender de él para consultar fotografías históricas.

Las claves foráneas protegen las relaciones declaradas y las claves únicas distinguen código, hash de invitación, idempotencia y respuesta vinculada. La auditoría polimórfica no tiene FK a cada entidad. Las fotografías se conservan con upsert sin actualización. El formulario revalida el enlace, sede y configuración; la emisión y recepción usan transacciones. Estas comprobaciones no sustituyen una comparación exhaustiva del catálogo desplegado ni una matriz completa de carreras.

## Continuidad

6.2: ampliar la matriz HTTP, comprobar carreras de revocación, formularios, desactivación de sede y cierre/reversa, simular indisponibilidad externa y medir volumen. 6.3: validar tabla y flujos autenticados. 6.4: revisar evidencias y condiciones de liberación. Mantener revisión independiente antes de cualquier decisión productiva.

## Evidencia ejecutada

- `npx prisma validate`: aprobado.
- `npx eslint app/api/voz-cliente lib/voz-cliente/leer-json*.ts lib/voz-cliente/api.ts lib/voz-cliente/gestion-invitaciones.ts scripts/verificar_voz_stage61_http.ts`: aprobado.
- `npx tsx --test 'lib/voz-cliente/*.test.ts'`: 59/59. Incluye límite sin Content-Length y conteo de bytes multibyte, búsquedas de pedidos con fallas simuladas, privacidad, inmutabilidad y decodificación QR.
- `npx tsx scripts/verificar_voz_stage61_http.ts`: aprobado contra Next local en 127.0.0.1:3161 y PostgreSQL aislado. Cubre 401/403/404, acceso de gestor y ADMIN, baja de empleado, historial sin token, rechazo de formato y JSON inválido, CSV N/D y encabezados sin totales repetidos. Los JWT de prueba se generaron con secreto local y empleados ficticios. No cubre toda la matriz de rutas.
- `npx tsx scripts/verificar_voz_stage{54,53,52,41}.ts`: los cuatro scripts pasaron por separado en 127.0.0.1:55433/voz_stage4_baseline. Evidencias: agregaciones y paginación, publicación y desactivación de enlace, idempotencia concurrente, emisión concurrente, reemisión, rechazo de token revocado, consumo único y consolidación concurrente. Los conflictos esperados se resolvieron sin duplicados en los escenarios probados.
- Primer build: EPERM de Prisma en Windows por motor en uso por Next de pruebas. El servidor fue detenido para repetir la compilación.

No se repitió la suite general en este corte. La falla histórica en capacidad-productiva.test.ts queda fuera del alcance. No se ensayaron operaciones en producción.

- npx tsc --noEmit: aprobado.
- npm run build -- --webpack: aprobado en el segundo intento, con Prisma generate y 236 páginas estáticas generadas.
