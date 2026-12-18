import {getPrisma} from "@/server/db/prisma"
import {initialFile} from "@/server/crm/initial"

export async function backfill(actorUserId:string,mode:"preview"|"rehearse"|"apply"="preview",branchId?:string){
 const rollback=new Error("REHEARSAL")
 const report={customers:0,files:0,sales:0,linked:0,unlinked:0,messages:0,duplicates:0,missing:0,created:0,rolledBack:false}
 try{
 await getPrisma().$transaction(async tx=>{
  await tx.user.findFirstOrThrow({where:{id:actorUserId,isActive:true,role:"ADMIN"}})
  const where={branchId,archivedAt:null}
  const before=async()=>({
   customers:await tx.customer.count({where}),
   files:await tx.customerFile.count({where:{branchId}}),
   sales:await tx.sale.count({where:{branchId}}),
   linked:await tx.lead.count({where:{branchId,customerId:{not:null}}}),
   unlinked:await tx.lead.count({where:{branchId,customerId:null}}),
   messages:await tx.whatsAppMessage.count()
  })
  Object.assign(report,await before())
  const ids=await tx.customer.groupBy({by:["cedulaNormalized"],where:{...where,cedulaNormalized:{not:null}},_count:true})
  report.duplicates=ids.filter(g=>g._count>1).length
  const missing={...where,customerFiles:{none:{}}}
  report.missing=await tx.customer.count({where:missing})
  if(mode==="preview")return
  const rows=await tx.customer.findMany({where:missing,orderBy:{id:"asc"},take:100})
  for(const c of rows){
   if(await initialFile(tx,c,actorUserId,{},undefined,true))report.created++
  }
  const after=await before()
  if(after.files!==report.files+report.created||after.customers!==report.customers||
    after.sales!==report.sales||after.messages!==report.messages||after.linked!==report.linked||
    after.unlinked!==report.unlinked||await tx.customer.count({where:missing})!==report.missing-report.created)throw Error("RECONCILIATION")
  if(mode==="rehearse")throw rollback
  await tx.userAuditLog.create({data:{actorUserId,action:"BACKFILL",targetType:"CustomerFile",description:JSON.stringify(report)}})
 },{isolationLevel:"Serializable",timeout:60000})
 }catch(e){if(e!==rollback)throw e;report.rolledBack=true}
 return report
}
