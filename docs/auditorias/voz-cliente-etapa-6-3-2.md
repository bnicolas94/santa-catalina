# Voz del cliente — etapa 6.3.2: validación real y cierre visual

Fecha: 2026-12-11  
Rama: `codex/voz-cliente-etapa-6-3`  
Base: `d8ae17a`

## Estado de cada incidencia

| Incidencia | Estado | Evidencia |
|---|---|---|
| UX-011 — fecha de respuesta anterior a creación | Aprobada en código y base | La fixture vinculada usa `max(now, createdAt + 1 s)`; consulta PostgreSQL confirmó `respondida_at >= created_at`. |
| UX-012 — reemisión después de consumir/vencer/revocar | Aprobada en código y fixtures | El preparador consulta opinión e historial completo antes de emitir. Consumo real con el servicio: `yaEnviada=false`; reejecución conservó 3 invitaciones y 6 opiniones. Fixtures expirada/revocada quedaron bloqueadas con una sola invitación cada una. |
| UX-013 — configuración y cambios manuales | Aprobada en prueba local | Configuración personalizada (`vigenciaEnlaceDias=3`), enlace desactivado, caso `REVISADA` y oportunidad `EN_ANALISIS` conservaron sus valores tras reejecutar. |
| UX-006 — QR local | Aprobada en pruebas de código | PNG local 1200×1312 y SVG incluyen `PRUEBA — NO DISTRIBUIR` fuera del QR; PNG decodifica la URL exacta. Restricciones productivas intactas. |
| UX-004/005 — validación visual real | Bloqueada | Edge headless no genera capturas; Chrome/Playwright no están disponibles para el agente; CUA/IAB no puede alcanzar localhost (`ERR_CONNECTION_TIMED_OUT`). Se conserva la captura histórica del defecto y no se declara cierre visual. |

## Entorno

- Docker Desktop operativo.
- Contenedor existente `codex-voz-stage621-pg`, sin reinicio ni recreación.
- PostgreSQL acepta conexiones en `127.0.0.1:55433`.
- Base `voz_stage63_local`, 125 tablas públicas.
- `DATABASE_URL` local, sin host productivo.
- No se aplicaron migraciones.

## Preparador local

El preparador ahora diferencia inicialización de actualización:

- sólo habilita formularios en la primera creación del fixture;
- no reactiva enlaces desactivados;
- no restablece estados de casos u oportunidades;
- conserva invitaciones respondidas, vencidas o revocadas y no crea duplicados;
- completa respuestas faltantes sólo para hashes de opiniones sintéticas;
- conserva y valida la huella histórica sintética;
- no imprime contraseñas ni tokens.

La opinión vinculada de demostración se crea como fixture sintético y se marca respondida con una fecha posterior a la creación. El flujo público real se probó consumiendo una invitación local mediante `enviarOpinionPublica`.

## Integridad PostgreSQL

`scripts/verificar_voz_stage625_integridad.ts` devolvió nueve indicadores en cero:

```json
{"opiniones_duplicadas":0,"invitaciones_activas_duplicadas":0,"pedidos_huerfanos":0,"casos_huerfanos":0,"vinculos_inconsistentes":0,"estados_inconsistentes":0,"ciclos_consolidacion":0,"consumo_inconsistente":0,"eventos_oportunidad_huerfanos":0}
```

La misma comprobación pasó después del consumo real y de las pruebas de expiración/revocación.

## QR

La descarga local diferencia nombres `santa-catalina-qr-prueba-local.png/svg`. El material generado incorpora la advertencia fuera del área de lectura. En producción, `urlPublicaVoz` sigue rechazando HTTP privado aunque `VOZ_LOCAL_QR` esté configurado.

## Validaciones finales

| Verificación | Resultado |
|---|---|
| TypeScript | Aprobado |
| ESLint dirigido | Aprobado |
| Pruebas Voz del cliente | 63/63 aprobadas (incluye PNG/SVG local y sanitización pública) |
| Prisma validate/generate | Sin cambios de schema ni migraciones |
| Build Webpack | Aprobado: compilación y 236 páginas estáticas |
| Integridad PostgreSQL | 9/9 indicadores en cero |
| Navegador real y seis resoluciones | Bloqueado por acceso local del navegador/agente |

## Pendientes y límites

1. Ejecutar la validación visual desde un navegador del mismo host que pueda acceder a `http://127.0.0.1:3011` o al IPv4 local: cuatro pasos, seis resoluciones, `scrollWidth`, controles y capturas.
2. Revisar panel administrativo con sesión ficticia y guardar capturas reales.
3. Repetir build Webpack y actualizar esta tabla con el resultado posterior al cambio de QR.

No se desplegó, no se fusionó con `main`, no se modificó producción, PDV, CRM ni Google Sheets, y no se avanzó a etapa 6.4.
