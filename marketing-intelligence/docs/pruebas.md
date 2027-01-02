# Pruebas

| Área | Verificación |
| --- | --- |
| Catálogo | 20 skills externas validadas contra revisión y huella local, más el perfil MotoMas. Codex aplicó Meta Ads Analyzer a una campaña ficticia y devolvió CPM USD 20, CTR 2%, CPC USD 1 y CPL indefinido. La carga y respuesta desde Antigravity quedan pendientes. |
| MCP búsqueda | Listado y llamada por protocolo stdio. La consulta Nicaragua devolvió su fuente en Wikipedia. |
| Conectores | Seis pruebas automatizadas de Graph GET, paginación, deduplicación, límites, PII de formato reconocible, respaldo, token, Google, CAPI y cálculos. APIs autenticadas pendientes. |
| Servicios | Respuestas de salud en SearXNG, gateway, PostgreSQL, n8n y Metabase. Siete workflows n8n importados inactivos. Tres tableros Metabase creados y consultados con 2, 2 y 3 filas ficticias. |
| PostgreSQL | Perfil reporting con SELECT, sin CREATE en el esquema ni INSERT en las vistas. Migraciones del CRM en base de pruebas independiente. |
| Atribución | Smoke de motocicletas con origen Meta, UTM, venta sin lead, moneda sin costo comparable y restricción de sucursal. Smoke existente de atribución POS 48 OK. Compras POS 78 OK. Supervisión de WhatsApp validó límites de sucursal, líneas, auditoría y revocación. |
| Pruebas heredadas | Los runners directos meta3 y meta4 fallaron en el stub de sesión Next de la revisión base. Las pruebas autenticadas de Meta y de navegador siguen pendientes. |
| Seguridad | Docker en loopback y secretos fuera de Git. Auditoría npm del paquete MCP sin hallazgos. El árbol de dependencias del CRM reporta alertas heredadas en Next, Prisma, ExcelJS y Sharp. Tratar su remediación antes de producción. |
| Portabilidad | Compose y scripts validados localmente. Staging y ejecución real en Ubuntu siguen pendientes de acceso y autorización. |
