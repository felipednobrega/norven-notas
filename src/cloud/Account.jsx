import {createSyncEngine,syncFailure} from './syncEngine.js'
import React,{createContext,useContext,useEffect,useState} from 'react'
import {backupQueue,vault} from './backup.js'
import {RefreshCw,Cloud,KeyRound,LogOut,WifiOff} from 'lucide-react'
import {Login} from './Login.jsx'
import {callback,clearSession,friendlyError,listenForLogin,loadPreference,remember,startGoogle,storage} from './session.js'
import ConflictReview from './ConflictReview.jsx'
import './account.css'

const url=import.meta.env.VITE_SUPABASE_URL
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const enabled=Boolean(url || key)
const Context=createContext(null)
let client,queue
export const changed=()=>queue?.change()

// O Supabase autentica. A escolha do arquivo SQLite ocorre em selectSpace.
async function connect(){
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)||!key?.startsWith('sb_publishable_'))throw Error('config')
  const {createClient}=await import('@supabase/supabase-js')
  client=createClient(url,key,{
    global:{fetch:(input,options={})=>fetch(input,{...options,signal:options.signal??AbortSignal.timeout?.(String(input).includes('/auth/v1/')?18000:90000)})},
    auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce',storage,storageKey:'norven-session'}
  })
  return client
}

// O cabeçalho e a tela de conta usam a mesma fila, inclusive em toques rápidos.
export function SyncButton({toast,refresh}){
  const account=useContext(Context)
  if(!account)return null
  const update=()=>{
    if(!account.online)return toast('Sem internet. Suas alterações ficam salvas neste aparelho.')
    if(account.renew)return toast('Entre novamente em Conta e backup para sincronizar.')
    account.verify(message=>{refresh();toast(message)})
  }
  return <button type="button" className="nv-refresh" onClick={update}
    aria-label="Atualizar" title="Atualizar notas e perfil" disabled={account.busy}
    aria-busy={account.saving}>
    <RefreshCw size={17} className={account.saving?'spin':''} aria-hidden="true"/>
    <span>{account.saving?'Conferindo…':'Atualizar'}</span>
  </button>
}

export function SyncStatus({open}){
  const a=useContext(Context)
  if(!a)return null
  const label=a.review?'Revisar alterações':!a.online?'Sem internet':a.renew?'Reconectar conta':
    a.saving?'Sincronizando…':a.pending?'Envio pendente':a.date?'Sincronizado':'Conferindo conta'
  const date=a.date&&new Date(a.date).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})
  return <button type="button" className="nv-sync-status" data-alert={!!a.review||a.renew}
    onClick={open} title={a.status}>
    {a.online?<Cloud size={18}/>:<WifiOff size={18}/>}
    <span>{label}{date&&<small>Última cópia · {date}</small>}</span>
  </button>
}

export function AccountPanel(){
  const account=useContext(Context)
  if(!account)return <p>Backup na nuvem indisponível nesta versão. Exporte uma cópia em Arquivos antes de desinstalar.</p>
  return <section className="nv-account">
    <h3>Conta e backup</h3><p className="prefs-email">{account.online?<Cloud size={20}/>:<WifiOff size={20}/>}{account.email}</p>
    <p role="status">{account.online?account.status:'Sem internet. Suas notas ficam neste aparelho. Enviaremos as alterações quando a conexão voltar.'}</p>
    {account.review&&<ConflictReview review={account.review} disabled={account.busy||!account.online||account.renew} verify={account.verify}/>}
    {account.receipt&&<p>{account.receipt}</p>}
    {account.renew && <button disabled={account.busy||!account.online} onClick={account.reconnect}>Entrar para retomar o backup</button>}
    {account.error && <p role="alert">{account.error}</p>}
    {account.date && <p>Última cópia confirmada em {new Date(account.date).toLocaleString('pt-BR')}</p>}
    <button className="primary" disabled={account.busy||!account.online||account.renew} onClick={()=>account.verify()}><RefreshCw size={17} className={account.saving?"spin":""}/>{account.saving?'Conferindo…':'Sincronizar agora'}</button>
    <button disabled={account.busy||!account.online||account.renew} onClick={account.password}><KeyRound size={17}/>Criar ou alterar senha</button>
    <button disabled={account.busy} onClick={account.logout}><LogOut size={17}/>Sair ou trocar de conta</button>
  </section>
}

