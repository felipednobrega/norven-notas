import {launchBrowser,ready} from './library-ui.mjs'
import {spawn} from 'node:child_process'
import {mkdtemp,rm,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const data=await mkdtemp(join(tmpdir(),'norven-capture-'))
const server=spawn(process.execPath,['server/index.js','--production'],{env:{...process.env,ELO_DATA_DIR:data,ELO_SYNC_HOST:'',PORT:'0'},stdio:['ignore','pipe','inherit']})
let browser
try{
 const origin=await ready(server)
 browser=await launchBrowser()
 const page=await browser.newPage()
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(4500)
 await mkdir('test-results',{recursive:true})
 await page.setViewport({width:375,height:812})
 const {id}=await (await fetch(origin+'/api/notebooks',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Rascunhos'})})).json()
 await page.goto(origin)
 await page.waitForSelector('.elo-card')
 const shot=name=>page.screenshot({path:'test-results/'+name+'.png'})
 const click=s=>page.locator(s).click()
 await click('.elo-drawer-toggle')
 await page.waitForSelector('.elo-sidebar.opened')
 await click('.elo-fold')
 assert.equal(await page.$eval('.elo-fold',b=>b.ariaExpanded),'false')
 await click('.elo-fold')
 await shot('quick-menu')
 await click('[title="Rascunhos"]')
 await page.waitForSelector('.nv-quick.welcome')
 await shot('quick-empty')
 await page.type('.nv-entry textarea','Primeira ideia')
 await click('.nv-save')
 await page.waitForSelector('.elo-card')
 const saved=await (await fetch(origin+'/api/notes?notebook='+id)).json()
 assert.equal(saved.notes[0].title,'Primeira ideia')
 await click('.elo-drawer-toggle')
 await page.keyboard.press('Escape')
 await page.waitForSelector('.elo-sidebar.opened',{hidden:true})
 await click('.elo-drawer-toggle')
 await click('[data-view=all]')
 await page.waitForFunction(()=>document.querySelectorAll('.elo-card').length>1)
 await page.type('.nv-entry textarea','Planejamento\nRevisar o relatório')
 await page.keyboard.down('Control');await page.keyboard.press('Enter');await page.keyboard.up('Control')
 await page.waitForFunction(()=>document.body.innerText.includes('Planejamento'))
 const notes=async()=> (await (await fetch(origin+'/api/notes')).json()).notes
 const n=(await notes()).find(n=>n.title==='Planejamento')
 assert.equal(n.content,'Revisar o relatório')
 assert.equal(n.notebook_id,'personal')
 await click('.nv-entry textarea')
 await click('.nv-actions button:nth-child(2)')
 await page.type('.nv-entry textarea','Comprar café\nEnviar proposta')
 await click('.nv-save')
 await page.waitForFunction(()=>document.body.innerText.includes('Enviar proposta'))
 assert.equal(JSON.parse((await notes()).find(n=>n.kind==='checklist' && n.content.includes('Enviar proposta')).content).length,2)
 for(const width of [320,390,768,1280]){
  await page.setViewport({width,height:800})
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  if(width===390||width===1280)await shot('quick-'+width)
 }
 await click('.elo-profile'); await click('[data-section="general"]');
 await page.waitForSelector('.nv-density select')
 await page.select('.nv-density select','expanded')
 await click('.modal>header button')
 await page.reload()
 await page.waitForSelector('.elo-grid[data-density=expanded] .elo-card')
 for(const mode of ['compact','normal','expanded']){
   await page.setViewport({width:1024,height:768})
   await click('.elo-profile'); await click('[data-section="general"]');
   await page.waitForSelector('.nv-density select')
   await page.select('.nv-density select',mode)
   await click('.modal>header button')
   await page.waitForSelector('.elo-grid[data-density='+mode+'] .elo-card')
   for(const [width,height] of [[320,568],[390,844],[844,390],[768,1024],[1024,768],[1180,820]]){
     await page.setViewport({width,height})
     for(const view of ['Lista','Grade']){
       await click('.elo-switch [aria-label="'+view+'"]')
       assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
         [...document.querySelectorAll('.elo-card')].every(e=>e.scrollWidth<=e.clientWidth+2)))
     }
   }
 }
 assert.deepEqual(errors,[])
 console.log('Notas rápidas, listas, menu e quatro larguras OK')
}finally{
 await browser?.close()
 if(server.exitCode===null){const end=once(server,'exit');server.kill();await end}
 await rm(data,{recursive:true,force:true})
}
