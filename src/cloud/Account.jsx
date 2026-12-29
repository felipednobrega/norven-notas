import React,{createContext,useContext,useEffect,useState} from 'react'
import {backupQueue,vault} from './backup.js'
import './account.css'

const url=import.meta.env.VITE_SUPABASE_URL
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const enabled=Boolean(url || key)
const Context=createContext(null)
const bridge=window.eloDesktop?.accountStorage
const desktopStorage={
  getItem:()=>bridge('read'),
  setItem:(_,value)=>bridge('write',value),
  removeItem:()=>bridge('remove')
}
let client,queue
export const changed=()=>queue?.change()

async function connect(){
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)||!key?.startsWith('sb_publishable_'))throw Error('config')
  const {createClient}=await import('@supabase/supabase-js')
  client=createClient(url,key,{
    global:{fetch:(input,options={})=>fetch(input,{...options,signal:options.signal??AbortSignal.timeout?.(90000)})},
    auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storage:bridge?desktopStorage:undefined,storageKey:'norven-session'}
  })
  return client
}

export function AccountPanel(){
  const account=useContext(Context)
  if(!account)return <p>Backup na nuvem indisponível nesta versão. Exporte uma cópia em Arquivos antes de desinstalar.</p>
  return <section className="nv-account">
    <h3>Conta e backup</h3><p>{account.email}</p>
    <p role="status">{account.online?account.status:'Sem internet. Suas notas ficam neste aparelho. Enviaremos as alterações quando a conexão voltar.'}</p>
    {account.renew && <button disabled={account.busy||!account.online} onClick={account.reconnect}>Confirmar e-mail para retomar o backup</button>}
    {account.error && <p role="alert">{account.error}</p>}
    {account.date && <p>Última cópia confirmada em {new Date(account.date).toLocaleString('pt-BR')}</p>}
    <button disabled={account.busy||!account.online||account.renew} onClick={()=>{changed();queue?.flush()}}>Fazer backup agora</button>
    <button disabled={account.busy} onClick={account.logout}>Sair da conta</button>
  </section>
}

