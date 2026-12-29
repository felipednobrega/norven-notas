import { Capacitor } from '@capacitor/core'

export const callback='com.elo.notas://auth/callback'
const bridge=window.eloDesktop?.accountStorage
const sessionKey='norven-session'
const preference='norven-preferences'
const memory=new Map()
let persistent=true
const disk=bridge?{
  getItem:key=>bridge('read',null,key),
  setItem:(key,value)=>bridge('write',value,key),
  removeItem:key=>bridge('remove',null,key)
}:localStorage
export const loadPreference=async()=>persistent=(await disk.getItem(preference))!=='temporary'
export async function remember(value){
  await disk.setItem(preference,value?'remember':'temporary')
  if(!value)await disk.removeItem(sessionKey)
  persistent=value
}
export const storage={
  getItem:key=>key===sessionKey&&!persistent?memory.get(key)??null:disk.getItem(key),
  setItem(key,value){
    if(key===sessionKey&&!persistent){memory.set(key,value);return}
    return disk.setItem(key,value)
  },
  removeItem(key){memory.delete(key);return disk.removeItem(key)}
}
export async function clearSession(){
  await storage.removeItem(sessionKey)
  await storage.removeItem(sessionKey+'-code-verifier')
}

export async function startGoogle(auth){
  const {data,error}=await auth.signInWithOAuth({provider:'google',options:{redirectTo:callback,skipBrowserRedirect:true}})
  if(error)throw error
  const url=new URL(data.url)
  if(url.origin!==new URL(import.meta.env.VITE_SUPABASE_URL).origin || url.pathname!=='/auth/v1/authorize')throw Error('config')
  if(Capacitor.isNativePlatform()){
    const {Browser}=await import('@capacitor/browser')
    return Browser.open({url:data.url})
  }
  window.open(data.url,'_blank','noopener,noreferrer')
}

export async function listenForLogin(handle){
  let last
  function receive(raw){
    if(!raw || raw===last || !raw.startsWith(callback+'?')&&!raw.startsWith(callback+'#'))return
    last=raw
    const code=new URL(raw).searchParams.get('code')
    if(Capacitor.getPlatform()==='ios')import('@capacitor/browser').then(({Browser})=>Browser.close()).catch(()=>{})
    handle(code)
  }
  if(window.eloDesktop?.onAuthUrl)return window.eloDesktop.onAuthUrl(receive)
  if(Capacitor.isNativePlatform()){
    const {App}=await import('@capacitor/app')
    const listener=await App.addListener('appUrlOpen',event=>receive(event.url))
    receive((await App.getLaunchUrl())?.url)
    return ()=>listener.remove()
  }
}

export function friendlyError(e){
  if(e.status>=500)return 'O serviço de login não respondeu corretamente. Tente novamente em instantes.'
  if(e.status===429){
    const seconds=e.message?.match(/after (\d+) seconds?/i)?.[1]
    if(seconds)return 'Aguarde '+seconds+' s antes de pedir outro envio. Confira a mensagem mais recente.'
    if(e.code==='over_email_send_rate_limit'||/email rate limit/i.test(e.message)){
      return 'O Nórven atingiu o limite de envio de e-mails. Tente mais tarde ou entre com sua senha se já tiver uma conta.'
    }
    return 'Muitas solicitações em pouco tempo. Aguarde um pouco antes de tentar de novo.'
  }
  return ({
    workspace:'Não foi possível abrir o banco desta conta. Seus dados continuam separados. Reinicie o Nórven.',
    email_address_not_authorized:'O serviço de e-mail ainda não envia mensagens para este endereço. Entre em contato com o suporte do Nórven.',
    email_exists:'Este e-mail já tem conta. Volte ao login para entrar.',
    config:'Configuração do Supabase incompleta.',
    invalid_credentials:'E-mail ou senha incorretos. Se você usava o link de acesso, escolha “Criar ou redefinir senha”.',
    email_not_confirmed:'Confirme o cadastro no link enviado ao seu e-mail. Confira Atualizações e Spam.',
    user_already_exists:'Este e-mail já tem conta. Entre ou redefina a senha.',
    weak_password:'Escolha uma senha mais forte, com pelo menos 8 caracteres.',
    same_password:'Escolha uma senha diferente da atual.',
    link:'Link inválido ou expirado. Peça outro e abra o mais recente neste aparelho.',
    offline:'Conecte-se à internet para entrar ou alterar a senha.',
    mismatch:'As senhas precisam ser iguais.',
    short:'Use pelo menos 8 caracteres na nova senha.'
  })[e.code||e.message] || 'Não foi possível concluir. Confira a conexão e tente de novo.'
}
