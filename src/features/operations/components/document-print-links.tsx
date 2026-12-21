export function DocumentPrintLinks({ id, kind, label }: {
  id: string;
  kind: "quote" | "reservation" | "delivery" | "invoice";
  label: string;
}) {
  const href = `/api/finance/crm-document/${encodeURIComponent(id)}?kind=${kind}`;
  return <span className="flex flex-wrap gap-2 text-xs">
    <a className="underline" href={`${href}&format=pdf`} target="_blank" rel="noreferrer">{label} PDF</a>
    <a className="underline" href={href} target="_blank" rel="noreferrer" aria-label={`Imprimir ${label.toLowerCase()}`}>Imprimir</a>
  </span>;
}
