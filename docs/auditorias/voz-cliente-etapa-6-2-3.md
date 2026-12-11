# Voz del cliente — etapa 6.2.3

Base c5c90b4. La bandeja conserva refresco cada minuto. Resumen, sucursales y estadísticas usan cinco minutos. El foco respeta el intervalo y ocultar la pestaña cancela solicitudes. Cada resultado ofrece Actualizar o Reintentar, con fecha por sección. Reaplicar un filtro idéntico permite volver a consultar; una mutación local actualiza las secciones de invitaciones afectadas. Se conservan cálculos y colas.

## Entorno y método

Next 16.1.6, build Webpack y next start en 127.0.0.1:3163, Node 24.14.0, Windows 10.0.26300, i7-1355U con 12 hilos, 16.79 GB RAM y 0.73 GB libres en la lectura durante preparación. PostgreSQL aislado 17.10, 188 MB antes de la carga, /dev/shm de 512 MiB, shared_buffers 128 MB, work_mem 4 MB, max_connections 100; Prisma conserva el pool por defecto (21 conexiones y 10 s observados en 6.2.1). Se reutilizó el fixture existente y se agregaron 100 invitaciones ficticias específicas. Los trabajadores externos se apagaron; se ejecutó el detector manual vía HTTP mientras corría la mezcla. Se usaron IP sintéticas distintas para representar usuarios respetando el algoritmo de rate limiting. Sin build ni suite simultáneos.

Seis sesiones administrativas rotaron nueve rutas con pausas y diez clientes alternaron envíos libres y vinculados. La configuración pública se habilitó sólo en la base aislada y se restauró en finally. Se midió el cuerpo completo de cada respuesta, se calcularon percentiles de éxitos y se registraron estados y rendimiento en el JSONL. El panel principal se representa por su GET resumen, sin medir render de navegador.

## Resultados

| Operación mixta | Éxitos | p95 ms |
|---|---:|---:|
| Apertura | 200/200 | 254 |
| Libre | 100/100 | 283 |
| Vinculada | 97/100 | 373 |
| Bandeja / página | 99/99 cada una | 307 / 264 |
| Opiniones | 99/99 | 126 |
| Panel principal | 100/100 | 268 |
| Casos | 101/101 | 3508 |
| Oportunidades | 102/102 | 152 |
| Resumen de invitaciones | 101/101 | 260 |
| Sucursales | 100/100 | 227 |
| Exportación | 99/99 | 237 |
| Detector | 1/1 | 5063 |

Tres respuestas vinculadas devolvieron 409. La prueba no conservó los cuerpos de error, por lo que la causa concreta sigue por confirmar. Se contabilizaron 97 vinculadas persistidas. Casos supera la referencia de 800 ms. Las operaciones de 99 o 97 éxitos quedaron por debajo de la meta de muestras.

Estrés: 25 resúmenes sobre el fixture de 200.000 invitaciones y 50.000 opiniones; 22 respondieron 200 (p95 8293 ms) y 3 devolvieron 503. En paralelo pasaron 10/10 aperturas y 10/10 respuestas libres. Después, resumen, apertura y recepción volvieron a responder 200. Se registraron 111 libres y 97 vinculadas en total.

## Recomendación y límites

Aceptación operativa pendiente por los 409 vinculados y la latencia de casos. La prueba de estrés demuestra continuidad del flujo libre y recuperación en una corrida, con rechazos estadísticos controlados. No se puede extrapolar a otras configuraciones o tráfico. Quedan pendientes la matriz HTTP exhaustiva por permiso y método, el fallo simulado de consulta de permisos, las carreras específicas y la simulación de indisponibilidad externa. Apagar trabajadores externos no equivale a simular cada caída. Las validaciones pendientes siguen siendo bloqueantes para producción.

TypeScript, lint y build Webpack aprobados. La suite general dio 684/685, con la falla preexistente Nota libre de capacidad productiva. Los seis diagnósticos de integridad devolvieron cero. La matriz HTTP existente pasó contra el build local con cookie segura. El log aislado registró conflictos de escritura durante la carga; la prueba no correlacionó cada 409 con una transacción específica.
