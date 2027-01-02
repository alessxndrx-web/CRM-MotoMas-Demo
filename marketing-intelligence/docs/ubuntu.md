# Staging Ubuntu

Procedimiento preparado. Activación pendiente de acceso SSH y autorización. Mantén los servicios ligados a loopback y accede con túnel SSH autorizado.

1. Verifica la identidad del host con la huella confirmada por IT. Inventaría CPU, RAM, almacenamiento, Docker, redes, puertos, PostgreSQL, Redis, Nginx, Ollama y fecha del respaldo.
2. Obtén un worktree dedicado desde GitHub y fija el commit revisado. Instala Node.js 24, Docker Engine y Compose si faltan.
3. Ejecuta node marketing-intelligence/scripts/local.mjs prepare. Configura MI_PROJECT=motomas-marketing-staging en .env.local, elige puertos libres, protege el archivo con permisos 0600 y usa credenciales independientes. PostgreSQL ejecuta el bootstrap sólo cuando el volumen está vacío.
4. Con autorización, usa node marketing-intelligence/scripts/local.mjs up. Verifica healthchecks, redes y puertos. Crea propietarios locales de n8n y Metabase. Importa los flujos inactivos y valida el rol de solo lectura para Metabase.
5. Ejecuta pruebas de control de acceso y persistencia con una base aislada. Valida origen de datos, captura, conciliación y costo. Solicita aprobación explícita para cualquier despliegue de producción después de revisar respaldos, capacidad y vulnerabilidades.

Para revertir ejecuta sh marketing-intelligence/scripts/rollback.sh sobre el proyecto identificado en .env.local. El script conserva volúmenes. Antes de actualizar, guarda copias lógicas cifradas de los metadatos n8n y Metabase, vistas aplicadas y los secretos de instancia. Si la migración de un producto impide bajar la versión en sitio, restaura el respaldo a un volumen distinto y arranca con los digests del commit anterior. Comprueba salud y consultas.

Costos iniciales de licencia previstos en cero para PostgreSQL, SearXNG y Metabase OSS. n8n Community permite automatizaciones internas bajo Sustainable Use License. Brave requiere decisión comercial previa. Se mantiene el plan actual de Metricool. Se usan versiones de Docker fijadas por digest y paquetes fijados en npm. [n8n](https://docs.n8n.io/sustainable-use-license/) · [SearXNG](https://github.com/searxng/searxng) · [Metabase](https://www.metabase.com/docs/latest/installation-and-operation/running-metabase-on-docker) · [SDK Meta](https://github.com/facebook/facebook-nodejs-business-sdk/blob/main/LICENSE).
