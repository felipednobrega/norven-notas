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
 const second={id:'516ba37b-9934-41e5-af4b-6071efb15023',email:'second@example.org'}
 let active='',secondState={},onPhone=[],onComputer=[]
 await page.exposeFunction('changeSpace',async id=>{
   active=id
   return id===user.id?state:id===second.id?secondState:{}
 })
 let signupRequests=0,signupMode='limited'
 let rejectLogin=false,anotherAccount=false,state={},copies=0,remote=null,restored=false,verified,reset,updated,signup
 await page.evaluateOnNewDocument(()=>{
   window.eloDesktop={selectSpace:id=>window.changeSpace(id),onAuthUrl:handler=>{window.loginLink=handler},theme:'dark',onBeforeClose:()=>{},onReminder:()=>{}}
   window.open=url=>window.oauthUrl=url
 })
 page.on('request',r=>{
   const url=new URL(r.url()),p=url.pathname
   const json=data=>r.respond({status:200,headers:{'access-control-allow-origin':'*','access-control-allow-headers':r.headers()['access-control-request-headers']||'*','access-control-allow-methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS'},contentType:'application/json',body:JSON.stringify(data)})
   if(r.method()==='OPTIONS')return json({})
   if(p==='/api/cloud-state'){
     if(active===second.id){
       if(r.postData())secondState=JSON.parse(r.postData())
       return json(secondState)
     }
     if(!active)return json({})
     if(r.postData())state=JSON.parse(r.postData())
     return json(state)
   }
   if(p.endsWith('/token')){
     verified=JSON.parse(r.postData())
     if(rejectLogin)return r.respond({status:400,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-expose-headers':'x-supabase-api-version','x-supabase-api-version':'2024-01-01'},body:JSON.stringify({code:'invalid_credentials',message:'invalid'})})
     const current=anotherAccount?second:user
     return json({user:current,access_token:['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:current.id,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),'dGVzdA'].join('.'),refresh_token:'test',expires_in:3600,token_type:'bearer'})}
   if(p.endsWith('/user')){if(r.method()==='PUT')updated=JSON.parse(r.postData());return json(anotherAccount?second:user)}
   if(p.endsWith('/settings'))return json({external:{google:true}})
   if(p.endsWith('/recover')){reset={body:JSON.parse(r.postData()),redirect:url.searchParams.get('redirect_to')};return json({})}
   if(p.endsWith('/signup')){
     signupRequests++
     signup=JSON.parse(r.postData())
     if(signupMode==='limited')return r.respond({status:429,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-expose-headers':'x-supabase-api-version','x-supabase-api-version':'2024-01-01'},body:JSON.stringify({code:'over_email_send_rate_limit',message:'email rate limit exceeded'})})
     if(signupMode==='direct')return json({user,access_token:'test.only.mock',refresh_token:'test',expires_in:3600,token_type:'bearer'})
     return json(user)
   }
   if(p.endsWith('/logout'))return json({})
   if(p.endsWith('/norven_backups')){
     if(r.method()==='POST')remote=JSON.parse(r.postData())
     if(r.method()==='PATCH')remote={...remote,...JSON.parse(r.postData())}
     return json(remote?[remote]:[])
   }
   const sample={format:'elo-mobile',version:1,created_at:1,tables:{notebooks:[],notes:[],messages:[],reminders:[],user_profile:[]},media:[]}
   if(p==='/api/backup/portable'||p.startsWith('/storage/')&&r.method()==='GET'){
     if(active===user.id)sample.tables.notes=p==='/api/backup/portable'?onComputer:onPhone
     return json(sample)
   }
   if(p==='/api/backup/merge'){restored=true;onComputer=JSON.parse(r.postData()).tables.notes;return json({added:1})}
   if(p==='/api/backup')return r.respond({headers:{'content-disposition':'attachment'},body:'test'})
   if(p.startsWith('/storage/')){if(!p.includes('part-'))copies++;return json({Key:'test'})}
   if(p==='/api/state')return json({notebooks:[{id:'personal',name:'Pessoal'}],counts:{},tags:[],pending:0,rules:[],chats:[],whatsapp:{}})
   if(p==='/api/notes')return json({notes:active===user.id?onComputer.map(n=>({...n,tags:[]})):[]})
   if(p==='/api/reminders')return json([])
   if(p.startsWith('/api/'))return json({})
   if(url.hostname==='127.0.0.1')return r.continue()
   return r.abort()
 })
 page.setDefaultTimeout(5000)
 await page.goto('http://127.0.0.1:4298')
 await page.waitForSelector('input[type=email]')
 assert.ok(await page.evaluate(()=>document.querySelector('form').scrollWidth<=innerWidth))
 const submit=()=>page.click('button[type=submit]')
 const click=async text=>{await page.waitForFunction(t=>Array.from(document.querySelectorAll('button')).some(b=>b.innerText===t&&!b.disabled),{},text);await page.evaluate(t=>Array.from(document.querySelectorAll('button')).find(b=>b.innerText===t).click(),text)}
 const visible=text=>page.waitForFunction(t=>document.body.innerText.includes(t),{},text)
 const pass='test-only-for-mock'
 const callback='com.elo.notas://auth/callback'
 await page.screenshot({path:'.tools/login-small.png'})
 await page.setViewport({width:1280,height:800})
 await page.screenshot({path:'.tools/login-large.png'})
 await click('Entrar com Google')
 await page.waitForFunction(()=>!!window.oauthUrl)
 assert.equal(await page.evaluate(()=>new URL(window.oauthUrl).searchParams.get('provider')),'google')
 await click('Criar conta')
 await page.type('input[type=email]',user.email)
 await page.type('[name=password]',pass)
 await page.type('[name=confirm]',pass+'x')
 await submit()
 await visible('senhas precisam ser iguais')
 await page.focus('[name=confirm]');await page.keyboard.press('Backspace')
 await page.evaluate(()=>{
   const form=document.querySelector('form')
   form.requestSubmit()
   form.requestSubmit()
 })
 await visible('limite de envio de e-mails')
 assert.equal(signupRequests,1)
 signupMode='direct'
 await submit()
 await visible('Conta criada')
 await visible('Abrir minha conta')
 assert.equal(copies,0)
 assert.deepEqual(state,{})
 await click('Sair')
 await page.waitForSelector('[name=email]')
 await visible('Entrar no Nórven')
 assert.equal(copies,0)
 assert.deepEqual(state,{})
 signupMode='verify'
 await click('Criar conta')
 await page.type('input[type=email]',user.email)
 await page.type('[name=password]',pass)
 await page.type('[name=confirm]',pass)
 await submit()
 await visible('Confira seu e-mail')
 assert.ok(signup.code_challenge)
 await click('Voltar ao login')
 await click('Criar ou redefinir senha')
 await submit()
 await visible('Confira seu e-mail')
 assert.equal(reset.redirect,callback)
 assert.ok(reset.body.code_challenge)
 await page.reload()
 await page.waitForFunction(()=>!!window.loginLink)
 await page.evaluate(url=>window.loginLink(url+'?code=fake'),callback)
 await visible('Definir nova senha')
 assert.equal(verified.auth_code,'fake')
 assert.ok(verified.code_verifier)
 await page.type('[name=password]',pass)
 await page.type('[name=confirm]',pass)
 await submit()
 await visible('Vincular e recuperar')
 assert.equal(updated.password,pass)
 assert.equal(copies,0)
 await submit()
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
 // O botão precisa conferir o conteúdo mesmo quando o número da revisão bate.
 const button='button[aria-label="Atualizar"]'
 for(const width of [320,390,768,1280]){
   await page.setViewport({width,height:800})
   await page.waitForSelector(button,{visible:true})
   assert.ok(await page.$eval('.elo-top',el=>el.scrollWidth<=el.clientWidth+1))
 }
 await page.waitForFunction(selector=>!document.querySelector(selector).disabled,{},button)
 await page.waitForSelector('.elo-profile',{visible:true})
 await page.click('.elo-profile')
 await page.waitForSelector('[data-section="profile"][aria-pressed="true"]')
 await page.click('[data-section="account"]')
 await page.waitForSelector('.nv-account',{visible:true})
 for(const width of [320,390,768,1280]){
   await page.setViewport({width,height:740})
   assert.ok(await page.$eval('.prefs-body',el=>el.scrollWidth<=el.clientWidth+1))
 }
 await page.keyboard.press('Escape')
 await page.waitForSelector('.nv-settings',{hidden:true})
 const priorCheck=remote.revision
 await page.click(button)
 await visible('Sem diferenças nas notas')
 await page.setViewport({width:320,height:740})
 onPhone=[{id:'remote',title:'Recebida do celular',notebook_id:'personal',content:'texto',kind:'text',tags:'[]',color:'blue',created_at:1,updated_at:2}]
 await page.click(button)
 await visible('Dados recebidos')
 await visible('Recebida do celular')
 assert.equal(onComputer.length,1)
 onComputer[0].content='Mudou aqui'
 onPhone[0].content='Mudou lá'
 await page.click(button)
 await visible('Há edições simultâneas')
 await page.setViewport({width:1280,height:800})
 await page.click('.nv-sync-status')
 await page.waitForSelector('.nv-review')
 for(const width of [320,768,1280]){
   await page.setViewport({width,height:740})
   assert.ok(await page.$eval('.prefs-body',el=>el.scrollWidth<=el.clientWidth+1))
 }
 await page.click('.nv-review label:last-child')
 await click('Aplicar e sincronizar')
 await page.waitForSelector('.nv-review',{hidden:true})
 assert.equal(onComputer[0].content,'Mudou lá')
 await page.keyboard.press('Escape')
 await page.waitForSelector('.nv-settings',{hidden:true})
 restored=false
 onComputer=[]
 assert.equal(remote.revision,priorCheck)
 assert.equal(copies,1)
 state={}
 await page.reload()
 await page.waitForFunction(()=>document.body.innerText.includes('Vincular e recuperar'))
 await page.click('form button')
 await page.waitForFunction(()=>!document.querySelector('.nv-login'))
 for(let i=0;i<80&&!state.revision;i++)await new Promise(resolve=>setTimeout(resolve,50))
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
 await page.evaluate(()=>Object.defineProperty(navigator,'onLine',{value:true}))
 if(!await page.$eval('[name=email]',e=>e.value))await page.type('[name=email]',user.email)
 await page.click('input[type=checkbox]')
 await page.type('[name=password]',pass)
 await submit()
 await page.waitForFunction(()=>!document.querySelector('.nv-login'))
 assert.equal(verified.password,pass)
 assert.equal(state.remember,false)
 assert.equal(await page.evaluate(()=>localStorage.getItem('norven-session')),null)
 await page.reload()
 await page.waitForSelector('input[type=email]')
 await page.evaluate(()=>Object.defineProperty(navigator,'onLine',{value:true}))
 const originalRevision=state.revision
 await click('Entrar com Google')
 await page.waitForFunction(()=>!!window.oauthUrl)
 await page.evaluate(url=>window.loginLink(url+'?code=google-existing'),callback)
 await page.waitForFunction(()=>!document.querySelector('.nv-login'))
 assert.equal(verified.auth_code,'google-existing')
 assert.equal(active,user.id)
 assert.equal(state.revision,originalRevision)
 assert.equal(state.remember,false)
 await page.reload()
 await page.waitForSelector('input[type=email]')
 await page.evaluate(()=>Object.defineProperty(navigator,'onLine',{value:true}))
 await page.evaluate(url=>window.loginLink(url+'?error=expired'),callback)
 await visible('Link inválido')
 if(!await page.$eval('[name=email]',e=>e.value))await page.type('[name=email]',user.email)
 await page.type('[name=password]',pass)
 rejectLogin=true
 await submit()
 await visible('E-mail ou senha incorretos')
 rejectLogin=false
 anotherAccount=true
 remote=null
 await page.click('[name=email]',{clickCount:3})
 await page.type('[name=email]',second.email)
 await page.click('input[type=checkbox]')
 const before=JSON.stringify(state)
 await submit()
 await visible('Vincular e recuperar')
 assert.equal(active,second.id)
 await submit()
 await page.waitForFunction(()=>!document.querySelector('.nv-login'))
 for(let i=0;i<80&&(!secondState.revision||secondState.dirty);i++)await new Promise(resolve=>setTimeout(resolve,50))
 assert.equal(verified.password,pass)
 assert.equal(verified.email,second.email)
 assert.equal(secondState.owner,second.id)
 assert.equal(remote.owner,second.id)
 await page.reload()
 await page.waitForFunction(()=>!document.querySelector('.nv-login'))
 assert.equal(active,second.id)
 assert.equal(JSON.stringify(state),before)
 assert.deepEqual(errors,[])
 console.log('Cota 429, duplo envio, cadastro direto sem vínculo, confirmação, login, recuperação, abertura offline, reenvio e saída simulados OK')
} catch(err){for(const page of await browser.pages()) console.log(await page.evaluate(()=>document.body.innerText.slice(0,600)).catch(()=>page.url()));throw err}finally{await browser.close();server.httpServer.close()}
