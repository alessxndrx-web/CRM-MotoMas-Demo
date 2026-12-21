# 02 AUDIT RECONCILIATION

VERIFIED · Coinciden inventario y OD-01/02/03. Customer es el maestro y Lead conserva captación. actions.ts tiene dos altas de Customer, manual y conversión. identity.ts ya serializa por teléfono nacional e identificación. management-actions.ts ya archiva y restaura con versión. auth/context.ts relee el usuario activo. auth/access.ts da alcance global a CALL_CENTER. whatsapp/queries.ts agrupa por teléfono, insuficiente para autorizar datos compartidos. INFERRED · ocultar captación sin ruta de transición dejaría entradas de portal y Meta pendientes.

Actualización 040bdf3. El alcance global de Call Center descrito arriba corresponde al origen. La nueva sesión usa sede comercial autorizada. Las pantallas comerciales usan cliente, línea y alcance personal. La revisión de consumidores heredados sigue abierta.
