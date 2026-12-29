import { LeadRequestForm } from "@/features/portal/components/lead-request-form";

type RequestInfoPageProps = {
  searchParams?: Promise<{
    moto?: string | string[];
    sucursal?: string | string[];
  }>;
};

export default async function RequestInfoPage({
  searchParams,
}: RequestInfoPageProps) {
  const resolvedSearchParams = await searchParams;
  const motoParam = resolvedSearchParams?.moto;
  const sucursalParam = resolvedSearchParams?.sucursal;

  const initialMotorcycleSlug = Array.isArray(motoParam)
    ? motoParam[0]
    : motoParam;
  const initialBranchId = Array.isArray(sucursalParam)
    ? sucursalParam[0]
    : sucursalParam;

  return (
    <LeadRequestForm
      initialBranchId={initialBranchId}
      initialMotorcycleSlug={initialMotorcycleSlug}
    />
  );
}
