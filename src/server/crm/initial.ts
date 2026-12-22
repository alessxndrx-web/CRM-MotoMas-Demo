import {noLender} from "@/server/crm/lenders"
import type {Customer, Prisma} from "@prisma/client"
import {generateCrmCode} from "@/server/crm/codes"
import {cleanExtras,type Extra} from "@/server/crm/commercial"

export async function initialFile(tx:Prisma.TransactionClient, customer:Customer,actorUserId:string,
 input:Extra={},leadId?:string,backfill=false){
 const customerId=customer.id
 const branchId=customer.branchId
 const sellerId=customer.assignedSellerId
 const fresh=await tx.customer.findUniqueOrThrow({where:{id:customerId}})
 if(fresh.archivedAt || fresh.updatedAt.getTime()!==customer.updatedAt.getTime()) throw Error("STALE_CUSTOMER")
 if(await tx.customerFile.findFirst({where:{customerId},select:{id:true}}))return null
 const {motorcycleInterest,lender,financeNote,notes}=cleanExtras(input)
 const file=await tx.customerFile.create({data:{customerId,branchId,sellerId,leadId,createdById:backfill?null:actorUserId,
   initialFor:customerId,fileNumber:generateCrmCode("EXP"),motorcycleInterest,lender,financeNote,notes,
   financeStatus:lender!==noLender&&(lender||financeNote)?"Por contactar":null,commercialEditorId:actorUserId}})
 if(!backfill)await tx.activity.create({data:{customerId,branchId,customerFileId:file.id,
   userId:sellerId??actorUserId,type:"SEGUIMIENTO",description:"Primer contacto",scheduledAt:new Date()}})
 await tx.userAuditLog.create({data:{actorUserId,targetType:"Customer",targetId:customerId,
   action:backfill?"INITIAL_FILE_BACKFILLED":"CUSTOMER_REGISTERED",description:"Expediente inicial "+file.id}})
 return file
}
