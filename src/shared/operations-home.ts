import type { OperationRole } from "@/features/operations/types";

export function getDefaultRouteForSession(session: { role: OperationRole }) {
  if (session.role === "Vendedor Call Center") return "/panel/clientes/atencion";
  if (session.role === "Marketing") return "/panel/marketing";
  if (session.role === "Soporte Técnico") return "/panel/soporte";
  if (session.role === "Contador") return "/panel/contabilidad";
  if (session.role === "Cajero") return "/panel/caja";
  if (session.role === "Administrador") return "/panel/dashboard";
  if (session.role === "Vendedor") return "/panel/clientes/atencion";
  // Patch CRM-QA1. El Líder de ventas arranca en su panel, como el vendedor y
  // el administrador: lo primero que necesita ver es el estado de su equipo.
  if (session.role === "Líder de Ventas") return "/panel/dashboard";
  return "/panel/clientes/atencion";
}
