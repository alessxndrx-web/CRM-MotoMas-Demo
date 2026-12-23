import { notFound, redirect } from "next/navigation";

import { requireAuth } from "@/server/auth/context";

export default async function HistoryRedirect({ searchParams }: {
  searchParams: Promise<{ tipo?: string; q?: string; p?: string }>;
}) {
  const session = await requireAuth();
  if (session.roleEnum !== "CALL_CENTER") notFound();

  const params = await searchParams;
  const query = new URLSearchParams();
  for (const key of ["tipo", "q", "p"] as const) {
    if (typeof params[key] === "string") query.set(key, params[key]);
  }
  redirect(`/panel/clientes/atencion${query.size ? `?${query}` : ""}`);
}
