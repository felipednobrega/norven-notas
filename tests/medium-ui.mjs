// Executar com a build local sem conta. Banco e arquivos exclusivos deste teste.
import {launchBrowser,ready} from './library-ui.mjs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {jsPDF} from 'jspdf'

const data=await mkdtemp(join(tmpdir(),'norven-medium-'))
const server=spawn(process.execPath,['server/index.js','--production'],{env:{...process.env,ELO_DATA_DIR:data,ELO_SYNC_HOST:'',PORT:'0'},stdio:['ignore','pipe','inherit']})
let browser
try{
 const base=await ready(server)
 browser=await launchBrowser()
 const page=await browser.newPage()
 page.setDefaultTimeout(6000)
 const errors=[],external=[]
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,160))})
 page.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,155))})
 page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(base))external.push(r.url())})
 const click=async s=>{await page.waitForSelector(s,{visible:true});await page.click(s)}
 const button=async name=>{
   const b=await page.waitForFunction(name=>[...document.querySelectorAll('button')].find(b=>b.offsetWidth&&!b.disabled&&b.innerText.trim()===name),{},name)
   await b.asElement().evaluate(el=>el.scrollIntoView({block:'center'}))
   await b.asElement().click()
 }
 await page.setViewport({width:1250,height:840})
 await page.goto(base)
 await page.waitForSelector('.elo-card')
 await click('.nv-hide-rail')
 await click('.nv-show-rail')
 await click('[data-view=recent]')
 await click('[data-view=all]')
 await click('[aria-label="Selecionar notas"]')
 await click('.nv-choose input')
 await page.waitForSelector('.nv-batch select:not(:disabled)')
 await page.select('[aria-label="Ação em lote"]','favorite')
 await page.waitForSelector('.nv-batch',{hidden:true})
 await page.select('.elo-order select','manual')
 const first=()=>page.$eval('.elo-card-title',el=>el.textContent)
 const old=await first()
 await click('.nv-move button:last-child:not(:disabled)')
 await page.waitForFunction(t=>document.querySelector('.elo-card-title').textContent!==t,{},old)
 const moved=await first()
 await page.reload()
 await page.waitForFunction(t=>document.querySelector('.elo-card-title')?.textContent===t,{},moved)
 console.log('Menu, seleção e ordem persistente OK')
 await click('[aria-label="Mais opções de criação"]')
 await button('Modelo · Projeto')
 await page.waitForSelector('.editor-text')
 assert.match(await page.$eval('.editor-text',el=>el.value),/Objetivo/)
 await button('Vincular nota')
 await page.waitForSelector('.nv-picker button')
 await click('.nv-picker button')
 await page.waitForFunction(()=>document.querySelector('.editor-text').value.includes('norven:'))
 await button('Digitalizar')
 await page.evaluate(async()=>{
   const c=document.createElement('canvas')
   c.width=850;c.height=220
   const ctx=c.getContext('2d')
   ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black'
   ctx.font='60px Arial';ctx.fillText('Projeto de leitura',65,115)
   const dt=new DataTransfer()
   dt.items.add(new File([await new Promise(r=>c.toBlob(r))],'texto.png',{type:'image/png'}))
   const field=document.querySelector('.nv-picker input[type=file]')
   field.files=dt.files
   field.dispatchEvent(new Event('change',{bubbles:true}))
 })
 await button('Ler texto')
 await page.waitForSelector('.nv-picker textarea',{timeout:30000})
 assert.match(await page.$eval('.nv-picker textarea',el=>el.value),/leitura/i)
 await button('Anexar digitalização')
 await page.waitForSelector('.attachments img')
 await button('Inserir texto')
 await page.waitForFunction(()=>document.querySelector('.editor-text').value.includes('leitura'))
 await page.keyboard.press('Escape')
 await page.waitForSelector('.editor',{hidden:true})
 await page.waitForSelector('.nv-preview')
 await page.$eval('.nv-preview',el=>el.scrollIntoView())
 await page.waitForSelector('.nv-preview img')
 console.log('Modelo, vínculo, digitalização, OCR offline e imagem OK')
 const notes=await (await fetch(base+'/api/notes')).json()
 const doc=new jsPDF()
 doc.text('Relatório',10,10)
 const body=new FormData()
 body.append('files',new Blob([doc.output('arraybuffer')],{type:'application/pdf'}),'relatorio.pdf')
 const other=notes.notes.find(n=>!n.attachment_count)
 const result=await fetch(base+'/api/notes/'+other.id+'/attachments',{method:'POST',body})
 assert.ok(result.ok)
 await page.reload()
 await page.waitForSelector('.nv-preview canvas')
 await page.$eval('.nv-preview canvas',c=>c.scrollIntoView())
 await page.waitForFunction(()=>document.querySelector('.nv-preview canvas')?.height>200)
 assert.deepEqual(external,[])
 assert.deepEqual(errors,[])
 console.log('Miniatura de PDF sem chamadas externas OK')
}finally{
 await browser?.close()
 if(server.exitCode===null){const end=once(server,'exit');server.kill();await end}
 await rm(data,{recursive:true,force:true})
}
