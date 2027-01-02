# Continuación en Antigravity

> Abre el CRM MotoMas en un worktree independiente basado en feature/marketing-intelligence. Lee AGENTS.md, marketing-intelligence/README.md y agents/perfiles.md. Aplica meta-ads-analyzer a una campaña ficticia con USD 20, 1.000 impresiones, 20 clics y cero leads. Devuelve CPM, CTR, CPC y CPL y cita la skill. Invoca motomas_public_search con Nicaragua y devuelve una fuente y fecha de consulta. Revisa /panel/marketing/inteligencia para ADMIN y MARKETING, con viewport desktop y móvil, en una base ficticia. Conserva los permisos y usa los componentes del CRM. Registra archivos, rama, pruebas y bloqueos aquí.

| Responsable | Rama y archivos | Estado y dependencias |
| --- | --- | --- |
| Codex | feature/marketing-intelligence · marketing-intelligence/ y src/server/marketing/intelligence.ts | Infra local y primera consulta. Validar cuenta, acciones MCP, datos y pruebas reales. |
| Codex | feature/marketing-intelligence · panel/marketing/inteligencia | Ruta de lectura. Pendiente gasto por campaña, cohorte, devoluciones y conciliación. |
| Antigravity | Propuesta feature/marketing-intelligence-ui · panel de inteligencia y tableros | Validación visual pendiente. Coordinar cambios antes de editar consultas, Prisma o rutas asignadas. |
| Propietarios | Configuración oficial de Meta, Google y red | Bloqueo de acciones MCP, permisos OAuth, propiedad y validación SSH. |

Se reutiliza la supervisión de WhatsApp ya fusionada. Las skills están fijadas por commit y los perfiles se comparten como instrucciones. El MCP oficial queda deshabilitado hasta verificar el modo de lectura. El conector API mantiene una lista de operaciones GET. Las capas Docker y los datos ficticios son independientes del CRM y POS. Los informes muestran cobertura y moneda de cada cálculo.
