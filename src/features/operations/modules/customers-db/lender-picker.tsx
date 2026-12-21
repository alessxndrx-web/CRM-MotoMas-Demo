"use client";

import { useId, useState } from "react";
import { lenders, noLender, validLenders } from "@/server/crm/lenders";
import { financeStates } from "@/server/crm/commercial";

type Props = {
  value?: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  required?: boolean;
};
export function LenderPicker({ value, onChange, disabled, required }: Props) {
  const group = useId();
  const legacy = !!value && !validLenders(value);
  const yes = value !== undefined && value !== noLender && !legacy;
  const selected = yes && value ? value.split(", ") : [];
  const tile = (active: boolean) =>
    "inline-flex! min-w-0 items-center gap-2! rounded-lg border px-3 py-2.5 text-sm font-medium cursor-pointer " +
    (active
      ? "border-(--sb-success-border) bg-(--sb-success-soft) text-(--sb-success-text)"
      : "border-sb-field bg-sb-surface text-sb-text-secondary");
  const control = "size-4 shrink-0 p-0! accent-emerald-600";
  return (
    <fieldset
      disabled={disabled}
      className="col-span-full min-w-0 space-y-3"
    >
      <legend className="mb-2 text-sm font-semibold text-sb-text">
        ¿Aplica a financiamiento?
        {required && <span className="text-(--sb-warning-text)"> *</span>}
      </legend>
      {legacy && (
        <p className="mb-3 break-words text-sm">
          Financiera registrada anteriormente: <strong>{value}</strong>. Se
          conservará hasta que elijas una nueva opción.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <label className={tile(yes)}>
          <input
            className={control}
            type="radio"
            name={group}
            checked={yes}
            onChange={() => onChange("")}
          />
          Sí aplica
        </label>
        <label className={tile(value === noLender)}>
          <input
            className={control}
            type="radio"
            name={group}
            checked={value === noLender}
            onChange={() => onChange(noLender)}
          />
          No aplica
        </label>
      </div>
      {yes && (
        <>
          <p className="text-sm text-sb-text-muted">
            Marcá una o varias financieras.
          </p>
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-3">
            {lenders.map((name) => {
              const checked = selected.includes(name);
              return (
                <label key={name} className={tile(checked)}>
                  <input
                    type="checkbox"
                    className={control}
                    checked={checked}
                    onChange={() =>
                      onChange(
                        lenders
                          .filter((x) =>
                            x === name ? !checked : selected.includes(x),
                          )
                          .join(", "),
                      )
                    }
                  />
                  {name}
                </label>
              );
            })}
          </div>
          {!selected.length && (
            <p className="text-xs text-(--sb-warning-text)" role="status">
              Seleccioná al menos una financiera para guardar.
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}

export function DealLenders({
  initial,
  status,
}: {
  initial: string | null;
  status: string | null;
}) {
  const [value, setValue] = useState<string | undefined>(initial ?? undefined);
  return (
    <>
      <LenderPicker value={value} onChange={setValue} />
      {value !== undefined && (
        <input type="hidden" name="lender" value={value} />
      )}
      {value !== noLender && (
        <label>
          Seguimiento financiero
          <select name="financeStatus" defaultValue={status ?? ""}>
            <option value="">Sin iniciar</option>
            {financeStates.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
