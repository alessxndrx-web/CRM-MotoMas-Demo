# MotoMas Marketing Intelligence

La ruta **Marketing → Abrir inteligencia comercial** vincula ventas de motocicletas con expedientes, reservas, leads e identificadores de origen del CRM. Las campañas, el POS y la supervisión de WhatsApp conservan sus rutas y permisos. PostgreSQL del CRM sigue siendo la fuente comercial.

## Desarrollo local

Ejecuta marketing-intelligence/scripts/install.ps1 en Windows o sh marketing-intelligence/scripts/install.sh en Ubuntu. Requiere Node.js 24 y Docker Compose. El instalador genera los secretos locales cuando falta .env.local. Ese archivo se excluye de Git.

| Servicio | Entrada local | Función |
| --- | --- | --- |
| SearXNG | http://127.0.0.1:18888 | Búsqueda de referencia con Wikipedia |
| Gateway | http://127.0.0.1:17861 | POST /search, respaldo, límite, caché y registro operativo |
| n8n | http://127.0.0.1:15678 | Automatización de desarrollo y flujos manuales |
| Metabase | http://127.0.0.1:13000 | Informes de demostración |
| PostgreSQL | DNS interno db | Bases de n8n, metadatos Metabase y vistas ficticias |

El gateway usa Brave cuando se provisiona la clave y un límite explícito. SearXNG es el respaldo, con cobertura limitada a Wikipedia. Exa queda para evaluación futura. Tavily no se configura. Los accesos publicados están en loopback.

Instala el catálogo compartido con node marketing-intelligence/scripts/skills.mjs install y valida con el mismo comando y validate. Instala los MCP con npm ci --ignore-scripts --prefix marketing-intelligence/mcp y configura los perfiles con node marketing-intelligence/scripts/mcp.mjs. Abre un turno nuevo en el worktree. Ejecuta node marketing-intelligence/mcp/check.mjs para probar la búsqueda.

## Atribución

La clase determinista exige un lead vinculado por expediente o reserva y evidencia Meta de anuncio y campaña. Un enlace de campaña, UTM o asignación manual se muestra como estimación. Los vínculos en conflicto se muestran como origen desconocido. Las ventas sin lead vinculado se contabilizan por separado. Para el administrador global, el ingreso se calcula sin impuesto y el margen bruto usa el costo de adquisición registrado en la misma moneda. La cobertura de datos se muestra por separado. Finanzas debe conciliar devoluciones y costos antes de certificar rentabilidad.

El denominador usa la misma ventana, moneda y población. CPL = gasto / leads. CPL calificado = gasto / calificados. Costo por venta = gasto / ventas atribuidas. Conversión = leads convertidos de la cohorte / leads de esa cohorte. ROAS = ingreso atribuido / gasto. ROI sobre margen = (margen − gasto) / gasto. Contribución = margen − gasto. Los datos ausentes devuelven nulo. El gasto total de una cuenta necesita una regla de reparto validada antes de atribuirlo a sucursal, vendedor o producto.

Valida con node --test marketing-intelligence/tests/marketing.test.mjs y node marketing-intelligence/scripts/local.mjs status. Lee [matriz de permisos](docs/integraciones.md), [procedimiento Ubuntu](docs/ubuntu.md), [registro y prompt de continuación](docs/continuacion-antigravity.md), [workflows](workflows/README.md) y [tableros](dashboards/README.md).
