# Etapa 6.4.2.5 — Cierre de incidencias finales

Fecha: 2026-12-11. Rama `codex/voz-cliente-etapa-6-4`, base
`30cb84e6403a46a03ea3eedd1176ca7e0765fcdf`.

## Alcance y entorno

Se reutilizaron exclusivamente la base sintética `voz_stage6423_linux`, Docker y
los recursos conservados de Linux (Node 22.23.5). No se utilizaron producción,
la restauración productiva ni la base del gerente. Los verificadores rechazan
cualquier host/puerto/base ajenos a `host.docker.internal:55433/voz_stage6423_linux`.
Se conservan los fixtures sintéticos para reproducción.

No se repitieron respaldos, restauraciones, ensayos de reversión ni pruebas de
carga. Los trabajadores y comunicaciones se mantuvieron apagados mediante los
flags locales documentados en la etapa anterior, incluido WhatsApp manual.

## PROD-007: causa y corrección

Reproducción HTTP previa: una consolidación 200, la opuesta 500. El bloqueo
anterior adquiría primero la fila principal y después la secundaria: A → B y
B → A generaban un ciclo de espera (40P01, ya observado en 6.4.2.4).

`consolidarOportunidades` ahora adquiere ambas filas con `ORDER BY id FOR UPDATE`
antes de leer y modificar sus relaciones. Conserva SERIALIZABLE, validación de
versiones, auditoría, restricciones y registros secundarios. No hace reintentos.

La prueba intermedia mostró que la transacción perdedora podía producir
serialización `40001` desde el SELECT: Prisma la representa como P2010, no
P2034. El catch local de esa adquisición traduce únicamente P2010 con código
40001/40P01 a `VozClienteError` 409 con un mensaje de recarga. Otros errores
siguen su tratamiento habitual. No se exponen nombres de Prisma ni SQLSTATE.

El verificador `scripts/verificar_voz_stage6425_http.ts`, fase `carreras`, dispara
ambas solicitudes HTTP mediante Promise.all. Espera exactamente 200/409 y
comprueba una sola principal, secundaria sin ciclos, exactamente dos eventos,
evidencia en principal y acción original conservada en su oportunidad.

## Recorrido HTTP y simulación conectada

`scripts/voz_stage6425_fetch.mjs` es un preload exclusivo del runner. Se activa
manualmente con NODE_OPTIONS en el contenedor de pruebas, no se importa desde
la aplicación ni se configura en el arranque normal. Rechaza bases ajenas al
fixture e intercepta exclusivamente el spreadsheet ficticio SINTETICO6425. Toda
otra salida de red se bloquea salvo loopback. No se agregó un bypass al ERP.

El preload se hereda por el proceso Next lanzado por start-erp. Así los
controladores reales de búsqueda y emisión usan sus servicios y lector CSV
originales, con respuestas fetch simuladas. Un registro de gid y modo en
`/work/6425-fetch.jsonl` permite comprobar que la simulación fue efectivamente
consultada por el servidor; nunca guarda tokens o información personal.

El recorrido verifica búsqueda y selección firmada, revalidación en fresco,
emisión HTTP, snapshot, huella, productos, modalidad/canal, vencimiento y
auditoría; contexto público HTTP, recepción HTTP, consumo único e idempotencia.
También prueba permiso insuficiente y revocación conservando el JWT que antes
tenía permiso. La autorización vigente sigue consultándose en la base.

Durante fallos parcial y total se exige 503 en emisión y cero invitaciones
nuevas, y se reciben por HTTP opiniones libres y mediante enlace general.
La búsqueda puede conservar su caché de dos minutos; no se afirma que una
búsqueda en caché refleje inmediatamente el fallo. La emisión siempre revalida.

Hubo ajustes del fixture durante la preparación: un JWT sin el permiso
histórico quedaba correctamente rechazado por middleware incluso después de
conceder el permiso en la base. Se emitió el JWT correcto para luego comprobar
su revocación. Una repetición encontró selección anterior en caché: el ensayo
final usa proceso nuevo y un pedido sintético distinto. No se alteraron los
controles productivos ni se borró la caché de producción.

## Clasificación de la reversa

Se revisaron las especificaciones originales de etapas 4 y 4.1 aportadas por el
gerente y `docs/modules/voz-cliente.md`. La etapa 4.1, sección 2, exige
consolidación manual conservando historial, evidencias y acciones. Su sección 4
habla de exclusiones manuales y exige: «Permitir revertirlas manualmente con
auditoría». El antecedente son las exclusiones, no una consolidación completa.

No se identificó un requisito original de desconsolidación. La consolidación
completa se clasifica como **irreversible en esta versión**. Las exclusiones
siguen siendo reversibles con auditoría. Se agregó una confirmación nativa antes
de enviar la solicitud desde OportunidadesPanel: indica que no se podrán separar
las oportunidades, que se conservarán historial/evidencias/acciones/evaluaciones
y que la gestión continuará en la principal. Cancelar impide el fetch. La
justificación y los eventos de ambas oportunidades se conservan.

No se implementó desconsolidación ni se revirtieron relaciones mediante SQL.
La confirmación se verificó por inspección del flujo; no se repitió una auditoría
visual de navegador.

## Exportaciones

La corrección anterior eliminaba el tipo de opinión al interpretar `tipo` como
selector de informe. Además, la pantalla enviaba ese parámetro dos veces al
seleccionar LIBRE/VINCULADA.

