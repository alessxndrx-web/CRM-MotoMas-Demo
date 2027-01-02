# Flujos n8n

Los siete JSON se importan inactivos desde la CLI de n8n con propietario local. Los nodos SQL requieren una credencial local de marketing_report sobre marketing_demo. Investigación Brave devuelve el estado de acceso hasta configurar una clave. Las alertas quedan como resultados locales.

| Flujo | Alcance |
| --- | --- |
| Campañas Meta | Interfaz createMetaReader para campañas. Siguiente paso: configurar ads_read y destino inactivo. |
| Estadísticas | Interfaz Insights preparada. Falta persistir cortes por anuncio. |
| Registro de leads | Reutilizar el webhook CRM. Pendientes la app y Leads Access. |
| Deduplicación | Meta Lead ID único en el CRM. Definir reglas de otros canales antes de escrituras. |
| Asignación | Reutilizar asignación CRM tras aprobar reglas de sucursal y disponibilidad. |
| Seguimiento | lead-follow-up.json, pendientes ficticios. |
| Deterioro | ad-deterioration.json, costo frente al corte anterior con umbral del 25%. |
| Reporte diario | marketing-report.json, vistas ficticias. |
| Investigación Brave | research-brave.json, búsqueda pública mediante gateway. |
| Investigación SearXNG | research-searxng.json, prueba con consulta pública. |
| Metricool | Procedimiento manual para exportes autorizados desde redes conectadas. |
| Eventos comerciales | Pendiente destino local con ID estable y conciliación del CRM. |
| Conversions API | prepareConversion genera la cabecera con event_id. Pendiente dataset de pruebas, contrato y credencial. |
| Errores | integration-health.json, verificación de salud local. |
| Sucursales | branch-summary.json, leads, calificados, cotizaciones y ventas ficticias. |
