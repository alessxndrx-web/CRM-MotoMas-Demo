"use client"
import {useState,useTransition} from "react"
import {configureLine} from "@/server/whatsapp/actions"
import {Card} from "@/components/ui/card"
type Line={id:string;label:string;branchId:string|null;intakeSellerId:string|null;enabled:boolean;updatedAt:Date}
export function Lines({branches,lines,sellers}:{branches:{id:string;name:string}[];lines:Line[];sellers:{id:string;name:string;branchId:string|null}[]}){
 const [status,set]=useState("")
 const [busy,start]=useTransition()
 function form(l?:Line){
 return <form className="flex flex-wrap items-center gap-3 py-3" key={l?.id??"new"} onSubmit={e=>{
 e.preventDefault()
 const f=e.currentTarget,data=new FormData(f)
 start(async()=>{const error=await configureLine(data);set(error||"Configuración guardada");if(!error&&!l)f.reset()})
 }}>
 <input name="version" type="hidden" value={l?.updatedAt.toISOString()??""}/>
 <input required readOnly={!!l} defaultValue={l?.id} name="id" placeholder="Phone number ID de Meta" aria-label="ID de línea" className="rounded border p-2"/>
 <input required defaultValue={l?.label} name="label" maxLength={64} placeholder="Nombre de línea" aria-label="Nombre de línea" className="rounded border p-2"/>
 <select name="branch" defaultValue={l?.branchId??""} aria-label="Sede autorizada"><option value="">Central compartida</option>{branches.map(b=><option value={b.id} key={b.id}>{b.name}</option>)}</select>
 <select name="intakeSeller" defaultValue={l?.intakeSellerId??""} aria-label="Vendedor para captaciones de esta línea">
 <option value="">Sin vendedor para captaciones</option>
 {l?.intakeSellerId && !sellers.some(seller=>seller.id===l.intakeSellerId) && <option value={l.intakeSellerId}>Responsable inactivo</option>}
 {sellers.map(seller=><option key={seller.id} value={seller.id}>{seller.name} · {branches.find(branch=>branch.id===seller.branchId)?.name}</option>)}
 </select>
 <label><input type="checkbox" name="enabled" defaultChecked={l?.enabled}/> Visible</label>
 <button className="rounded border p-2" disabled={busy}>{l?"Actualizar":"Registrar línea"}</button></form>
 }
 return <Card className="p-5 sm:p-6"><details className="[&_input]:border-sb-field [&_input]:bg-sb-surface [&_select]:rounded-lg [&_select]:border [&_select]:border-sb-field [&_select]:bg-sb-surface [&_select]:p-2">
 <summary className="cursor-pointer text-lg font-semibold text-sb-text">WhatsApp Business · líneas autorizadas</summary>
 <p className="my-3 text-sm text-sb-text-muted">La visibilidad permite consultar mensajes de la línea. Para enviar, las credenciales de WhatsApp Business deben estar activas.</p>
 <p className="my-3 text-sm text-sb-text-muted">El vendedor de captaciones recibe los registros nuevos confirmados desde esta línea. Para asignarlo, elige su sucursal.</p>
 {lines.map(form)}{form()}<p role="status">{status}</p></details></Card>
}