export function Gate({children,api,embedded}){
  const [step,set]=useState('start'),[email,address]=useState(''),[token,code]=useState('')
  const [busy,lock]=useState(false),[error,warn]=useState(''),[status,report]=useState(''),[date,stamp]=useState()
  const [saving,working]=useState(false)
  const [online,network]=useState(navigator.onLine),[renew,reauth]=useState(false)
  const writes=React.useRef(Promise.resolve())
  const write=b=>{
    const body=JSON.stringify(b)
    writes.current=writes.current.catch(()=>{}).then(()=>api('/cloud-state',{method:'POST',body}))
    return writes.current
  }
  async function attempt(fn){
    lock(true);warn('')
    try{await fn()}catch(e){
      warn(e.message==='config'?'Configuração do Supabase incompleta.':e.status===429?'Aguarde um minuto antes de pedir outro código.':e.code==='otp_expired'?'Código inválido ou expirado. Peça outro código.':'Não foi possível concluir. Verifique a conexão e tente de novo.')
    }finally{lock(false)}
  }
  async function logout(){
    await writes.current
    const local=await api('/cloud-state')
    if(queue && local.dirty && !window.confirm('Ainda há alterações sem backup. Sair e mantê-las apenas neste aparelho?'))return
    if(local.owner)await write({...local,signedOut:true})
    queue?.stop();queue=null
    if(navigator.onLine)await Promise.race([client.auth.signOut({scope:'local'}).catch(()=>{}),new Promise(r=>setTimeout(r,2500))])
    if(bridge)await bridge('remove')
    else localStorage.removeItem('norven-session')
    location.reload()
  }
  async function reconnect(){
    await writes.current
    queue?.stop();queue=null
    code('');set('email')
  }
  async function enter(user,confirmed=false){
    const local=await api('/cloud-state')
    if(local.owner && local.owner!==user.id){set('wrong');return}
    address(user.email)
    if(!local.owner && !confirmed){set('link');return}
    const store=vault(client,user.id,embedded?'mobile':'desktop')
    const pendingKey='norven-pending-'+user.id
    let state={...local,owner:user.id,email:user.email,signedOut:false}
    if(!local.ready){
      const check=await client.auth.getUser()
      if(check.data.user?.id!==user.id)throw Error('auth')
      const remote=await store.head()
      if(!local.owner)await write(state)
      if(remote){
        const blob=await store.download(remote.revision)
        const body=new FormData()
        body.append('file',blob,embedded?'backup.elo-mobile':'backup.elo')
        await api('/backup/restore',{method:'POST',body})
      }
      state=await write({...state,ready:true,revision:remote?.revision,date:remote?.saved_at,dirty:!remote})
    }else if(local.signedOut || local.email!==user.email)await write(state)
    try{if(localStorage.getItem(pendingKey))state.dirty=true}catch{}
    reauth(false)
    stamp(state.date)
    report(state.date?'Backup automático ativo':'Preparando a primeira cópia…')
    queue=backupQueue(async()=>{
      const {data,error}=await client.auth.getSession()
      if(error && error.status!==400 && error.status!==401)throw error
      if(data.session?.user?.id!==state.owner)throw Error('reauth')
      // A previous commit may have succeeded just before losing connectivity.
      if(state.inFlight){
        const head=await store.head()
        if(head?.revision===state.inFlight){
          state={...state,revision:head.revision,date:head.saved_at}
        }else if((head?.revision??null)!==(state.revision??null))throw Error('conflict')
      }
      const blob=embedded?new Blob([JSON.stringify(await api('/backup'))],{type:'application/json'}):await fetch('/api/backup').then(r=>{
        if(!r.ok || !r.headers.get('content-disposition'))throw Error('backup')
        return r.blob()
      })
      state={...state,inFlight:crypto.randomUUID(),dirty:true}
      await write(state)
      const saved=await store.save(blob,state.revision,state.inFlight)
      state={...state,revision:saved.revision,date:saved.saved_at,inFlight:null}
      await write(state)
      return saved
    },(phase,result)=>{
      working(phase==='saving')
      if(result?.message==='reauth'){
        reauth(true)
        report('Confirme sua conta para enviar as alterações. As notas continuam disponíveis neste aparelho.')
        return
      }
      if(phase==='pending'||phase==='saved'){
        state={...state,dirty:phase==='pending'}
        // Protect the gap between a local edit and the asynchronous SQLite write.
        try{if(state.dirty)localStorage.setItem(pendingKey,'1')}catch{}
        write(state).then(()=>{
          if(!state.dirty && phase==='saved')try{localStorage.removeItem(pendingKey)}catch{}
        }).catch(()=>report('Falha ao registrar o estado do backup.'))
      }
      if(phase==='saved'){stamp(result.saved_at);reauth(false)}
      report({pending:'Alterações aguardando envio',saving:'Salvando na nuvem…',saved:'Backup atualizado',
        failed:result?.message==='size'?'Backup acima de 45 MiB. Exporte uma cópia local.':result?.message==='conflict'||result?.code==='23505'?'Outra instalação atualizou a cópia. Seus dados continuam locais. Exporte um backup antes de reinstalar.':'Backup pendente. Tentaremos novamente de forma automática.'}[phase])
    },12000,()=>navigator.onLine)
    set('app')
    if(state.dirty){changed();queue.flush()}
  }
  useEffect(()=>{
    attempt(async()=>{
      const local=await api('/cloud-state')
      let cached
      if(local.ready && !local.signedOut && !local.email){
        try{cached=JSON.parse(bridge?await bridge('read'):localStorage.getItem('norven-session'))}catch{}
      }
      const auth=(await connect()).auth
      if(local.signedOut){address(local.email||'');return set('email')}
      if(local.ready && local.owner){
        if(local.email)return enter({id:local.owner,email:local.email})
        if(cached?.user?.id===local.owner)return enter(cached.user)
      }
      const {data,error}=await auth.getSession()
      if(error)throw error
      if(data.session)await enter(data.session.user)
      else set('email')
    })
    const retry=()=>{network(navigator.onLine);if(navigator.onLine)queue?.flush()}
    document.addEventListener('visibilitychange',retry)
    window.addEventListener('online',retry)
    window.addEventListener('offline',retry)
    return ()=>{document.removeEventListener('visibilitychange',retry);window.removeEventListener('online',retry);window.removeEventListener('offline',retry);queue?.stop()}
  },[])
  if(step==='app')return <Context.Provider value={{email,status,date,online,renew,reconnect:()=>attempt(reconnect),busy:saving||busy,logout:()=>attempt(logout),error}}>{children}</Context.Provider>
  async function submit(){
    if(step==='start')return location.reload()
    if(step==='wrong')return logout()
    if(step==='link'){
      const {data}=await client.auth.getUser()
      if(!data.user || data.user.email!==email)throw Error('auth')
      return enter(data.user,true)
    }
    if(step==='email'){
      const {error}=await client.auth.signInWithOtp({email:email.trim()})
      if(error)throw error
      set('code')
    }else{
      let credentials={email:email.trim(),token:token.trim(),type:'email'}
      if(!/^\d{6,10}$/.test(credentials.token)){
        let link
        try{link=new URL(credentials.token)}catch{}
        if(!link || link.origin!==new URL(url).origin || link.pathname!=='/auth/v1/verify' ||
          !['signup','magiclink','email'].includes(link.searchParams.get('type')) || !link.searchParams.get('token')){
          warn('Copie o endereço do botão do e-mail original do Nórven e cole aqui.')
          return
        }
        credentials={token_hash:link.searchParams.get('token'),type:'email'}
      }
      const {data,error}=await client.auth.verifyOtp(credentials)
      if(error)throw error
      code('')
      if(data.user.email.toLowerCase()!==email.trim().toLowerCase()){
        await client.auth.signOut({scope:'local'})
        warn('O link pertence a outro e-mail. Solicite um novo acesso.')
        return
      }
      set('start')
      await enter(data.user)
    }
  }
  return <main className="nv-login"><form onSubmit={e=>{e.preventDefault();if(!busy)attempt(submit)}}>
    <img src="/norven.svg" alt="" width="52"/><strong>Nórven</strong>
    <h1>{{start:'Abrindo sua conta',email:'Entre no Nórven',code:'Confira seu e-mail',link:'Vincular este aparelho?',wrong:'Use a conta original'}[step]}</h1>
    {step==='email'&&<><p>Use seu e-mail. No primeiro acesso, vamos criar sua conta.</p>
      <label>E-mail<input required type="email" autoComplete="email" value={email} onChange={e=>address(e.target.value)} placeholder="voce@gmail.com"/></label></>}
    {step==='code'&&<><p>No e-mail enviado para {email}, pressione e segure o botão de confirmação e escolha “Copiar link”. Cole aqui sem abrir o link. Se recebeu um código, digite-o.</p><label>Link ou código<input type="password" required autoComplete="one-time-code" value={token} onChange={e=>code(e.target.value)}/></label></>}
    {step==='wrong'&&<p>Já há notas vinculadas a outra conta neste aparelho. Entre com ela para abrir seus dados.</p>}
    {step==='link'&&<p>Vou recuperar a cópia de {email} para este tipo de aparelho. Os registros locais existentes têm prioridade. Suas notas, perfil, mensagens e anexos serão incluídos nos próximos backups privados. Use somente sua conta pessoal neste aparelho.</p>}
    {error&&<p role="alert">{error}</p>}
    {(step!=='start'||error)&&<button disabled={busy}>{busy?'Aguarde…':{email:'Receber acesso por e-mail',code:'Entrar',link:'Vincular e recuperar',wrong:'Trocar conta',start:'Tentar novamente'}[step]}</button>}
    {step==='code'&&<button type="button" disabled={busy} onClick={()=>{set('email');code('');warn('')}}>Alterar e-mail ou pedir novo código</button>}
    {renew&&<button type="button" disabled={busy} onClick={()=>location.reload()}>Voltar às notas</button>}
    {(step==='link'||(step==='start'&&error&&client))&&<button type="button" disabled={busy} onClick={()=>attempt(logout)}>Sair</button>}
  </form></main>
}
