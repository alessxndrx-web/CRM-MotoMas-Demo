"use server"
import {noLender,validLenders} from "@/server/crm/lenders"
import {cookies} from "next/headers"
import {revalidatePath} from "next/cache"
import {getCurrentUserSession} from "@/server/auth/context"
import {canOperateCrm,getCrmScopeForUser} from "@/server/auth/access"
import {getPrisma} from "@/server/db/prisma"
import {customerScopeFilter} from "@/server/crm/queries"
import {formatId,validId,financeStates,stages} from "@/server/crm/commercial"
import { normalizeCedula, normalizePhone, phoneMatchKeys, sanitizeText } from "@/server/crm/shared"
import {lockIdentity} from "@/server/crm/identity"
import { personalActivity, personalFile } from "@/server/crm/scope";

export async function switchBranch(data:FormData){
 const s=await getCurrentUserSession()
 const code=String(data.get("branch"))
 if(s?.roleEnum!=="CALL_CENTER" || !await getPrisma().branch.count({where:{code,isActive:true,operators:{some:{id:s.uid,isActive:true}}}}))throw Error("Sucursal no autorizada")
 ;(await cookies()).set("crm_branch",code,{httpOnly:true,sameSite:"lax",path:"/"})
 revalidatePath("/panel","layout")
}

