import {requireRole} from "@/server/auth/context"
import {getPrisma} from "@/server/db/prisma"
import {Lines} from "./lines"
import {Team} from "./team"
export default async function Page(){
 const s=await requireRole(["ADMIN"])
 const db=getPrisma()
 const users=await db.user.findMany({where:{id:{not:s.uid}},orderBy:{name:"asc"},select:{id:true,name:true,department:true,branchId:true,role:true,isActive:true,commercialBranches:{select:{id:true}}}})
 const branches=await db.branch.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:"asc"}})
 const log=await db.userAuditLog.findMany({where:{action:"TEAM_CHANGED"},take:30,orderBy:{createdAt:"desc"},include:{actor:{select:{name:true}}}})
 return <section className="space-y-4"><h1 className="text-2xl font-bold">Equipo y traslados</h1>
 <Team users={users} branches={branches}/>
 <Lines branches={branches} lines={await db.messagingLine.findMany({orderBy:{label:"asc"}})}/>
 <h2>Últimos cambios</h2>{log.map(l=><p key={l.id}>{l.createdAt.toLocaleString("es-NI")} · {l.actor?.name??"Sistema"} → {users.find(u=>u.id===l.targetId)?.name??"Usuario"} · {JSON.parse(l.description??"{}").change?.reason}</p>)}</section>
}
