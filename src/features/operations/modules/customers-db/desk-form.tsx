"use client"
import {useState,useTransition,type ReactNode} from "react"
import {useRouter} from "next/navigation"
import {saveDesk} from "@/server/crm/desk"
import {sendWhatsAppMessage,sendWhatsAppTemplateMessage} from "@/server/whatsapp/actions"

export function DeskForm({id,version,kind,label,children,chat}:{id:string;version:string;kind:string;label:string;children:ReactNode;chat?:{phone:string;version:number;line:string}}){
 const [notice,set]=useState("")
 const [busy,start]=useTransition()
 const router=useRouter()
 return <form className="grid gap-3 py-3 [&_input]:rounded-lg [&_input]:border [&_input]:p-2 [&_select]:rounded-lg [&_select]:border [&_select]:p-2 [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:p-2 [&_label]:grid [&_label]:gap-1" onSubmit={e=>{
  e.preventDefault()
  const form=e.currentTarget,d=new FormData(form)
  d.set("version",version)
  set("")
  start(async()=>{
   try{
    if(chat){
     const input={...chat,customerId:id}
     const templateName=String(d.get("template")||"")
     const r=templateName?await sendWhatsAppTemplateMessage({...input,templateName}):await sendWhatsAppMessage({...input,body:String(d.get("body")||"")})
     if(!r.ok){set(r.error);router.refresh();return}
    }else{
     const error=await saveDesk(id,kind,d)
     if(error){set(error);return}
    }
    if(chat||kind==="task"||kind==="review")form.reset()
    set(chat?"Envío aceptado":"Guardado")
    router.refresh()
   }catch{set("Confirma el resultado antes de volver a intentar.")}
  })
 }}>
 <fieldset disabled={busy} className="grid min-w-0 gap-3">{children}</fieldset>
 <button disabled={busy} className="justify-self-start rounded-lg bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-50">{busy?"Procesando…":label}</button>
 <span role="status">{notice}</span></form>
}
