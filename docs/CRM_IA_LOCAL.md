# Captación de WhatsApp con IA local

En **Comunicaciones**, «Rellenar con IA local» prepara una propuesta a partir de mensajes de texto recientes que ya están en el CRM. El operador verifica los datos y confirma el guardado. También puede completar la ficha manualmente desde la conversación.

## Puesta en marcha

1. Aplica las migraciones pendientes con `npx prisma migrate deploy` en el entorno de destino. La migración `20261222000300_whatsapp_intake_seller` agrega el responsable opcional de captación de cada línea.
2. Ejecuta Ollama en el servidor del CRM o en la red privada con `OLLAMA_NO_CLOUD=1`. Instala en Ollama el modelo que se usará para extraer los datos. [API de Ollama y salida estructurada](https://docs.ollama.com/capabilities/structured-outputs)
3. Configura `CRM_AI_OLLAMA_URL` con la URL base del servicio y `CRM_AI_OLLAMA_MODEL` con el nombre exacto del modelo local. Por defecto la URL es `http://127.0.0.1:11434`. El servidor acepta localhost y direcciones IPv4 privadas.
4. En **Configuración → Equipo y traslados → WhatsApp Business**, selecciona la sucursal y el vendedor de las líneas que recibirán captaciones. El vendedor debe estar activo en esa sucursal. Una línea compartida sin vendedor permite el flujo manual administrativo existente.
5. Activa `CRM_AI_WHATSAPP_ENABLED=true` y reinicia la aplicación. Prueba con mensajes sintéticos antes de usar conversaciones reales.

## Asignación y revisión

- Una conversación sin ficha toma el vendedor de la línea. El teléfono sale del remitente guardado en el CRM. La confirmación crea un lead asignado o un cliente asignado con su expediente inicial y vincula la conversación en la misma transacción.
- Las conversaciones ya vinculadas conservan el vendedor actual. El asistente llena solo los campos que faltan. Para leads propone correo, motocicleta y observaciones. Para clientes propone correo y dirección.
- Si el contacto ya está registrado, falta el responsable o la asignación cambió después de preparar la propuesta, el guardado se detiene para revisión. Cambiar al responsable de una línea permite que el nuevo vendedor revise las captaciones que siguen sin vincular en esa línea.
- El adaptador envía texto de la conversación al proceso de Ollama configurado. Los adjuntos quedan fuera. El CRM conserva la auditoría del guardado con el operador, el vendedor, la línea y los campos confirmados.

Para desactivar la captura asistida, establece `CRM_AI_WHATSAPP_ENABLED=false` y reinicia la aplicación. Los registros confirmados siguen disponibles en las carteras correspondientes.
