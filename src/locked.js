const prefix="norven-lock:1:"
const encode=b=>btoa(Array.from(new Uint8Array(b),x=>String.fromCharCode(x)).join(""))
const decode=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0))
const utf=new TextEncoder()
export const isLocked=n=>n?.kind==="text"&&n.content?.startsWith(prefix)&&n.title==="Nota protegida"
async function keyFor(password,salt){
  const key=await crypto.subtle.importKey("raw",utf.encode(password),"PBKDF2",false,["deriveKey"])
  return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",iterations:600000,salt},key,{name:"AES-GCM",length:256},false,["encrypt","decrypt"])
}
export async function seal(password,content){
  if(password.length<12)throw Error("Use pelo menos 12 caracteres.")
  const salt=crypto.getRandomValues(new Uint8Array(16))
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},await keyFor(password,salt),utf.encode(content))
  return prefix+[salt,iv,encrypted].map(encode).join(":")
}
export async function unseal(password,value){
  const [salt,iv,bytes]=value.slice(prefix.length).split(":").map(decode)
  if(salt.length!==16||iv.length!==12)throw Error("Formato inválido")
  return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv},await keyFor(password,salt),bytes))
}
