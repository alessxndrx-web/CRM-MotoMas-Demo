"use client"
import {useState,useTransition} from "react"
import {configureLine} from "@/server/whatsapp/actions"
type Line={id:string;label:string;branchId:string|null;enabled:boolean;updatedAt:Date}
export function Lines({branches,lines}:{branches:{id:string;name:string}[];lines:Line[]}){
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
 <label><input type="checkbox" name="enabled" defaultChecked={l?.enabled}/> Visible</label>
 <button className="rounded border p-2" disabled={busy}>{l?"Actualizar":"Registrar línea"}</button></form>
 }
 return <details className="rounded-xl border p-4"><summary>WhatsApp Business · líneas autorizadas</summary>
 <p>La primera línea registrada sustituye la configuración implícita del servidor. La visibilidad permite consultar mensajes. Los envíos requieren activación y credenciales externas.</p>
 {lines.map(form)}{form()}<p role="status">{status}</p></details>
}
