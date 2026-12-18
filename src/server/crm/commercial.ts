export const stages = ["Nuevo","Contactado","Interesado","En seguimiento","En financiamiento","En negociación","Venta concretada","No interesado","Archivado"]
export const financeStates = ["Por contactar","Consultada","Esperando respuesta","Cerrada"]
export const extras = {
  address:"Dirección", motorcycleInterest:"Motocicleta de interés", lender:"Financiera",
  financeNote:"Detalle del financiamiento", notes:"Observaciones"
}
export type Extra = Partial<Record<keyof typeof extras,string>>
export function formatId(raw:string){
 return raw.trim().toUpperCase().replace(/^(\d{3})-?(\d{6})-?(\d{4}[A-Z])$/,"$1-$2-$3")
}
export function validId(raw:string){
 return !raw.trim() || /^\d{3}-\d{6}-\d{4}[A-Z]$/.test(formatId(raw))
}
export function cleanExtras(input:Extra){
 return Object.fromEntries((Object.keys(extras) as (keyof Extra)[]).map(k=>{
  const value=input[k]?.trim() || null
  if(value && value.length>500) throw new Error("FIELD_LENGTH")
  return [k,value]
 })) as Record<keyof Extra,string|null>
}
