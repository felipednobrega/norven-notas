import {launchBrowser} from './library-ui.mjs'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const server=await preview({build:{outDir:'dist'},preview:{host:'127.0.0.1',port:4298,strictPort:true}})
const browser=await launchBrowser()
try{
 const page=await browser.newPage()
 const errors=[];page.on('pageerror',e=>errors.push(e.message)); await page.setViewport({width:320,height:568})
 await page.setRequestInterception(true)
 const user={id:'b5ca6b33-ad99-41f5-bd6b-ab0230b884cc',email:'test@example.org'}
 let state={},copies=0,remote=null,restored=false,origin,verified
 page.on('request',r=>{
   const url=new URL(r.url()),p=url.pathname
   const json=data=>r.respond({status:200,headers:{'access-control-allow-origin':'*','access-control-allow-headers':r.headers()['access-control-request-headers']||'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS'},contentType:'application/json',body:JSON.stringify(data)})
   if(r.method()==='OPTIONS')return json({})
   if(p==='/api/cloud-state'){
     if(r.postData())state=JSON.parse(r.postData())
     return json(state)
   }
   if(p.endsWith('/verify')){verified=JSON.parse(r.postData());return json({user,access_token:['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),'dGVzdA'].join('.'),refresh_token:'test',expires_in:3600,token_type:'bearer'})}
   if(p.endsWith('/user'))return json(user)
   if(p.endsWith('/otp')){origin=url.origin;return json({})}
   if(p.endsWith('/norven_backups')){
     if(r.method()==='POST')remote=JSON.parse(r.postData())
     if(r.method()==='PATCH')remote={...remote,...JSON.parse(r.postData())}
     return json(remote?[remote]:[])
   }
   if(p==='/api/backup/restore'){restored=true;return json({added:1})}
   if(p==='/api/backup')return r.respond({headers:{'content-disposition':'attachment'},body:'test'})
   if(p.startsWith('/storage/')){copies++;return json({Key:'test'})}
   if(p==='/api/state')return json({notebooks:[{id:'personal',name:'Pessoal'}],counts:{},tags:[],pending:0,rules:[],chats:[],whatsapp:{}})
   if(p==='/api/notes')return json({notes:[]})
   if(p==='/api/reminders')return json([])
   if(p.startsWith('/api/'))return json({})
   if(url.hostname==='127.0.0.1')return r.continue()
   return r.abort()
 })
 page.setDefaultTimeout(5000)
 await page.goto('http://127.0.0.1:4298')
 await page.waitForSelector('input[type=email]')
 assert.ok(await page.evaluate(()=>document.querySelector('form').scrollWidth<=innerWidth))
 await page.type('input[type=email]',user.email)
 await page.click('form button')
 await page.waitForSelector('input[type=password]')
 await page.type('input',origin+'/auth/v1/verify?token=testhash&type=signup')
 await page.click('form button')
 await page.waitForFunction(()=>document.body.innerText.includes('Vincular e recuperar'))
 assert.equal(verified.token_hash,'testhash')
 assert.equal(copies,0)
 await page.click('form button')
 await page.waitForFunction(()=>!document.querySelector('.nv-login'))
 assert.equal(state.owner,user.id)
 await page.waitForFunction(()=>document.readyState==='complete')
 for(let i=0;i<60&&(!state.revision||state.dirty);i++)await new Promise(resolve=>setTimeout(resolve,50))
 assert.equal(copies,1)
 assert.ok(state.revision)
 await page.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.startsWith('norven-pending-')))
 await page.reload()
 await page.waitForFunction(()=>!document.querySelector('.nv-login'))
 assert.equal(restored,false)
 state={}
 await page.reload()
 await page.waitForFunction(()=>document.body.innerText.includes('Vincular e recuperar'))
 await page.click('form button')
 await page.waitForFunction(()=>!document.querySelector('.nv-login'))
 assert.equal(restored,true)
 assert.equal(state.revision,remote.revision)
 // Simulate a pending edit after the process was closed without connectivity.
 const previous=remote.revision
 state.dirty=true
 await page.evaluateOnNewDocument(()=>Object.defineProperty(navigator,'onLine',{configurable:true,value:false}))
 await page.reload()
 await page.waitForFunction(()=>!document.querySelector('.nv-login'))
 assert.equal(state.email,user.email)
 assert.equal(remote.revision,previous)
 assert.equal(state.dirty,true)
 await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{value:true});window.dispatchEvent(new Event('online'))})
 for(let i=0;i<80&&state.dirty;i++)await new Promise(resolve=>setTimeout(resolve,50))
 assert.notEqual(remote.revision,previous)
 assert.equal(state.dirty,false)
 assert.equal(state.revision,remote.revision)
 // Lost response after the remote commit. Resume without overwriting another device.
 state.inFlight=remote.revision
 state.revision=previous
 state.dirty=true
 await page.reload()
 await page.waitForFunction(()=>!document.querySelector('.nv-login'))
 await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{value:true});window.dispatchEvent(new Event('online'))})
 for(let i=0;i<80&&state.dirty;i++)await new Promise(resolve=>setTimeout(resolve,50))
 assert.equal(state.dirty,false)
 assert.equal(state.revision,remote.revision)
 await page.evaluate(()=>localStorage.removeItem('norven-session'))
 await page.reload()
 await page.waitForFunction(()=>!document.querySelector('.nv-login'))
 state.signedOut=true
 await page.reload()
 await page.waitForSelector('input[type=email]')
 assert.deepEqual(errors,[])
 console.log('Login, recuperação, abertura offline, reenvio e saída simulados OK')
}finally{await browser.close();server.httpServer.close()}
