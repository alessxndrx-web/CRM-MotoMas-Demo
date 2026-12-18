import {backfill} from "@/server/crm/backfill"
import {getPrisma} from "@/server/db/prisma"
const mode=process.argv[2]??"preview"
if(mode!=="preview"&&mode!=="apply"&&mode!=="rehearse")throw Error("preview | rehearse | apply")
if(!process.env.CRM_ADMIN_ID)throw Error("Falta CRM_ADMIN_ID")
if(mode!=="preview"&&!["localhost","127.0.0.1"].includes(new URL(process.env.DATABASE_URL??"").hostname))throw Error("Solo entorno local")
try{console.log(await backfill(process.env.CRM_ADMIN_ID,mode,process.env.CRM_BRANCH_ID))}
finally{await getPrisma().$disconnect()}
