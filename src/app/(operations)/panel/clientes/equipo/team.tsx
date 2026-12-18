"use client"
import {useState,useTransition} from "react"
import {userRoleEnums,roleEnumToSpanish} from "@/server/auth/roles"
import {planTeam} from "@/server/crm/team"
type Branch={id:string;name:string}
type Member=Branch&{role:string;branchId:string|null;department:string|null;isActive:boolean;commercialBranches:{id:string}[]}
export function Team({users,branches}:{users:Member[];branches:Branch[]}){
 const [id,select]=useState("")
 const u=users.find(x=>x.id===id)
 const [result,set]=useState<Awaited<ReturnType<typeof planTeam>>>()
 const [busy,start]=useTransition()
 const [excluded,exclude]=useState<string[]>([])
 return <div className="grid max-w-3xl gap-4 rounded-xl border p-5 [&_label]:block [&_select]:rounded [&_select]:border [&_select]:p-2 [&_input]:border [&_input]:p-2">
 <label>Persona <select value={id} onChange={e=>{select(e.target.value);set(undefined);exclude([])}} disabled={busy}><option value="">Selecciona una cuenta</option>{users.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
 {u&&<form key={id} onSubmit={e=>{
  e.preventDefault()
  const d=new FormData(e.currentTarget)
  for(const key of excluded)d.append("exclude",key)
  const token=(e.nativeEvent as SubmitEvent).submitter?.id==="apply"?result?.token:""
  start(async()=>set(await planTeam(d,token)))
 }}><fieldset disabled={busy} className="grid gap-3">
 <input type="hidden" name="id" value={id}/>
 <label>Nombre <input required name="name" defaultValue={u.name}/></label>
 <label>Departamento <input name="department" defaultValue={u.department??""}/></label>
 <label>Rol <select name="role" defaultValue={u.role}>{userRoleEnums.map(r=><option key={r} value={r}>{roleEnumToSpanish[r]}</option>)}</select></label>
 <label><input name="active" type="checkbox" defaultChecked={u.isActive}/> Cuenta activa</label>
 <p>Origen · {branches.find(b=>b.id===u.branchId)?.name??"Sin sede"}</p>
 <label>Destino <select name="branch" defaultValue={u.branchId??""}><option value="">Sin sede</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
 <details><summary>Sucursales habilitadas para Call Center</summary>{branches.map(b=><label key={b.id}><input type="checkbox" name="grants" value={b.id} defaultChecked={u.commercialBranches.some(g=>g.id===b.id)}/> {b.name}</label>)}</details>
 <label><input type="checkbox" name="move" defaultChecked/> Llevar cartera activa al cambiar de sede</label>
 <label>Motivo <input name="reason" required minLength={5}/></label>
 <button className="rounded-lg border p-2">Calcular vista previa</button>
 <p role="status">{busy?"Verificando…":result?.error??result?.done}</p>
 {result?.rows&&<><p>{result.rows.length} clientes · {result.conversations} atenciones · {result.unlinked} contactos sin vincular excluidos</p>
 {result.rows.map(r=><label key={r.id}><input type="checkbox" checked={excluded.includes(r.id)} onChange={e=>exclude(e.target.checked?[...excluded,r.id]:excluded.filter(x=>x!==r.id))}/> Excluir · {r.name} · {r.status} · {r.files} expedientes · {r.tasks} tareas · {r.leads} oportunidades</label>)}
 <p>Los excluidos conservan su asignación y sede. Recalcula después de cambiar la selección.</p>
 <button id="apply" className="rounded-lg bg-slate-900 p-3 text-white">Confirmar cambios</button></>}
 </fieldset></form>}</div>
}
