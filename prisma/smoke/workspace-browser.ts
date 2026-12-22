import {chromium} from "@playwright/test"
import {getPrisma} from "@/server/db/prisma"
import {createSessionToken,SESSION_COOKIE_NAME} from "@/server/auth/session"
import assert from "node:assert/strict"
import {spawn} from "node:child_process"
if(process.env.DATABASE_URL!=="postgresql://crm@127.0.0.1:55689/crmtest")throw Error("Test DB only")
delete process.env.WHATSAPP_SEND_ENABLED
const root="http://127.0.0.1:56341"
const server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","56341"],{stdio:"inherit",windowsHide:true})
const db=getPrisma()
try{
const tag=crypto.randomUUID().slice(0,7)
const a=await db.branch.create({data:{code:tag,name:tag}})
const u=await db.user.create({data:{name:tag,email:tag+"@example.invalid",passwordHash:"disabled",role:"VENDEDOR",branchId:a.id}})
const token=await createSessionToken({uid:u.id,name:u.name,email:u.email,role:"Vendedor",roleEnum:"VENDEDOR",branchId:a.code as never,branchName:a.name})
const browser=await chromium.launch({...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:"chrome"},headless:true})
try{
 const page=await browser.newPage({viewport:{width:1360,height:900}})
 await page.context().addCookies([{name:SESSION_COOKIE_NAME,value:token,url:root}])
 page.setDefaultTimeout(12000)
 for(let i=0;i<40;i++){
  try{if((await fetch(root+"/login")).ok)break}catch(e){if(i===39)throw e}
  await new Promise(resolve=>setTimeout(resolve,250))
 }
 await page.goto(root+"/panel/clientes",{waitUntil:"networkidle"})
 console.log("Ruta",new URL(page.url()).pathname)
 await page.getByRole("button",{name:"Registrar cliente",exact:true}).first().click()
 const start=Date.now()
 await page.locator('input[autocomplete="name"]').first().fill(tag)
 await page.locator('input[autocomplete="tel"]').first().fill("7"+String(Math.floor(1000000+Math.random()*8999999)))
 const save=page.getByRole("button",{name:"Guardar cliente",exact:true})
 assert(await save.isDisabled())
 await page.getByRole("radio",{name:"No aplica"}).check()
 assert(await save.isEnabled())
 await page.getByRole("radio",{name:"Sí aplica"}).check()
 assert(await save.isDisabled())
 for(const option of ["Credex","CrediFacil","Instacredit","Kuvica","Unicomer","IMG","Lafise","Mi credito","Flexi"]){
  assert(await page.getByRole("checkbox",{name:option,exact:true}).isVisible())
 }
 await page.getByRole("checkbox",{name:"Flexi",exact:true}).check()
 await page.getByRole("checkbox",{name:"Credex",exact:true}).check()
 await save.click()
 await page.getByText("Atención comercial",{exact:true}).waitFor()
 console.log("PASS browser registration ms",Date.now()-start)
 const expediente=page.locator("article").filter({has:page.getByRole("link",{name:"Abrir expediente"})}).first()
 await expediente.getByText("Credex, Flexi",{exact:true}).waitFor()
 await expediente.getByText("Editar negociación",{exact:true}).click()
 assert(await page.getByRole("checkbox",{name:"Flexi",exact:true}).isChecked())
 assert(await page.getByRole("checkbox",{name:"Credex",exact:true}).isChecked())
 await page.getByRole("radio",{name:"No aplica"}).check()
 await page.getByRole("button",{name:"Guardar negociación"}).click()
 await expediente.getByText("No aplica",{exact:true}).first().waitFor()
 await page.reload()
 await expediente.getByText("No aplica",{exact:true}).first().waitFor()
 const file=await db.customerFile.findFirstOrThrow({where:{branchId:a.id}})
 assert.equal(file.lender,"No aplica")
 assert.equal(file.financeStatus,null)
 console.log("PASS nueve financieras, selección múltiple, edición y No aplica")
 await page.getByText("Editar datos del cliente",{exact:true}).click()
 await page.locator('input[name="address"]').fill("Ensayo")
 await page.getByText("Agendar seguimiento",{exact:true}).click()
 assert.equal(await page.locator('input[name="address"]').inputValue(),"Ensayo")
 await page.getByRole("button",{name:"Guardar perfil"}).click()
 await page.getByText("Guardado",{exact:true}).first().waitFor()
 await page.reload()
 await page.getByText("Atención comercial",{exact:true}).waitFor()
 assert.equal(await page.locator('input[name="address"]').inputValue(),"Ensayo")
 await page.locator('a[href^="/panel/expedientes?expediente="]').first().click()
 await page.getByText("Ficha del cliente · "+tag,{exact:true}).waitFor()
 await page.goto(root+"/panel/leads")
 await page.waitForURL(url=>url.pathname==="/panel/clientes/atencion")
 assert.equal(new URL(page.url()).pathname,"/panel/clientes/atencion")
 console.log("PASS expediente y redirección de captaciones")
 await page.setViewportSize({width:390,height:844})
 await page.goto(root+"/panel/clientes/atencion")
 await page.locator("a[href$=\"#chat\"]").getByText(tag,{exact:true}).first().waitFor()
 console.log("PASS persistencia y bandeja móvil")
}finally{await browser.close()}
}finally{server.kill();await db.$disconnect()}