export async function saveDesk(id:string,kind:string,data:FormData){
 const s=await getCurrentUserSession()
 if(!s||!canOperateCrm(s.roleEnum))return "Sin permiso."
 const crmScope=getCrmScopeForUser(s.roleEnum,s.branchId,s.uid)
 const scope=await customerScopeFilter(crmScope)
 if(!scope)return "Sin sucursal autorizada."
 const field=(k:string)=>String(data.get(k)??"").trim()
 if([...data.values()].some(v=>typeof v!=="string"||v.length>1000))return "Máximo 1000 caracteres por campo."
 const actorUserId=s.uid
 const supervisor=["ADMIN","GERENTE"].includes(s.roleEnum)
 const db=getPrisma()
 try{
 const result=await db.$transaction(async tx=>{
  const c=await tx.customer.findFirst({where:{AND:[scope,{id,archivedAt:null}]}})
  if(!c||c.updatedAt.toISOString()!==field("version"))return "La ficha cambió. Actualiza antes de guardar."
  const where={id,updatedAt:c.updatedAt}
  let description=kind
  if(kind==="profile"){
   const cedula=formatId(field("cedula"))
   const key=normalizeCedula(cedula)
   const changedId=data.has("cedula")&&key!==(c.cedulaNormalized??normalizeCedula(c.cedula??""))
   if(changedId){
    if(c.cedula||c.foreignId||!validId(cedula))return "Revisa el formato o solicita corrección a Gerencia."
   }
   const email=field("email")
   if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return "Revisa el correo."
   const name = s.roleEnum === "VENDEDOR" && data.has("name") ? sanitizeText(field("name")) : c.name
   const currentPhone = normalizePhone(c.phone)
   const phone = s.roleEnum === "VENDEDOR" && data.has("phone") ? normalizePhone(field("phone")) : currentPhone
   const changedName = name !== c.name
   const changedPhone = phone !== currentPhone
   if (changedName && (!name || name.length > 160)) return "Completa el nombre del cliente con hasta 160 caracteres."
   if (changedPhone && (!/^[+\d().\s-]+$/.test(field("phone")) || !/^\d{8,15}$/.test(phone))) {
    return "Ingresa un teléfono válido de 8 a 15 dígitos."
   }
   if (changedPhone || changedId) await lockIdentity(tx, { phone, cedula: changedId ? key : c.cedulaNormalized })
   if (changedId && await tx.customer.count({where:{cedulaNormalized:key,id:{not:id}}})) return "Coincidencia de identidad. Solicita revisión."
   if (changedPhone) {
    const keys = phoneMatchKeys(phone)
    const [customerMatch, unrelatedLead] = await Promise.all([
     tx.customer.findFirst({ where: { id: { not: id }, phoneNormalized: { in: keys } }, select: { id: true } }),
     tx.lead.findFirst({
      where: { phone: { in: keys }, OR: [{ customerId: null }, { customerId: { not: id } }] },
      select: { id: true },
     }),
    ])
    if (customerMatch || unrelatedLead) return "El teléfono requiere revisión antes de guardarlo."
   }
   const address = field("address") || null
   await tx.customer.update({where,data:{
    address, email: email || null,
    ...(changedId ? { cedula, cedulaNormalized: key } : {}),
    ...(changedName ? { name } : {}),
    ...(changedPhone ? { phone, phoneNormalized: phone, deskVersion: { increment: 1 } } : {}),
   }})
   description = JSON.stringify({ changedFields: [
    ...(changedName ? ["name"] : []), ...(changedPhone ? ["phone"] : []),
    ...(changedId ? ["cedula"] : []), ...((email || null) !== c.email ? ["email"] : []),
    ...(address !== c.address ? ["address"] : []),
   ] })
  }else if(kind==="deal"){
   if(!stages.includes(field("stage"))||!["",...financeStates].includes(field("financeStatus")))return "Estado inválido."
   const f=await tx.customerFile.findFirst({where:{
    ...(crmScope.level==="personal"?personalFile(crmScope):{}),
    id:field("file"),customerId:id,branchId:c.branchId,status:{in:["ABIERTO","EN_PROCESO"]},
   }})
   if(!f||field("fileVersion")!==f.updatedAt.toISOString())return "Expediente actualizado o cerrado."
   const lender=data.has("lender")?String(data.get("lender")):f.lender
   if(lender!==f.lender&&!validLenders(lender))return "Elegí al menos una financiera o marcá No aplica."
   const financeStatus=lender===noLender?null:field("financeStatus")||null
   await tx.customerFile.update({where:{id:f.id,updatedAt:f.updatedAt},data:{
    commercialStage:field("stage"),lender,financeNote:field("financeNote")||null,financeStatus,
    motorcycleInterest:field("motorcycleInterest")||null,commercialEditorId:actorUserId,
    ...(data.has("notes") ? { notes: field("notes") || null } : {}),
   }})
   description=JSON.stringify({file:f.id,from:f.commercialStage,to:field("stage"),financeChanged:lender!==f.lender})
  }else if(kind==="task"){
   const scheduledAt=new Date(field("when")+"-06:00")
   if(!Number.isFinite(+scheduledAt)||!field("text"))return "Indica fecha y motivo."
   const priority=field("priority")
   if(priority!=="ALTA"&&priority!=="MEDIA"&&priority!=="BAJA")return "Prioridad inválida."
   const userId=field("owner")==="seller"?c.assignedSellerId:actorUserId
   if(!userId)return "Falta el vendedor."
   const task={customerId:id,branchId:c.branchId,userId,type:"SEGUIMIENTO" as const,priority:priority as "ALTA"|"MEDIA"|"BAJA",scheduledAt,description:field("text")}
   if(await tx.activity.count({where:{...task,status:"PENDIENTE"}}))return "El seguimiento ya existe."
   await tx.activity.create({data:task})
  }else if(kind==="finish"){
   if(!field("result"))return "Indica el resultado."
   const task=await tx.activity.findFirst({where:{
    ...(crmScope.level === "personal" && crmScope.createdOnly ? personalActivity(crmScope) : {}),
    id:field("task"),customerId:id,branchId:c.branchId,status:"PENDIENTE",type:"SEGUIMIENTO",...supervisor?{}:{userId:actorUserId},
   }})
   if(!task||task.updatedAt.toISOString()!==field("taskVersion"))return "El seguimiento cambió o ya se completó."
   await tx.activity.update({where:{id:task.id,updatedAt:task.updatedAt},data:{status:"COMPLETADA",completedAt:new Date(),result:field("result")}})
   description=task.id
  }else if(kind==="review"){
   if(!supervisor||!c.deskOwnerId||!field("text")||!["Queja","Evaluación","Recomendación"].includes(field("type")))return "Revisa el responsable y los permisos."
   await tx.deskReview.create({data:{customerId:id,operatorId:c.deskOwnerId,authorId:actorUserId,body:field("text"),kind:field("type")}})
  }else if(kind==="owner"){
   const owner=field("owner")
   if(!supervisor&&c.deskOwnerId!==actorUserId&&(c.deskOwnerId||owner!==actorUserId))return "Solo puedes tomar conversaciones libres o transferir las tuyas."
   if(owner&&!await tx.user.count({where:{id:owner,isActive:true,OR:[{role:"CALL_CENTER",commercialBranches:{some:{id:c.branchId}}},{branchId:c.branchId,role:{in:["VENDEDOR","LIDER_VENTAS","GERENTE"]}},{role:"ADMIN"}]}}))return "Responsable no autorizado."
   const priority=field("priority")
   if(priority!=="ALTA"&&priority!=="MEDIA"&&priority!=="BAJA")return "Prioridad inválida."
   await tx.customer.update({where,data:{deskOwnerId:owner||null,deskPriority:priority,deskClosed:field("closed")==="on",deskVersion:{increment:1}}})
   description=JSON.stringify({from:c.deskOwnerId,to:owner,priority,closed:field("closed")==="on"})
  }else return "Operación desconocida."
  await tx.userAuditLog.create({data:{actorUserId,targetType:"Customer",targetId:id,action:"DESK_"+kind.toUpperCase(),description}})
  return ""
 },{isolationLevel:"Serializable"})
 if(!result){
  revalidatePath("/panel/clientes","layout")
  if(kind==="deal"||kind==="profile")revalidatePath("/panel/expedientes")
 }
 return result
 }catch{return "No se guardó. Revisa si hubo cambios simultáneos."}
}
