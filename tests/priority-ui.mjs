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
 const shot=name=>page.screenshot({path:'test-results/priority-'+name+'.png'})
 await page.evaluateOnNewDocument(()=>{
   if(!navigator.mediaDevices)return
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
     const audio=new AudioContext()
     const out=audio.createMediaStreamDestination()
     const source=audio.createOscillator()
     source.connect(out)
     await audio.resume()
     source.start();source.stop(audio.currentTime+10)
     return out.stream
   }})
 })
 page.on('dialog',d=>d.accept())
 await size(320,568)
 await page.goto(origin)
 await page.waitForSelector('.elo-card')
 await page.type('.nv-entry textarea','Minha nota de teste')
 await wait(200)
 await page.reload()
 await page.waitForFunction(()=>document.querySelector('.nv-entry textarea')?.value==='Minha nota de teste')
 await tap('.nv-save')
 await page.waitForFunction(()=>document.querySelector('.elo-card-title')?.innerText.trim()==='Minha nota de teste')
 for(const [w,h] of [[320,568],[390,844],[844,390],[768,1024],[1024,768],[1180,820]]){
   await size(w,h)
   await page.evaluate(()=>{scrollTo(0,0);document.querySelector('.workspace').scrollTo(0,0)})
   const buttons=await page.$$('.elo-more')
   const last=await page.evaluate(()=>[...document.querySelectorAll('.elo-more')].findLastIndex(b=>b.getBoundingClientRect().bottom<innerHeight))
   await buttons[Math.max(last,0)].tap()
   await page.waitForSelector('.nv-actions-menu')
   await wait(100)
   const bounds=await page.$eval('.nv-actions-menu',e=>{
     const r=e.getBoundingClientRect()
     return [r.x,r.y,innerWidth-r.right,innerHeight-r.bottom]
   })
   console.log('Menu',w,bounds)
   await shot('menu'+w)
   assert.ok(bounds.every(n=>n>=0))
   await page.keyboard.press('Escape')
 }
 await size(1024,768)
 await page.evaluate(()=>scrollTo(0,0))
 await tap('.elo-more')
 await tap('.nv-actions-menu button:nth-child(2)')
 await page.waitForSelector('.elo-card-title svg')
 await tap('.elo-more')
 await tap('.elo-trash')
 await tap('.nv-undo')
 await page.waitForSelector('.elo-card-title svg')
 await tap('.elo-card-title')
 await page.waitForSelector('.editor-title')
 await page.type('.editor-text','Detalhes iniciais')
 await wait(1050)
 await page.type('.editor-text',' + complemento')
 await wait(1000)
 await tap('.nv-versions>button')
 await page.waitForSelector('.nv-versions time')
 await shot('tablet')
 await tap('.nv-versions div button')
 await page.waitForFunction(()=>document.querySelector('.editor-text').value==='Detalhes iniciais')
 await tap('.nv-voice')
 await page.waitForFunction(()=>document.querySelector('.nv-voice').innerText.includes('Parar'))
 await wait(1400)
 await tap('.nv-voice')
 await page.waitForSelector('audio')
 await tap('.nv-side button:not(:disabled)')
 await page.waitForFunction(()=>document.querySelector('.editor-title').value!=='Minha nota de teste')
 await tap('.modal>header button')
 await size(390,844)
 await tap('.elo-new button:nth-child(2)')
 await tap('.elo-new .elo-dropdown button:nth-child(3)')
 await page.waitForSelector('.nv-private')
 const pw='senha de teste 123'
 for(const input of await page.$$('.nv-private input'))await input.type(pw)
 await page.type('.nv-private textarea','Minha informação privada')
 await tap('.nv-private .primary')
 await page.waitForSelector('.nv-private',{hidden:true})
 await page.waitForFunction(()=>document.body.innerText.includes('Conteúdo protegido'))
 const handle=await page.evaluateHandle(()=>[...document.querySelectorAll('.elo-card-title')].find(b=>b.innerText.includes('Nota protegida')))
 await handle.click()
 await page.type('.nv-private input',pw)
 await tap('.nv-private .primary')
 await page.waitForSelector('.nv-private textarea')
 assert.equal(await page.$eval('.nv-private textarea',e=>e.value),'Minha informação privada')
 assert.deepEqual(errors,[])
 console.log('Rascunho, menus, fixação, desfazer, histórico, gravação simulada, editor dividido e senha OK')
}catch(e){
 const pages=await browser.pages()
 await pages.at(-1).screenshot({path:'test-results/priority-error.png'})
 throw e
}finally{
 await browser?.close()
 if(server.exitCode===null){const end=once(server,'exit');server.kill();await end}
 await rm(data,{recursive:true,force:true})
}