export function Gate({children,api,embedded}){
  const [step,set]=useState('start'),[email,address]=useState(''),[keep,setKeep]=useState(true)
  const [busy,lock]=useState(false),[error,warn]=useState(''),[status,report]=useState(''),[date,stamp]=useState()
  const [review,setReview]=useState(null)
  const [pending,setPending]=useState(false)
  const [saving,working]=useState(false)
  const [receipt,setReceipt]=useState('')
  const [online,network]=useState(navigator.onLine),[renew,reauth]=useState(false)
  const writes=React.useRef(Promise.resolve())
  const submitting=React.useRef(false)
  const manual=React.useRef(null)
  function verify(feedback){
    if(!queue||manual.current)return
    manual.current=feedback||(()=>{})
    setReceipt('')
    queue.check(true)
  }
  function finishManual(message){
    const feedback=manual.current
    manual.current=null
    feedback?.(message)
  }
  const [created,setCreated]=useState(false)
  const legacy=React.useRef({})
  const scope=React.useRef('')
  const [hasLegacy,offerLegacy]=useState(false)
  const spaces=!!window.eloDesktop?.selectSpace||embedded
  async function selectSpace(id,notify=false){
    if(!spaces)return api('/cloud-state')
    if(id&&!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))throw Error('workspace')
    await writes.current
    let local
    if(embedded){
      const m=await import('../mobile/storage.js')
      await m.selectMobileSpace(id)
      local=await api('/cloud-state')
    }else local=await window.eloDesktop.selectSpace(id,notify)
    if(id && local.owner && local.owner!==id)throw Error('workspace')
    scope.current=id
    return local
  }
  async function pauseReminders(){
    if(window.eloDesktop?.selectSpace)await selectSpace(scope.current)
    else if(embedded&&import.meta.env.MODE!=='web'){
      const native=await import('../reminders/native.js')
      await native.clearAccountNotifications()
    }
  }
  const write=b=>{
    const body=JSON.stringify(b)
    writes.current=writes.current.catch(()=>{}).then(()=>api('/cloud-state',{method:'POST',body}))
    return writes.current
  }
  async function attempt(fn){
    lock(true);warn('')
    try{await fn()}catch(e){
      warn(friendlyError(e))
    }finally{lock(false)}
  }
  async function logout(){
    await writes.current
    const local=await api('/cloud-state')
    if(queue && local.dirty && !window.confirm('Ainda há alterações sem backup. Sair e mantê-las apenas neste aparelho?'))return
    await queue?.stop();queue=null
    await writes.current
    if(local.owner)await write({...await api('/cloud-state'),signedOut:true})
    if(spaces)await storage.setItem('norven-workspace','signed-out')
    await pauseReminders().catch(()=>{})
    if(navigator.onLine)await Promise.race([client.auth.signOut({scope:'local'}).catch(()=>{}),new Promise(r=>setTimeout(r,2500))])
    await clearSession()
    location.reload()
  }
  async function reconnect(){
    await queue?.stop();queue=null
    await writes.current
    working(false)
    await pauseReminders()
    set('email')
  }
  // Só vincular conteúdo sem dono com o consentimento explícito do usuário.
  async function enter(user,confirmed=false,retain=keep,includeLocal=false){
    const original=legacy.current.owner===user.id
    const target=original||includeLocal?'':user.id
    const local=await selectSpace(target)
    if(local.owner && local.owner!==user.id){set('wrong');return}
    address(user.email)
    if(!local.owner && !confirmed){set('link');return}
    // 'mobile' is the original portable JSON namespace. Desktop ZIPs stay intact.
    const store=vault(client,user.id,'mobile')
    const snapshot=()=>api(embedded?'/backup':'/backup/portable')
    const metadata=()=>api((embedded?'/backup':'/backup/portable')+'?metadata=1')
    const pendingKey='norven-pending-'+user.id
    let state={...local,owner:user.id,email:user.email,signedOut:false,remember:retain}
    if(!local.ready){
      const check=await client.auth.getUser()
      if(check.data.user?.id!==user.id)throw Error('auth')
      if(includeLocal)state.includesLocal=true
      await write(state)
      if(!scope.current)legacy.current=state
      if(!embedded&&!await store.head()){
        const old=vault(client,user.id,'desktop')
        const prior=await old.head()
        if(prior){
          const body=new FormData()
          body.append('file',await old.download(prior.revision),'backup.elo')
          await api('/backup/restore',{method:'POST',body})
          state.dirty=true
        }
      }
    }
    if(!local.shared){
      if(!embedded){
        state.legacyRevision=state.revision
        state.revision=null
        state.inFlight=null
        state.date=null
      }
      state.shared=1
      state.migrating=true
      state.dirty=!!(state.dirty||state.includesLocal)
    }
    state.ready=true
    await write(state)
    if(spaces){
      await storage.setItem('norven-workspace',scope.current||'original')
      if(!embedded)await selectSpace(scope.current,true)
    }
    try{if(localStorage.getItem(pendingKey))state.dirty=true}catch{}
    reauth(false)
    setReceipt('')
    stamp(state.date)
    setPending(!!state.dirty)
    setReview(null)
    report(state.date?'Backup automático ativo':'Preparando a primeira cópia…')
    const synchronize=createSyncEngine({
      auth:client.auth,store,owner:user.id,api,metadata,snapshot,
      read:()=>state,
      persist:patch=>{
        state={...state,...patch}
        return write(state)
      },
      onReview:(items,apply)=>{setReview(items.length?{items,apply}:null);setReceipt('')},
      onMerge:()=>window.dispatchEvent(new Event('norven-synced'))
    })
    queue=backupQueue(synchronize,(phase,result)=>{
      working(phase==='saving')
      if(phase!=='saving')setPending(phase!=='saved')
      if(phase==='pending'||phase==='failed')setReceipt('')
      if(phase==='failed')finishManual(result?.message==='reauth'?'Entre novamente para sincronizar.':syncFailure(result))
      if(result?.message==='reauth'){
        reauth(true)
        report('Confirme sua conta para enviar as alterações. As notas continuam disponíveis neste aparelho.')
        return
      }
      if(phase==='pending'||phase==='saved'&&(state.dirty||state.inFlight)){
        state={...state,dirty:phase==='pending'}
        // Protect the gap between a local edit and the asynchronous SQLite write.
        try{if(state.dirty)localStorage.setItem(pendingKey,'1')}catch{}
        write(state).then(()=>{
          if(!state.dirty && phase==='saved')try{localStorage.removeItem(pendingKey)}catch{}
        }).catch(()=>report('Falha ao registrar o estado do backup.'))
      }
      if(phase==='saved'){
        stamp(result.saved_at)
        reauth(false)
        if(result.checked&&result.counts){
          const label=result.sent&&result.received?'Dados recebidos e enviados':result.sent?'Alterações enviadas':result.received?'Dados recebidos':'Sem diferenças nas notas'
          const {active,archived,trash}=result.counts
          finishManual(label+' · '+active+' ativas, '+archived+' arquivadas e '+trash+' na lixeira.')
          setReceipt(label+' às '+new Date().toLocaleTimeString('pt-BR')+
            ' · Ativas '+active+' · Arquivadas '+archived+' · Lixeira '+trash)
        }
      }
      report({pending:'Alterações aguardando envio',saving:'Sincronizando…',saved:'Backup atualizado · Dados sincronizados',
        failed:syncFailure(result)}[phase])
    },900,()=>navigator.onLine)
    set('app')
    if(state.dirty)changed()
    queue.check()
  }
  useEffect(()=>{
    let unsubscribe,disposed=false
    attempt(async()=>{
      const previous=spaces?await storage.getItem('norven-workspace'):null
      legacy.current=await selectSpace('')
      if(spaces&&!legacy.current.owner){
        const info=await api('/local-content')
        offerLegacy(!!info?.exists)
      }
      const local=previous&&previous!=='original'&&previous!=='signed-out'?await selectSpace(previous):legacy.current
      const retain=await loadPreference()
      setKeep(retain)
      address(previous==='signed-out'?'':local.email||'')
      const auth=(await connect()).auth
      if(previous==='signed-out'||local.signedOut || local.remember===false || !retain)set('email')
      else if(local.ready && local.owner && local.email)await enter({id:local.owner,email:local.email},false,retain)
      else {
        const {data,error}=await auth.getSession()
        if(error)throw error
        if(data.session)await enter(data.session.user,false,retain)
        else set('email')
      }
    }).then(async()=>{
      if(!client||disposed)return
      unsubscribe=await listenForLogin(code=>{
        if(!disposed)receive.current(code)
      })
      if(disposed)unsubscribe?.()
    }).catch(()=>warn('Não foi possível abrir links neste aparelho. Reinicie o Nórven.'))
    // O Android pode congelar temporizadores ao sair do app.
    const retry=()=>{
      network(navigator.onLine)
      if(!navigator.onLine)return
      if(document.hidden)queue?.flush()
      else queue?.check()
    }
    const poll=setInterval(()=>{if(!document.hidden&&navigator.onLine)queue?.check()},15000)
    document.addEventListener('visibilitychange',retry)
    window.addEventListener('focus',retry)
    window.addEventListener('online',retry)
    window.addEventListener('offline',retry)
    return ()=>{disposed=true;clearInterval(poll);unsubscribe?.();window.removeEventListener('focus',retry);document.removeEventListener('visibilitychange',retry);window.removeEventListener('online',retry);window.removeEventListener('offline',retry);queue?.stop()}
  },[])
  const receive=React.useRef()
  receive.current=code=>{
    if(queue||!['email','reset','signup','sent','start'].includes(step))return
    attempt(async()=>{
      if(!code||!await storage.getItem('norven-session-code-verifier'))throw Error('link')
      const {data,error}=await client.auth.exchangeCodeForSession(code)
      if(error||!data.user)throw Error('link')
      address(data.user.email)
      if(data.redirectType==='recovery')return set('password')
      await enter(data.user)
    })
  }
  if(step==='app')return <Context.Provider value={{review,pending,email,status,date,online,renew,receipt,saving,verify,reconnect:()=>attempt(reconnect),busy:saving||busy,logout:()=>attempt(logout),password:()=>{warn('');set('password')},error}}>{children}</Context.Provider>
  async function submitOnce(form){
    if(submitting.current)return
    submitting.current=true
    try{await attempt(()=>submit(form))}finally{submitting.current=false}
  }
  async function submit(form){
    if(step==='start')return location.reload()
    if(step==='wrong')return logout()
    if(!navigator.onLine)throw Error('offline')
    const auth=client.auth
    if(step==='link'){
      const {data}=await auth.getUser()
      if(!data.user || data.user.email!==email)throw Error('auth')
      const include=hasLegacy&&!created&&!legacy.current.owner&&form.has('includeLocal')
      if(include&&!window.confirm('Vincular as notas locais anteriores e fazer backup em '+data.user.email+'?'))return
      return enter(data.user,true,keep,include)
    }
    const password=form.get('password')
    if(step==='signup'||step==='password'){
      if(!password||password.length<8)throw Error('short')
      if(password!==form.get('confirm'))throw Error('mismatch')
    }
    if(step==='password'){
      const {data,error}=await auth.updateUser({password})
      if(error)throw error
      if(queue)return set('app')
      return enter(data.user)
    }
    await remember(keep)
    const credentials={email:email.trim().toLowerCase(),password}
    if(step==='reset'){
      const {error}=await auth.resetPasswordForEmail(credentials.email,{redirectTo:callback})
      if(error)throw error
      return set('sent')
    }
    const {data,error}=step==='signup'
      ?await auth.signUp({...credentials,options:{emailRedirectTo:callback}})
      :await auth.signInWithPassword(credentials)
    if(error)throw error
    if(!data.session)return set('sent')
    setCreated(step==='signup')
    await enter(data.user)
  }
  return <Login {...{step,email,address,busy,error,keep,setKeep,renew,created,hasLegacy}} canExit={!!client} cancelPassword={queue?()=>{warn('');set('app')}:null}
    go={next=>{warn('');set(next)}} submit={submitOnce}
    google={()=>attempt(async()=>{await remember(keep);await startGoogle(client.auth)})}
    logout={()=>attempt(logout)} />
}
