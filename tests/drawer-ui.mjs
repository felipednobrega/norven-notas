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
 page.setDefaultTimeout(9500)
 await mkdir('test-results',{recursive:true})
 await page.setViewport({width:375,height:812})

 const tap=s=>page.locator(s).click()
 const wait=ms=>new Promise(r=>setTimeout(r,ms))
 const size=async(width,height)=>{
   await page.setViewport({width,height,isMobile:true,hasTouch:true,deviceScaleFactor:1})
   await wait(300)
 }

 const visible=sel=>page.waitForSelector(sel,{visible:true})
 const open=async()=>{
   if(await page.$eval('.elo-drawer-toggle',el=>!!el.getClientRects().length))await tap('.elo-drawer-toggle')
   await visible('.elo-profile')
 }
 const close=async()=>{
   await page.keyboard.press('Escape')
   await page.waitForSelector('.modal,.elo-sidebar.opened',{hidden:true})
 }
 const views={all:'Todas as notas',favorites:'Favoritas',tasks:'Tarefas',agenda:null,
   attachments:'Anexos',inbox:'Caixa de entrada',archived:'Arquivadas',trash:'Lixeira'}
 await page.goto(origin)
 await visible('.nv-entry textarea')
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.palette),'yellow')
 await page.type('.nv-entry textarea','Manter o rascunho')
 for(const [width,height] of [[1280,768],[320,568],[768,1024],[844,390]]){
   await page.setViewport({width,height,hasTouch:width<1000,isMobile:width<1000})
   await visible('.nv-entry textarea')
   const mobile=width<1000
   for(const [id,label] of Object.entries(views)){
     await open()
     assert.equal(await page.$eval('.elo-sidebar .elo-mobile',e=>!!e.getClientRects().length),mobile)
     assert.ok(await page.evaluate(()=>{
       const rect=s=>document.querySelector(s).getBoundingClientRect()
       return rect('.elo-profile').bottom<=rect('.elo-nav').top+1&&rect('.nv-drawer-foot').bottom<=innerHeight+1
     }))
     await tap('[data-view='+id+']')
     await page.waitForSelector('[data-view='+id+'][aria-current=page]')
     if(label)await page.waitForFunction(t=>document.querySelector('.elo-heading h1')?.innerText===t,{},label)
     if(id==='agenda')await visible('.calendar-grid')
     if(id==='inbox')await visible('.elo-inbox')
   }
   for(const [button,screen] of [['.elo-profile','.profile-fields'],['[data-action=files]','.storage-card'],['[data-action=help]','.help'],['.elo-add-book','.modal input']]){
     await open();await tap(button);await visible(screen);await close()
   }
   await open()
   await tap('[data-action=settings]')
   await visible('.prefs-palette')
   for(const [id,sel] of [['profile','.profile-fields'],['account','.prefs-body>p'],['files','.storage-card'],['connect','.prefs-service'],['general','.prefs-palette']]){
     await tap('[data-section='+id+']')
     await visible(sel)
   }
   for(const mode of ['dark','light']){
     await tap('[data-theme-choice='+mode+']')
     for(const palette of ['yellow','lilac','blue']){
       await tap('[data-palette-choice='+palette+']')
       await visible('[data-palette-choice='+palette+'][aria-pressed=true]')
       assert.equal(await page.evaluate(()=>document.documentElement.dataset.palette),palette)
       assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),mode)
       assert.ok(await page.$eval('.prefs-body',el=>el.scrollWidth<=el.clientWidth+1))
     }
   }
   await close()
   await open()
   await tap('.elo-fold')
   assert.equal(await page.$$eval('[data-book]',els=>els.length),0)
   await tap('.elo-fold')
   const books=await page.$$eval('[data-book]',els=>els.map(b=>[b.dataset.book,b.title]))
   assert.ok(books.length)
   for(const [id,label] of books){
     await tap('[data-book="'+id+'"]')
     await page.waitForFunction(t=>document.querySelector('.elo-heading h1')?.innerText===t,{},label)
     await open()
   }
   await tap('[data-view=all]')
   await page.waitForFunction(()=>document.querySelector('.nv-entry textarea')?.value==='Manter o rascunho')
   console.log('Menu, seções, atalhos, cadernos e paletas OK',width)
   await page.screenshot({path:'test-results/painel-'+width+'.png'})
 }
 await page.reload()
 await visible('.elo-tags button')
 assert.deepEqual(await page.evaluate(()=>[document.documentElement.dataset.theme,document.documentElement.dataset.palette]),['light','blue'])
 await tap('.elo-tags button')
 await visible('[aria-label="Limpar etiqueta"]')
 await tap('[aria-label="Limpar etiqueta"]')
 await visible('.nv-entry textarea')
 await tap('.nv-pin')
 await visible('.elo-card[data-pinned=true]')
 await tap('.nv-pin[aria-pressed=true]')
 await page.waitForSelector('.elo-card[data-pinned=true]',{hidden:true})
 await open()
 await page.setViewport({width:1280,height:780,hasTouch:false,isMobile:false})
 await page.waitForSelector('.elo-sidebar.opened',{hidden:true})
 assert.equal(await page.$eval('.workspace',e=>e.inert),false)
 assert.deepEqual(errors,[])
 console.log('Persistência, filtros, fixação e redimensionamento OK')
}catch(e){
 const pages=await browser.pages()
 await pages.at(-1).screenshot({path:'test-results/drawer-error.png'})
 throw e
}finally{
 await browser?.close()
 if(server.exitCode===null){const end=once(server,'exit');server.kill();await end}
 await rm(data,{recursive:true,force:true})
}
