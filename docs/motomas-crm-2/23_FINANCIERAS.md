# MotoMas CRM 2.0 · Financieras en el registro de clientes

Cambio 4a15605 sobre 149ebbb en la rama crm2-cloud. Incluye los traslados de motos de la entrega anterior.

## Registro y edición

Desde Clientes → Registrar cliente, responder «¿Aplica a financiamiento?». Se requiere una respuesta en el alta manual. No hay una opción preseleccionada.

- **Sí aplica** permite marcar una o varias entidades. Para guardar se requiere al menos una.
- **No aplica** descarta la selección al guardar y deja el seguimiento financiero sin iniciar. La primera tarea comercial habitual se conserva.

Las nueve opciones son Credex, CrediFacil, Instacredit, Kuvica, Unicomer, IMG, Lafise, Mi credito y Flexi. Las casillas identifican a qué financieras aplica el cliente. No representan una aprobación crediticia. No se contacta a las financieras.

La selección se guarda en el expediente de la operación. Para cambiarla, abrir la ficha del cliente, desplegar el expediente en Atención comercial y pulsar Guardar negociación. Las notas permanecen separadas. Un registro anterior sin dato se distingue de una decisión de No aplica. Un nombre escrito a mano se conserva mientras no se sustituya expresamente.

## Implementación

LenderPicker y DealLenders en src/features/operations/modules/customers-db/lender-picker.tsx comparten el catálogo de src/server/crm/lenders.ts. Se reutiliza CustomerFile.lender, con nombres ordenados y separados por coma, No aplica o valor nulo para registros sin respuesta. El seguimiento es común al expediente. No hay cambios de esquema ni migración masiva.

Las altas automáticas y las captaciones pueden permanecer sin respuesta hasta que un operador complete la negociación. El servidor valida selecciones nuevas y rechaza entidades ajenas al catálogo, repeticiones y combinaciones con No aplica. Las actualizaciones mantienen el control de versión y de sucursal.

## Verificación en laboratorio

Las pruebas de prisma/smoke/workspace.ts comprueban persistencia, conservación de una financiera histórica, rechazo de datos contradictorios y ausencia de seguimiento financiero al registrar No aplica. La prueba de prisma/smoke/workspace-browser.ts recorre el formulario y la ficha en Chromium. Para reproducirlas utilizar el entorno de ensayo del capítulo 20.

Pasaron las diez suites ejecutadas, incluidas workspace, workspace-browser, intake, moto-transfers, crmcc1, crm-qa, crm-ficha y crm-int1 a crm-int3. Chromium confirmó que las nueve opciones estaban visibles, que Credex y Flexi persistían y que el cambio a No aplica seguía guardado después de recargar. TypeScript, ESLint de los archivos editados y la compilación con webpack finalizaron correctamente. Next.js volvió a registrar dos cierres tempranos de flujo durante la navegación. Se mantienen los límites de laboratorio del capítulo 18. Sin despliegue en producción.
