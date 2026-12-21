# ERP · Fase 1

## Sesión y almacenamiento

1. Aplica las migraciones `20261221000100_internal_session_version` y `20261221000200_internal_login_throttle` antes de desplegar la aplicación. Ambas conservan las tablas y los datos vigentes. El actor de auditoría puede faltar para un bloqueo previo al inicio de sesión.
2. Despliega todas las instancias. Activa `AUTH_SESSION_VERSION_ENABLED=true` cuando todas emitan la versión vigente. Las cookies de la versión anterior solo siguen vigentes para usuarios que aún tienen versión cero. Desde ocho horas después de retirar la última instancia anterior, configura `AUTH_ALLOW_LEGACY_SESSION=false`.
3. Activa `AUTH_LOGIN_THROTTLE_ENABLED=true` para compartir los límites entre instancias. Configura `AUTH_LOGIN_IP_HEADER` si el ingreso de confianza sobrescribe esa cabecera con una única IP del cliente. Si falta la cabecera, se aplica el límite por correo. Soporte puede consultar la auditoría agregada de bloqueos.
4. `STORAGE_ADAPTER=postgres` mantiene las lecturas y las escrituras en PostgreSQL. `object-mirror` replica archivos nuevos a un bucket privado y verifica tamaño y SHA-256 antes de servir la réplica. PostgreSQL conserva los bytes y es el respaldo para archivos históricos y para una interrupción del proveedor. Configura el endpoint, el bucket, la región y las credenciales mediante `.env.example`. [Cloudflare R2](https://developers.cloudflare.com/r2/api/s3/api/) · [Google Cloud Storage](https://docs.cloud.google.com/storage/docs/aws-simple-migration)

Revertir en ejecución consiste en establecer `AUTH_SESSION_VERSION_ENABLED=false`, `AUTH_LOGIN_THROTTLE_ENABLED=false` o `STORAGE_ADAPTER=postgres` según el bloque afectado y reiniciar. Conserva las migraciones aplicadas al volver a un commit anterior.

## Dominios

| Dominio | Punto de entrada | Límite compartido |
| --- | --- | --- |
| Contabilidad y Caja | Acciones y `posting.ts` de cada módulo | `src/server/finance/service.ts` expone `executePosting` y `runPostingPipeline` con su validación de período y mapeo existentes. `finance/money.ts` centraliza el importe neto. |
| Finanzas CRM | Borradores, revisión, vista previa y reversión de `/panel/contabilidad/gestion` | `finance/accounting-values.ts` concentra conversión histórica, vigencia y cálculo porcentual. Los asientos aprobados reutilizan el escritor del motor y conservan el vínculo al auxiliar, el creador y el revisor. |
| Inventario de motos | Alta, egreso, reserva, venta, entrega y traslados | `src/server/inventory/service.ts` concentra el bloqueo y la escritura de movimientos en la transacción de origen. La entrega reclama el estado `COMPLETADA` antes de registrar el movimiento. |
| POS | `/pos/*` y sus acciones | Conserva su operador, turno, inventario y lógica de cobro. |

## Retiro de legacy en Fase 1B

La rama de recuperación conserva `NEXT_PUBLIC_ENABLE_LEGACY_OPERATIONAL_PANELS=true`. En producción el panel legacy se omite por defecto. Desarrollo conserva el fallback sin PostgreSQL.

| Estado | Módulo legacy | Reemplazo y cobertura |
| --- | --- | --- |
| Marcado `@deprecated` | `inventory/inventory-panel` | `inventory-db`. `smoke:crm-int2` y prueba de inventario de `e2e:shell`. |
| Marcado `@deprecated` | `reports/reports-panel` | `reports-db`. `smoke:crm-int2` y cifras por línea de negocio en `e2e:shell`. |
| Marcado `@deprecated` | `dashboard/operations-dashboard` | `dashboard-db`. `smoke:crm-matriz`, `e2e:erp-roles` y `e2e:dashboard`. El panel operativo POS sigue activo. |
| Candidatos | `cashier/cashier-panel`, `accounting/accounting-panel` | `caja-db`, `contabilidad-db` y la gestión financiera CRM. Validar todas las variantes de las rutas, incluidos cierres, notas y recibos. |
| Candidatos | `leads`, `customers`, `customer-files`, `reservations`, `credits`, `sales`, `activities`, `sellers`, `marketing` | Los respectivos paneles `-db`. Completar la cobertura de navegador de cada flujo antes de retirar el puente. |

## Verificación de acceso

`npm run e2e:erp-roles` comprueba el login y la entrada desde `/panel` con las dos protecciones de autenticación activadas. `smoke:crm-matriz`, `smoke:crm-completion` y `smoke:crm-int2` comprueban alcances, accesos rechazados y concesiones de Marketing.

| Rol | Destino de entrada |
| --- | --- |
| `ADMIN` | `/panel/dashboard` |
| `GERENTE` | `/panel/clientes/atencion` |
| `LIDER_VENTAS` | `/panel/dashboard` |
| `VENDEDOR` | `/panel/clientes/atencion` |
| `CALL_CENTER` | `/panel/clientes/atencion` |
| `CAJERO` | `/panel/caja` |
| `CONTADOR` | `/panel/contabilidad` |
| `MARKETING` | `/panel/marketing` |
| `SOPORTE_TECNICO` | `/panel/soporte` |

Los predicados de autorización conservan sus reglas. `UserPermissionGrant` y la evaluación de sus alcances conservan su esquema e implementación. `src/proxy.ts` y el nombre de ambas cookies conservan su contrato.
