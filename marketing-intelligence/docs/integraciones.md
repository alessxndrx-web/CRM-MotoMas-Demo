# Permisos, credenciales y estado inicial

| Integración | Acceso y prueba requerida | Estado |
| --- | --- | --- |
| Meta Ads MCP oficial | Facebook Login/OAuth y cuenta asignada. En Configuración → Integraciones → Servidor MCP de anuncios, verificar que las acciones estén bloqueadas para las cuentas, catálogos y permisos del alcance. En los clientes, permitir únicamente nombres reales de herramientas de lectura, validados contra el esquema autenticado. | Deshabilitado en ambos agentes hasta validar controles. |
| Pipeboard | El repositorio pmlabs-org/mcp-meta-ads es un fork del oficial pipeboard-co/meta-ads-mcp. Revisar BSL, credencial y transferencia de datos si el oficial resulta insuficiente. | En reserva. |
| Graph / Marketing API v27 | App existente, token de usuario de sistema, activo asignado y ads_read para cuenta, campañas, conjuntos, anuncios, creatividades, audiencias e Insights. App Secret sólo cuando haga falta appsecret_proof. | GET, conector probado por mocks. |
| Business Management | business_management y acceso al portafolio para las operaciones que lo exigen. Inventariar cuentas propias y compartidas. | Conector preparado. |
| Páginas e Instagram | pages_show_list para enumerar páginas, pages_read_engagement e instagram_basic cuando aplique al vínculo profesional. Confirmar token y tareas de página. | Enumeración preparada. |
| Píxeles y datasets | Confirmar ads_read para píxeles de cuenta y business_management para inventario empresarial según el endpoint, app y activo asignado. | Conector preparado. |
| Lead Ads | leads_retrieval, acceso efectivo en Leads Access, página y cuenta asignadas. Revisar permisos adicionales según campos y token. pages_manage_metadata para suscripción al webhook. La ingestión ya existe en el CRM. | Conector nuevo de metadatos de origen. |
| Conversions API | Dataset/Pixel ID y token dedicado. Aprobar finalidad, acceso, minimización y retención. Conservar event_id en reenvíos y entre navegador y servidor al deduplicar el mismo evento. | Preparación de cabecera con SDK, sin remitente. |
| WhatsApp Cloud API | WABA ID, Phone Number ID y whatsapp_business_management para inventario. whatsapp_business_messaging aplica a envío futuro. Confirmar elegibilidad y coexistencia oficial antes de conectar números. | Inventario preparado; chat actual sigue en Evolution/Baileys. |
| Ads Library | Acceso oficial a ads_archive. Para NI el código consulta la categoría política/temas sociales. Ofertas comerciales nacionales se investigan en la biblioteca pública manual. | Pendiente de acceso. |
| GA4 | ID numérico de propiedad, Analytics Data API y usuario o cuenta de servicio Viewer con analytics.readonly. | Conector agregado preparado. |
| Search Console | Propiedad de dominio verificada, API y usuario autorizado con webmasters.readonly. | Conector probado con mocks. |
| Brave Search | API Dashboard → Plans → Search y API Keys. USD 5 por 1.000 solicitudes y USD 5 de crédito mensual; exige tarjeta. Configurar Usage limits en USD 0 adicional y tope local hasta 950. Usar gateway para controlar el consumo. | Paquete y configuración presentes, deshabilitado. |
| Metricool | API en Advanced/Custom. Con el plan Free se usa exportación manual donde esté disponible. Validar marca, red, fecha, zona y granularidad. | Sin datos de redes en la marca visible. |
| Tavily | El 403 histórico requiere cuerpo o código para distinguir credencial, permiso, plan u origen. No se detectó configuración global ni se reintentó. | Deshabilitado. |

[Meta Ads MCP](https://www.facebook.com/business/tools/ads-mcp-server) · [Controles MCP](https://www.facebook.com/business/help/1456422242197840) · [Graph v27](https://developers.facebook.com/docs/graph-api/changelog/v27.0/) · [Lead Ads](https://developers.facebook.com/docs/marketing-api/guides/lead-ads/retrieving/) · [CAPI](https://developers.facebook.com/docs/marketing-api/conversions-api/) · [WhatsApp](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview) · [Ads Library API](https://developers.facebook.com/docs/graph-api/reference/ads_archive/) · [GA4](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport) · [Search Console](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) · [Brave](https://api-dashboard.search.brave.com/documentation/resources/help-feedback) · [Metricool](https://help.metricool.com/api-access-export-your-metricool-data-to-other-tools-and-automate-tasks-x8ln5).

### Medición e investigación

UTMs en minúsculas. utm_source con plataforma, utm_medium con paid_social, organic_social o cpc, utm_campaign con oferta y periodo, utm_content con versión de pieza y utm_term reservado para palabras clave. Códigos de sucursal públicos sólo si el enlace corresponde a esa sucursal. Evitar datos personales en URLs. Preparar catalog_view, view_item, whatsapp_click, generate_lead, quote_requested y financing_requested. Conciliar ventas con el CRM.

En la biblioteca pública, filtrar Nicaragua y marca. Registrar modelo, oferta, moneda, precio, financiamiento, formato, mensaje, CTA, fecha, enlace y diferenciador. Separar el contenido observado de inferencias sobre stock o ventas. Semrush puede complementar palabras y posiciones públicas dentro del plan gratuito. Registrar mercado y fecha y tratar los volúmenes como estimaciones.

Para revocar, deshabilita el proveedor en ambos clientes, revoca la sesión OAuth y retira el acceso al activo en la plataforma. Rota claves en el proveedor y almacén local. Comprueba el rechazo de la credencial anterior por lectura y la desactivación de workflows dependientes.
