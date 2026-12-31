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
 const shot=name=>page.screenshot({path:'test-results/voice-'+name+'.png'})
 await page.evaluateOnNewDocument(()=>{
   if(!navigator.mediaDevices)return
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
     if(window.denyAudio)throw new DOMException('Test','NotAllowedError')
     const audio=new AudioContext()
     const out=audio.createMediaStreamDestination()
     const source=audio.createOscillator()
     source.connect(out)
     await audio.resume()
     source.start();source.stop(audio.currentTime+10)
     window.inputStream=out.stream
     return out.stream
   }})
 })
 page.on('dialog',d=>d.accept())

 let failOnce=true
 await page.setRequestInterception(true)
 page.on("request",request=>{
   if(failOnce&&request.method()==="POST"&&request.url().endsWith("/attachments")){
     failOnce=false
     return request.respond({status:503,contentType:"application/json",body:'{"error":"Teste de falha"}'})
   }
   return request.continue()
 })
 await size(360,740)
 await page.goto(origin)
 await tap('.elo-card-title')
 await page.evaluate(()=>window.denyAudio=true)
 await tap('.nv-voice')
 await page.waitForFunction(()=>document.querySelector('.toast')?.innerText.includes('microfone'))
 await page.evaluate(()=>window.denyAudio=false)
 await tap('.nv-voice')
 await tap('.nv-pause')
 await page.waitForFunction(()=>document.querySelector('.nv-timer')?.innerText.includes('Pausado'))
 const paused=await page.$eval('.nv-timer',t=>t.innerText)
 await wait(1100)
 assert.equal(await page.$eval('.nv-timer',t=>t.innerText),paused)
 await tap('.nv-pause')
 await page.waitForFunction(()=>document.querySelector('.nv-timer')?.innerText.includes('00:01'))
 await shot('recording')
 await tap('.nv-voice')
 await page.waitForSelector('.nv-recorder [role=alert]')
 assert.equal(await page.evaluate(()=>window.inputStream.active),false)
 await tap('.nv-voice')
 await page.waitForSelector('audio')
 assert.equal((await page.$$('audio')).length,1)
 const file=await page.$eval('audio',a=>a.getAttribute('src'))
 await tap('.nv-voice')
 await tap('[aria-label="Descartar áudio"]')
 await page.waitForSelector('.nv-recorder',{hidden:true})
 assert.equal(await page.evaluate(()=>window.inputStream.active),false)
 assert.equal((await page.$$('audio')).length,1)
 await tap('.editor-footer .primary')
 await page.waitForSelector('.editor',{hidden:true})
 await page.reload()
 await tap('.elo-drawer-toggle')
 await tap('[data-view=attachments]')
 await tap('.elo-card-title')
 await page.waitForSelector('audio')
 assert.equal(await page.$eval('audio',a=>a.getAttribute('src')),file)
 await page.$eval('.nv-audio',el=>el.scrollIntoView({block:'center'}))
 await page.waitForFunction(()=>{
   const b=document.querySelector('.nv-audio button'),r=b.getBoundingClientRect()
   return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b
 })
 await page.$eval('audio',async a=>{a.muted=true;await a.play()})
 await page.waitForFunction(()=>document.querySelector('audio')?.currentTime>0)
 for(const value of [1.5,2,1]){
   await tap('.nv-audio button')
   assert.equal(await page.$eval('audio',a=>a.playbackRate),value)
 }
 await page.waitForFunction(()=>document.querySelector("audio").ended)
 await shot('playback')
 assert.deepEqual(errors,[])
 console.log('Permissão negada, pausa, retomada, falha de anexo, nova tentativa, descarte, reprodução e velocidade após reabrir OK')
}catch(e){
 const pages=await browser.pages()
 await pages.at(-1).screenshot({path:'test-results/voice-error.png'})
 throw e
}finally{
 await browser?.close()
 if(server.exitCode===null){const end=once(server,'exit');server.kill();await end}
 await rm(data,{recursive:true,force:true})
}
