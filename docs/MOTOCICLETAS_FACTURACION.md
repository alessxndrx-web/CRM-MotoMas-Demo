# Inventario compartido y solicitudes de facturación

## Expedientes y equipo

El expediente seleccionado muestra primero la edición de la negociación. Vendedor conserva su alcance personal. Líder de Ventas y Gerente trabajan en su sucursal. Administrador tiene vista global. El editor utiliza el mismo historial y control de cambios simultáneos de Atención comercial. El expediente debe estar abierto o en proceso en la sucursal actual del cliente.

Equipo y traslados está en Configuración, al lado de la gestión de usuarios. La ruta anterior redirige. El cambio de cuenta o de cartera sigue pasando por la vista previa y la confirmación de Administración.

## Inventariante

Administración asigna el rol a una sucursal. Inventariante consulta las motos de esa sucursal y registra entradas, salidas y cambios de inventario. Los permisos financieros, comerciales, de usuarios y de repuestos siguen sujetos a sus reglas de acceso.

Cada VIN tiene una empresa de origen y un inventario actual. Mover una unidad de MotoMas al inventario de GM Motos, o al revés, conserva su VIN, su sucursal y su empresa de origen. El historial guarda el inventario anterior, el nuevo, el motivo y el usuario. Las unidades históricas permanecen sin identificar hasta que se confirme su origen.

## Caja

Con `ENABLE_MOTORCYCLE_BILLING_REQUESTS=true`, la ficha del cliente permite seleccionar un expediente vigente y un VIN disponible. Se pueden registrar casco, GPS, descuento y aceite, junto con indicaciones para Caja.

La bandeja de Caja muestra las solicitudes de su sucursal. Para MotoMas, Caja registra el precio neto pactado y el IVA, prepara el borrador y emite desde la factura. La baja del VIN, la auditoría y el asiento se confirman en la misma transacción. Si falla el mapeo contable o cambia la disponibilidad, la factura permanece en borrador. Una anulación contable por sí sola no acredita que la moto regresó físicamente.

Para GM Motos, Caja emite una constancia provisional en PDF mientras llega la factura original. La constancia no genera cobro, cuenta por cobrar, asiento ni baja automática. Consulta los requisitos oficiales para solicitar el permiso de circulación y para inscribir la moto. [Circulación provisional](https://www.policia.gob.ni/?p=36085) · [Alta de vehículo nuevo](https://www.policia.gob.ni/?p=35999)

El flujo nuevo trabaja con unidades libres y de origen identificado. Las motos con una reserva o venta vigente conservan sus recorridos existentes. La solicitud y la factura quedan enlazadas al expediente y al VIN. Las regalías se documentan en la solicitud. Caja incorpora el descuento pactado al precio neto de la factura. El módulo no descuenta automáticamente cascos, GPS ni aceite del inventario de repuestos.

Las facturas emitidas desde solicitudes se consultan en Caja. Los reportes que consultan el modelo `Sale` siguen contando las ventas reportadas desde el flujo de Ventas.

## Puesta en marcha

1. Aplica las migraciones aditivas `20261222000100` y `20261222000200` antes de iniciar el código nuevo.
2. Asigna el rol Inventariante y confirma la sucursal. Identifica el origen de las motos con datos conocidos.
3. Verifica el mapeo de `CAJA_FACTURA` de cada sucursal y valida el formato de GM Motos con Operaciones.
4. Activa `ENABLE_MOTORCYCLE_BILLING_REQUESTS=true` una vez terminada la revisión y reinicia la aplicación.

Para pausar la creación y el procesamiento de nuevas solicitudes, cambia la bandera a `false`. Los borradores ya preparados conservan su relación y sus controles al emitirse desde Caja.
