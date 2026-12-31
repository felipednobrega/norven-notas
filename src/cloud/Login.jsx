import {Mark} from '../Appearance.jsx'
import React,{useEffect,useState} from 'react'
import {ArrowRight,Eye,EyeOff,MailCheck} from 'lucide-react'

const titles={
  email:'Entrar no Nórven',signup:'Criar sua conta',reset:'Criar ou redefinir senha',
  password:'Definir nova senha',sent:'Confira seu e-mail',start:'Abrindo sua conta',
  link:'Vincular este aparelho?',wrong:'Use a conta original'
}
const actions={
  email:'Entrar',signup:'Criar conta',reset:'Enviar link',password:'Salvar senha',
  start:'Tentar novamente',link:'Vincular e recuperar',wrong:'Trocar conta'
}
export function Login({step,go,email,address,busy,error,keep,setKeep,submit,google,logout,renew,canExit,cancelPassword,created,hasLegacy}){
  const [show,toggle]=useState(false)
  const [provider,available]=useState(null)
  useEffect(()=>{
    if(step!=='email')return
    let active=true
    const check=()=>fetch(new URL('/auth/v1/settings',import.meta.env.VITE_SUPABASE_URL),{
      headers:{apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY},signal:AbortSignal.timeout?.(6000)
    }).then(r=>r.json()).then(data=>{if(active)available(!!data.external?.google)}).catch(()=>{if(active)available(null)})
    check()
    window.addEventListener('online',check)
    return ()=>{active=false;window.removeEventListener('online',check)}
  },[step])
  useEffect(()=>toggle(false),[step])
  const signIn=step==='email',create=step==='signup',update=step==='password'
  const back=()=>go('email')
  return <main className="nv-login"><form key={step} onSubmit={e=>{
    e.preventDefault()
    if(!busy)submit(new FormData(e.currentTarget))
  }}>
    <header><Mark size={40}/><strong>Nórven</strong></header>
    <h1>{created&&['link','wrong'].includes(step)?'Conta criada':titles[step]}</h1>
    {signIn&&<p>Suas notas e lembretes em um só lugar.</p>}
    {create&&<p>Confira se o e-mail é seu. Você precisará dele para recuperar sua senha.</p>}
    {step==='reset'&&<p>Usava um link para entrar ou esqueceu sua senha? Enviaremos um link para definir uma nova senha neste aparelho.</p>}
    {update&&<p>Escolha uma senha para {email}.</p>}
    {step==='sent'&&<><MailCheck aria-hidden size={32}/><p>Se o endereço puder receber o link, ele chegará em <b>{email}</b>. Abra a mensagem mais recente neste aparelho e permita abrir o Nórven. Confira também Atualizações e Spam.</p></>}
    {step==='wrong'&&<p>As notas neste aparelho estão vinculadas a outra conta. Entre com a conta original.</p>}
    {step==='link'&&<>
      <p>O Nórven vai abrir um espaço separado para <b>{email}</b>, recuperar o backup dessa conta, se houver, e ativar o backup automático. As outras contas ficam separadas.</p>
      {hasLegacy&&!created&&<label className="nv-keep"><input type="checkbox" name="includeLocal"/>Incluir notas e arquivos locais antigos que ainda não têm conta</label>}
    </>}
    {(signIn||create||step==='reset')&&<label>E-mail<input required type="email" name="email" autoComplete="username" autoCapitalize="none" value={email} onChange={e=>address(e.target.value)} placeholder="voce@gmail.com"/></label>}
    {(signIn||create||update)&&<label>{signIn?'Senha':'Nova senha'}
      <span className="nv-pass"><input required type={show?'text':'password'} name="password" autoComplete={signIn?'current-password':'new-password'} placeholder={signIn?'Sua senha':'Pelo menos 8 caracteres'}/>
        <button type="button" aria-label={show?'Ocultar senha':'Mostrar senha'} onClick={()=>toggle(!show)}>{show?<EyeOff size={19}/>:<Eye size={19}/>}</button>
      </span></label>}
    {(create||update)&&<label>Confirmar senha<input required type={show?'text':'password'} name="confirm" autoComplete="new-password" placeholder="Repita a senha"/></label>}
    {(signIn||create||step==='reset')&&<label className="nv-keep"><input type="checkbox" checked={keep} onChange={e=>setKeep(e.target.checked)}/>Manter conectado</label>}
    {error&&<p role="alert">{error}</p>}
    {actions[step]&&(step!=='start'||error)&&<button type="submit" disabled={busy}>{busy?'Aguarde…':created&&step==='link'?'Abrir minha conta':actions[step]}<ArrowRight size={17}/></button>}
    {signIn&&<>
      <button type="button" className="nv-text" disabled={busy} onClick={()=>go('reset')}>Criar ou redefinir senha</button>
      <button type="button" className="nv-other" disabled={busy||!provider} onClick={google}>Entrar com Google</button>
      {provider===false&&<small>Google ainda indisponível. Use o e-mail e a senha do Nórven.</small>}
      {provider&&<small>Use o mesmo e-mail verificado para acessar suas notas.</small>}
      <footer>Primeira vez aqui? <button type="button" className="nv-text" disabled={busy} onClick={()=>go('signup')}>Criar conta</button></footer>
    </>}
    {['signup','reset','sent'].includes(step)&&<button type="button" className="nv-text" disabled={busy} onClick={back}>Voltar ao login</button>}
    {renew&&!update&&<button type="button" className="nv-other" disabled={busy} onClick={()=>location.reload()}>Voltar às notas</button>}
    {update&&cancelPassword&&<button type="button" className="nv-text" disabled={busy} onClick={cancelPassword}>Cancelar</button>}
    {((update&&!cancelPassword)||step==='link'||(step==='start'&&error&&canExit))&&<button type="button" className="nv-other" disabled={busy} onClick={logout}>Sair</button>}
  </form></main>
}
