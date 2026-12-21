# ERP · Fase 2

## Activación y revisión

Aplica `20261221000300_operational_posting` y `20261221000400_operational_posting_details` antes de desplegar. Con `ENABLE_AUTO_POSTING=false` se conserva la operación previa y los asientos ya registrados. `ENABLE_AUTO_POSTING=true` con `AUTO_POSTING_MODE=preview` registra vistas previas sin modificar el mayor ni crear cartera. En Revisión y aprobaciones, Contabilidad puede inspeccionar los renglones y reprocesar una operación después de completar su configuración.

`AUTO_POSTING_MODE=transition` registra `PENDING_POSTING` si falta una regla o condición. `AUTO_POSTING_MODE=strict` revierte íntegramente la operación en ese caso. Apagar la automatización requiere `ENABLE_AUTO_POSTING=false` y reiniciar. La base conserva las migraciones, los estados y los asientos existentes.

## Motocicletas

El registro confirma precio antes de IVA, moneda, regla fiscal, pagador y vencimiento. El reporte prepara la vista previa. La entrega confirma el movimiento de inventario y reconoce el ingreso, IVA, costo de adquisición por VIN y, si corresponde, la cuenta por cobrar del pagador contractual. Cuando la financiera paga a MotoMas, la cartera queda a nombre del tercero financiero.

Un anticipo de Caja debe estar contabilizado a pasivo, en la moneda funcional, con evidencia de cobro y sin otra aplicación. Si la reserva tiene un pago confirmado, el pago del recibo debe indicar el número de solicitud como referencia y coincidir en importe y moneda. La factura muestra el total, el anticipo aplicado y el saldo al emitir. Una factura previa completamente cobrada y contabilizada puede vincularse. Las facturas anteriores ambiguas quedan pendientes para conciliación. El sistema rechaza la emisión o contabilización duplicada al detectar un asiento operativo vigente. Si falta costo, transición lo registra como incidencia para Contabilidad. Un costo informado después de contabilizar requiere un ajuste revisado.

## Repuestos POS

| Evento | Clave | Mapeo |
| --- | --- | --- |
| Venta | `POS_SALE:<id>` | Ingreso e IVA contra una cuenta puente. Los cobros liquidan esa misma cuenta puente por método. |
| Devolución | `POS_RETURN:<id>` | Revierte ingreso e IVA de la venta original contra su cuenta de efectivo. Usa el cambio histórico y prorratea el IVA acumulado por línea. |
| Recepción | `POS_RECEIPT:<id>` | Registra inventario y, si corresponde, IVA de la cantidad efectivamente recibida. El identificador de recepción previene dobles entradas. |
| Cierre | `POS_SHIFT_CLOSE:<id>` | Reconoce el sobrante o faltante del arqueo. Un cierre cuadrado se registra sin asiento. |

Los mapas se configuran en Contabilidad → Configuración contable, con eventos propios por línea de negocio. Las ventas del POS conservan su sesión, turno y bodega. Las compras y ventas del mostrador usan NIO como moneda de origen. El costo de venta de repuestos continúa dependiendo del proceso de costeo de inventario.

## Cambio histórico y documentos

La conversión USD/NIO usa la tasa publicada para la fecha de Nicaragua y registra tasa, monto funcional y evidencia. La tabla oficial integrada cubre 2026 y 2027. Una fecha exterior a ese rango requiere incorporar su fuente publicada para operar en moneda cruzada. Las cuentas por cobrar de motos conservan la base funcional que consume el cálculo de diferencial cambiario. [BCN 2026](https://bcn.gob.ni/node/10376) · [BCN 2027](https://bcn.gob.ni/divulgacion-prensa/bcn-informa-tasa-de-deslizamiento-tipo-de-cambio-cordoba-al-dolar-de-los-estados)

Proforma, comprobante de reserva, acta de entrega y factura interna ofrecen PDF A4 e impresión HTML desde sus pantallas. Las descargas aplican los permisos y alcances del registro de origen. Contabilidad puede abrir el PDF del asiento desde la operación contabilizada.

## Verificación local

Usa una base PostgreSQL descartable en `127.0.0.1` llamada `motomas_finance_test`. `npm run smoke:erp-posting` genera registros de prueba en una sucursal identificada por `erp-`. El smoke recorre venta, entrega, factura, CxC, asiento, venta y devolución POS, recepción pendiente, reintento y bandera desactivada. `ERP_PDF_SMOKE_DIR` guarda copias sintéticas para validar las cuatro páginas con un visor PDF.
