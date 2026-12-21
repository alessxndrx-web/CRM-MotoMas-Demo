import { redirect } from "next/navigation";

import { getDefaultRouteForSession } from "@/shared/operations-home";
import { getCurrentUserSession } from "@/server/auth/context";

export const dynamic = "force-dynamic";

export default async function PanelPage() {
  const session = await getCurrentUserSession();
  if (!session) redirect("/login");

  redirect(getDefaultRouteForSession(session));
}
