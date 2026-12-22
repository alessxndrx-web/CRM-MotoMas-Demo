import { DeskForm } from "@/features/operations/modules/customers-db/desk-form";
import { DealLenders } from "@/features/operations/modules/customers-db/lender-picker";
import { stages } from "@/server/crm/commercial";

type DealFormProps = {
  customerId: string;
  customerVersion: string;
  file: {
    id: string;
    updatedAt: string;
    commercialStage: string;
    motorcycleInterest: string | null;
    lender: string | null;
    financeStatus: string | null;
    financeNote: string | null;
    notes: string | null;
  };
};

export function DealForm({ customerId, customerVersion, file }: DealFormProps) {
  return (
    <DeskForm id={customerId} version={customerVersion} kind="deal" label="Guardar negociación">
      <input type="hidden" name="file" value={file.id} />
      <input type="hidden" name="fileVersion" value={file.updatedAt} />
      <label>
        Etapa
        <select name="stage" defaultValue={file.commercialStage}>
          {stages.map((stage) => <option key={stage}>{stage}</option>)}
        </select>
      </label>
      <label>
        Motocicleta
        <input name="motorcycleInterest" defaultValue={file.motorcycleInterest ?? ""} />
      </label>
      <DealLenders key={file.updatedAt} initial={file.lender} status={file.financeStatus} />
      <label>
        Detalle comercial · sin aprobación crediticia
        <textarea name="financeNote" defaultValue={file.financeNote ?? ""} />
      </label>
      <label>
        Observaciones del expediente
        <textarea name="notes" defaultValue={file.notes ?? ""} maxLength={1000} rows={3} />
      </label>
    </DeskForm>
  );
}
