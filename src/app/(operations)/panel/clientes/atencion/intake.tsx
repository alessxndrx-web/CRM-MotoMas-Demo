"use client"
import {useState,useTransition} from "react"
import {useRouter} from "next/navigation"
import {convertLeadToCustomerAction,createCustomerAction} from "@/server/crm/actions"
export function Intake({lead,message,branches=[]}:{lead?:string;message?:{id:string;phone:string};branches?:{code:string;name:string}[]}){
 const [error,set]=useState("")
 const [pending,start]=useTransition()
 const router=useRouter()
 return <form className="flex flex-wrap items-center gap-2" onSubmit={e=>{
 e.preventDefault()
 const data=new FormData(e.currentTarget)
 start(async()=>{
 const r=lead?await convertLeadToCustomerAction({leadId:lead,intake:true}):await createCustomerAction({messageId:message?.id,nombre:String(data.get("name")),telefono:message?.phone??"",branchCode:String(data.get("branch"))})
 if(r.ok)router.push("/panel/clientes/"+r.customerId)
 else set("No se abrió la ficha. Revisa los datos o solicita revisión de coincidencias.")
 })
 }}>
 {message&&<><input required aria-label="Nombre" name="name" placeholder="Nombre completo" className="rounded border p-2"/><select required name="branch" aria-label="Sucursal"><option value="">Sucursal</option>{branches.map(b=><option key={b.code} value={b.code}>{b.name}</option>)}</select></>}
 <button disabled={pending} className="rounded-lg border px-3 py-2">{lead?"Atender en Clientes":"Registrar y vincular"}</button><span role="alert">{error}</span></form>
}
