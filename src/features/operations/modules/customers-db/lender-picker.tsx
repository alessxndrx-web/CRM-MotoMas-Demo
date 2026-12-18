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
    "grid grid-cols-[1rem_minmax(0,1fr)] items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium cursor-pointer " +
    (active
      ? "bg-emerald-50 border-emerald-600 text-emerald-900"
      : "bg-white border-slate-200 text-slate-700");
  return (
    <fieldset
      disabled={disabled}
      className="col-span-full min-w-0 rounded-xl border border-slate-200 bg-white p-4"
    >
      <legend className="px-1 text-sm font-semibold text-slate-800">
        ¿Aplica a financiamiento?
        {required && <span className="text-orange-600"> *</span>}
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
            className="size-4 accent-emerald-700"
            type="radio"
            name={group}
            checked={yes}
            onChange={() => onChange("")}
          />
          Sí aplica
        </label>
        <label className={tile(value === noLender)}>
          <input
            className="size-4 accent-emerald-700"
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
          <p className="my-3 text-sm text-slate-600">
            Marcá una o varias financieras.
          </p>
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-3">
            {lenders.map((name) => {
              const checked = selected.includes(name);
              return (
                <label key={name} className={tile(checked)}>
                  <input
                    type="checkbox"
                    className="size-4 accent-emerald-700"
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
            <p className="mt-2 text-xs text-amber-800" role="status">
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
