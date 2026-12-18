# MotoMas CRM 2.0 · Avance del 18 de diciembre de 2026

Se retomó 02f68ccd en la rama local crm2-cloud. La última implementación es 040bdf3 y la prueba de navegación es cc250b3. El alta comercial usa un formulario y crea el expediente inicial y la primera tarea en la misma transacción. Los documentos se abren desde la ficha. Las entradas del portal y de Meta siguen conservando su procedencia.

**GO para desarrollo interno y laboratorio con datos ficticios. NO-GO para migración real, WhatsApp real y producción.** No se modificaron datos productivos, números, credenciales reales ni servicios externos de negocio.

## Cambios y evidencia por fase

| Fase | Estado del alcance ensayado | Resultado y límite |
|---|---|---|
| 0 | VERIFIED | Checkpoint recuperado del bundle. La base sintética 45c4812 conserva seguimiento parcial. |
| 1–5 | VERIFIED parcial | 9d7d78e y workspace.ts. Alta simultánea, expediente inicial único, cédula, financiera, búsqueda y edición con versión. Falta verificar identidades con datos representativos autorizados. |
| 6 y 16 | VERIFIED parcial | 040bdf3 y cc250b3. Ficha, guardado, recarga, expediente y bandeja móvil. Se evitó redirigir enlaces a expedientes seleccionados. Se requieren pruebas humanas con red intermitente. |
| 7–9 | VERIFIED parcial | 719abb4. Filtros por responsable y sede, documentos y avisos. crm-matriz y crmcc1 cubrieron 55 y 65 verificaciones. workspace.ts probó confirmación concurrente, revocación, conflictos y venta histórica intacta. Falta reversión administrativa con cambios posteriores. |
| 10–11 | VERIFIED en simulación | b6c4c19 y 040bdf3. Dos líneas, una sola respuesta simultánea, eco, estado temprano y tardío, descarga con permisos y hash. Una línea ajena y el usuario trasladado quedaron bloqueados. Falta tráfico real autorizado, historial y prueba móvil con proveedor. |
| 12–13 | VERIFIED parcial | 040bdf3. Notas internas, pendientes, tarea completada sin duplicar, tiempo medio hasta primera respuesta humana por cliente y línea en 30 días. El cierre y la responsabilidad siguen por cliente. Falta conversión por operador. |
| 14 | VERIFIED parcial | b6b3136 y workspace.ts. Archivo y restauración. Sin borrado físico. Acordar retención. |
| 15 | VERIFIED parcial | f93560c. intake.ts y workspace.ts prueban simulación, reversión transaccional, conflictos, actividades, mensajes y reejecución. Los lotes de 50 evitan fusiones dudosas. Falta medir el escaneo global y restaurar una copia representativa tras confirmar. |

El capítulo 19 relaciona archivos y commits. La migración 20261218000200_channels añade líneas, recibos pendientes, metadatos de medios e índices. El resto de cambios de esta continuación reutiliza el modelo del checkpoint.

## Pruebas del corte

Pasaron 27 de 28 suites distintas en ensayos por bloques. Se aplicaron 63 migraciones en PostgreSQL aislado. Compilaron TypeScript y Next.js con webpack, con 32 páginas estáticas. ESLint pasó en los archivos TypeScript modificados. El detalle se conserva en results.json. No hubo ejecución de toda la CI ni certificación de cada combinación de permisos.

El recorrido de Chromium 158 tardó 1038 ms desde el primer campo automatizado hasta la ficha. Falta medir el objetivo humano de 30 segundos. Se observaron dos avisos de cierre temprano de flujo durante navegación. La ficha persistió y la bandeja móvil apareció. El puente POS queda bloqueado en Linux por acceso a interfaces y dependencia de Windows. La prueba de impresión local devolvió 502. Repetir en Windows antes del piloto.

El diario, cierre y módulo financiero pasaron 7, 49 y 54 verificaciones. Los ensayos necesitan bases independientes porque una contabilidad ya iniciada impide cambiar la moneda. No se debilitó esa restricción.

## Próximo trabajo

1. Repetir el puente en Windows y reproducir los cierres de flujo con red limitada.
2. Medir alta con vendedores, carga de cartera y coste de cada lote. Probar restauración tras commit en copia aislada.
3. Resolver reglas de asignación, coincidencias y retención. Mantener apagados envío y descarga externa hasta tener autorización y números de prueba.

Para reproducir el entorno consultar los capítulos 06, 10, 14, 16 y 20. La entrega incluye los archivos originales auxiliares y el historial local. Los parches ya están integrados.
