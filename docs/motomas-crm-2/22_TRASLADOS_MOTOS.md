# MotoMas · Traslados de motos por sucursal

Implementación 5e13df4 sobre bac4c28, rama crm2-cloud. Corte del 18 de diciembre de 2026. Reutiliza TransferOrder, MotorcycleUnit e InventoryMovement. No requiere cambios de esquema. Alcance de laboratorio con datos sintéticos.

## Operación del líder de ventas

En **Panel → Traslados**, elegir **Solicitar moto** para traer una unidad a la propia sucursal o **Enviar moto** para iniciar una salida desde ella. Elegir la otra sucursal, buscar por chasis, modelo, nombre, marca o color y escribir el motivo. Si hay más de 50 resultados se puede precisar la búsqueda.

| Momento | Responsable | Efecto |
|---|---|---|
| Solicitud | Líder de origen o destino | Una orden pendiente por moto. No aparta la unidad para venta hasta su autorización. |
| Aceptar extracción | Origen | Se vuelve a comprobar disponibilidad. Una orden aprobada bloquea venta, reserva y baja, aunque el estado físico aún figure disponible. |
| Confirmar despacho | Origen | Registra salida y marca la unidad en tránsito. Mantiene la sucursal de origen hasta la recepción. |
| Recibir moto | Destino | Comprobar físicamente el chasis. Registra entrada y habilita la moto en el inventario del destino. |
| Rechazar o cancelar | Origen puede rechazar. Ambas sedes pueden cancelar antes del despacho. | Exige motivo y conserva la orden cerrada sin alterar existencias. |

El líder de origen puede iniciar y autorizar su propia salida. No se exige un segundo firmante. Gerencia sigue las mismas reglas de sede. Administración conserva intervención global. El vendedor común conserva la solicitud de salida de su sucursal y carece de facultades de autorización, despacho o recepción. El vendedor de Call Center no obtiene permisos nuevos.

Las bandejas distinguen acciones en origen y destino. Actualizar para consultar cambios de otra sede. Se muestran todas las órdenes abiertas y las 200 cerradas más recientes. Los datos anteriores permanecen en PostgreSQL. Las órdenes nuevas solo se operan en el panel de base de datos cuando existe conexión configurada. No se importaron ni borraron registros locales.

## Controles

- src/server/auth/access.ts y src/server/operations/actions.ts comprueban sesión, rol, sede y estado. La búsqueda entre sucursales entrega solo identificación comercial de motos disponibles. Se excluyen unidades vendidas, dadas de baja, con reservas activas o pendientes de pago y con órdenes abiertas.
- src/server/operations/unit-lock.ts serializa las operaciones sobre la misma moto con un bloqueo de fila. La salida y la entrada se guardan en la misma transacción que sus respectivos cambios de estado. Se conserva solicitante, autorizador, despachador, receptor o responsable de cancelación con su fecha.
- src/server/inventory/shared.ts retira el motivo de egreso que convertía un traslado en baja. En Movimientos se ofrece un enlace a Traslados. El control de stock requiere pasar por los servicios del sistema.
- src/server/operations/queries.ts aplica el alcance al historial y a las órdenes en curso bajo una misma instantánea. La pantalla está en src/features/operations/modules/transfers-db/transfers-db-panel.tsx.

## Límites y recuperación

Si se reserva o vende una moto mientras su solicitud está pendiente, la autorización comprueba la disponibilidad otra vez. Si ya no está disponible, rechazar la orden con motivo. En tránsito no se permite cancelar y devolver la moto de forma automática. Ante una diferencia de chasis o una pérdida, no confirmar recepción. Escalar a administración para reconciliar el inventario físico. No se automatizaron incidencias en ruta, notificaciones externas ni actualización en tiempo real.

Antes de un piloto, revisar duplicados de órdenes heredadas, sedes inactivas y unidades en tránsito. Si se requiere volver a bac4c28, detener primero los movimientos, conciliar las órdenes y conservar los registros y sus responsables. La versión anterior da permisos diferentes a gerencia y no respeta el apartado por autorización. No usar el código anterior con operaciones abiertas sin conciliación.

## Pruebas reproducibles

Usar la base de laboratorio indicada en el capítulo 20, con secreto de sesión temporal y comunicaciones externas deshabilitadas. Los ensayos generan datos ficticios. Ejecutar desde la raíz del proyecto.

```sh
node --no-warnings --import ./prisma/smoke/register.mjs prisma/smoke/moto-transfers.ts
npx tsc --noEmit
npx next build --webpack
node --no-warnings --import ./prisma/smoke/register.mjs prisma/smoke/moto-transfers-browser.ts
```

Configurar CHROMIUM_PATH para un ejecutable existente si Playwright no tiene navegador instalado. El ensayo usa el puerto local 56341.

## Resultado del corte

VERIFIED en laboratorio. Pasaron las dos pruebas nuevas. Se comprobó la carrera de dos solicitudes, la doble autorización, el doble despacho y la doble recepción, el rechazo por una tercera sede y por vendedor, la competencia con una reserva y el bloqueo de egresos. Se observaron dos movimientos por traslado recibido. Chromium 158 recorrió solicitud en pantalla móvil, aceptación, despacho, confirmación e historial con dos líderes. Pasaron TypeScript, ESLint sobre los archivos modificados y la compilación de Next.js con webpack.

También pasaron 473 comprobaciones de regresión en siete suites. CRM QA 33, matriz 55, ficha 49, integraciones 129, 107 y 35, Call Center 65. No se repitió la certificación completa del ERP. Se mantienen los límites del capítulo 18. No se modificaron datos productivos ni se desplegó la aplicación.