Las nuevas URLs usan `informe=resenas|casos_abiertos|casos_resueltos|...` y
conservan `tipo=LIBRE|VINCULADA`. Continúan funcionando las URLs históricas
`tipo=resenas` y las antiguas con tipo duplicado: el último selecciona el informe
y el valor LIBRE/VINCULADA previo permanece como filtro. No se modificaron
permisos, columnas privadas ni límites de 10.000 registros.

La fase `exportaciones` prepara seis opiniones sintéticas (ambos tipos y casos
ausentes/abiertos/resueltos). Compara conjuntos de IDs de pantalla y CSV,
totales estadísticos, suma de cantidades del CSV estadístico y compatibilidad
de URLs nuevas/antiguas. Incluye diez variantes positivas y negativas de fecha,
sucursal, modalidad, canal y tipo.

## Ejecución reproducible

Fuentes y dependencias separados permanecen en `/work/candidate`. El servidor
se inicia con DATABASE_URL sintética, secreto ficticio y los trabajadores false:

```sh
NODE_OPTIONS='--import /work/voz_stage6425_fetch.mjs' node scripts/start-erp.cjs -H 127.0.0.1 -p 3183
# En otro docker exec con la misma conexión y secreto:
VOZ_6425_FASE=carreras npx tsx scripts/verificar_voz_stage6425_http.ts
npx tsx scripts/verificar_voz_stage6425_http.ts
VOZ_6425_FASE=exportaciones npx tsx scripts/verificar_voz_stage6425_http.ts
npx tsx scripts/verificar_voz_stage625_integridad.ts
```

`NODE_OPTIONS` se aplica sólo al servidor de prueba. El driver HTTP no utiliza
el preload: realiza solicitudes reales a loopback. No registra enlaces ni
tokens completos. La fase de reproducción antigua admite VOZ_6425_ANTES=true,
pero no se usa para aprobar la corrección.

## Resultados finales

| Verificación | Observado | Resultado |
|---|---|---|
| Diez carreras HTTP finales | 10 pares 200/409, ninguno 500; una principal y dos eventos por par | Aprobado |
| Evidencias y acciones | Vínculo en principal y acción original conservados en los diez pares | Aprobado |
| Recorrido HTTP integral | Búsqueda, selección, emisión 201, contexto/recepción 200, reintento idempotente 200 y segundo consumo 409 | Aprobado |
| Snapshot y atribución | Pedido, formulario, productos, huella, canal Online y modalidad DELIVERY persistidos | Aprobado |
| Permisos | Emisión sin permiso 403; permiso concedido permite búsqueda; revocación en JWT vigente vuelve a 403 | Aprobado |
| Fuentes parcial/total | Emisión 503, cero invitaciones nuevas; libre y enlace HTTP 200 en ambos modos | Aprobado |
| Simulación conectada al servidor | 12 lecturas interceptadas con modo/gid registrados | Aprobado |
| Filtros CSV | Diez variantes: 6/6/6/3/3/3/0/0/0/0 reseñas; IDs y estadísticas coincidentes | Aprobado |
| Integridad | Nueve indicadores en cero después de las pruebas finales | Aprobado |
| Suite Voz final Linux | 63/63, exit 0, 4,85 s | Aprobado |
| TypeScript y ESLint dirigido | exit 0 en Windows y Linux final | Aprobado |
| Build normal Linux final | exit 0, 167,91 s; Turbopack y páginas completas | Aprobado |
| Suite ERP final Linux | 688/689, exit 1, 23,18 s | Observación preexistente |

La única falla general es la histórica de Nota libre en capacidad productiva;
se mantuvo identificada y no se modificó ese módulo ni se deshabilitaron pruebas.
El script registró explícitamente `general=1`; no es una suite global verde.

La preparación CSV fue corregida tras dos rechazos del propio fixture: una
opinión VINCULADA sin invitación (CHECK de origen) y una sede de nombre repetido
(unicidad). El fixture final crea invitación y opinión atómicamente con fechas
coherentes y usa nombres únicos. No se relajó ninguna restricción. Las filas
preparatorias válidas se conservaron; las pruebas finales aíslan su conjunto con
un marcador único y los diagnósticos posteriores dan cero.

Evidencia estructurada versionada, sin tokens ni datos personales:

- [Diez carreras](evidencias/voz-cliente-6-4-2-5/carreras.jsonl).
- [Recorrido e indisponibilidad](evidencias/voz-cliente-6-4-2-5/recorrido.jsonl).
- [Filtros y exportaciones](evidencias/voz-cliente-6-4-2-5/exportaciones.jsonl).
- [Integridad](evidencias/voz-cliente-6-4-2-5/integridad.json).

Los logs completos de compilación y validación permanecen en el volumen local
`voz6423-work`, archivos `/work/6425-*-final.log`; no se publicaron datos de la
base restaurada ni credenciales. Se detiene el contenedor de pruebas al finalizar
y se conservan dependencias/caché; PostgreSQL permanece operativo.

## Dictamen y límites

**GO técnico para el cierre de las incidencias específicas 6.4.2.5**, con la
observación histórica de la suite general. Los tres bloqueantes de 6.4.2.4 se
resuelven por corrección del conflicto, recorrido HTTP integral y clasificación
documentada de la reversa. La decisión de despliegue exige la auditoría
independiente y autorización expresa del gerente; este informe no las sustituye.

Los proveedores externos se simularon en el proceso de pruebas; no se certificó
su disponibilidad real. La nueva confirmación se inspeccionó en código, sin una
nueva sesión visual. Permanecen vigentes las limitaciones de infraestructura
Railway de 6.4.2.3 y el procedimiento administrativo de apagado previo de
formularios de 6.4.2.4. No hubo cambios productivos, migraciones productivas,
Railway, fusión a main ni avance a 6.4.3.
