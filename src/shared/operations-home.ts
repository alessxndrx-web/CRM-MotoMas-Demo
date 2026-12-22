import type { OperationRole } from "@/features/operations/types";

export function getDefaultRouteForSession(session: { role: OperationRole }) {
  if (session.role === "Inventariante") return "/panel/inventario/movimientos";
  if (session.role === "Vendedor Call Center") return "/panel/clientes/atencion";
  if (session.role === "Marketing") return "/panel/marketing";
  if (session.role === "Soporte Técnico") return "/panel/soporte";
  if (session.role === "Contador") return "/panel/contabilidad";
  if (session.role === "Cajero") return "/panel/caja";
  if (session.role === "Administrador") return "/panel/dashboard";
  if (session.role === "Vendedor") return "/panel/clientes/atencion";
  // El Líder de ventas inicia con el estado de su equipo.
  if (session.role === "Líder de Ventas") return "/panel/dashboard";
  return "/panel/clientes/atencion";
}
