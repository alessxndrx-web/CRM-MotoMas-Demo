import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/context";

export default async function PreviousTeamPage() {
  await requireRole(["ADMIN"]);
  redirect("/panel/configuracion/equipo");
}
