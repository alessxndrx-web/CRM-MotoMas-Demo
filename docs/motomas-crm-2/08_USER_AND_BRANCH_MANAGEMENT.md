# 08 USER AND BRANCH MANAGEMENT

IMPLEMENTED · /panel/clientes/equipo y src/server/crm/team.ts. ADMIN edita otra cuenta. planTeam recalcula hash de selección antes de confirmar en transacción serializable. Conflictos por reserva activa, crédito y responsabilidades cruzadas. Excluidos conservan sede y asignación. Se actualizan clientes, expedientes abiertos, leads vinculados y tareas elegibles. No escribe Sale. Pendiente verificar con ventas históricas, dependencias indirectas y cambios posteriores.

719abb4 · workspace.ts comprobó que una venta histórica permanece intacta al mover la cartera, que se impide retirar una sede con atención abierta y que dos confirmaciones concurrentes no duplican el traslado. Se invalida el responsable previo cuando corresponde. Queda por ensayar la compensación de un traslado confirmado con actividad posterior.
