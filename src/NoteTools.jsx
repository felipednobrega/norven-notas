import React,{useState,useEffect,useRef} from "react"
import {History,LockKeyhole} from "lucide-react"
import {seal,unseal} from "./locked.js"

export function LockedNote({note,Modal,api,book,refresh,close}){
  const [password,key]=useState(""),[confirm,repeat]=useState("")
  const [text,edit]=useState(""),[original,setOriginal]=useState("")
  const [opened,unlock]=useState(!note),[busy,lock]=useState(false),[error,warn]=useState("")
  function leave(){
    if(!busy&&(text===original||window.confirm("Descartar as alterações ainda não salvas?")))close()
  }
  async function submit(e){
    e.preventDefault()
    if(busy)return
    warn("");lock(true)
    try{
      if(!opened){
        const plain=await unseal(password,note.content)
        edit(plain);setOriginal(plain);unlock(true)
        return
      }
      if(!note && password!==confirm)throw Error("As senhas são diferentes.")
      if(!text.trim())throw Error("Escreva o conteúdo da nota.")
      const content=await seal(password,text)
      await api(note?"/notes/"+note.id:"/notes",{method:note?"PATCH":"POST",body:JSON.stringify(
        note?{content}:{title:"Nota protegida",kind:"text",content,notebook_id:book}
      )})
      refresh();close()
    }catch(e){warn(opened?e.message:"Senha incorreta ou conteúdo danificado.")}
    finally{lock(false)}
  }
  return <Modal title="Nota protegida" close={leave}>
    <form className="form nv-private" onSubmit={submit}>
      {!note&&<p>A senha protege o texto desta nota. Guarde-a em local seguro. Não é possível recuperá-la pelo e-mail.</p>}
      {(!opened||!note)&&<label>Senha<input type="password" required autoComplete={note?"current-password":"new-password"} minLength={12} value={password} onChange={e=>key(e.target.value)} placeholder="Mínimo de 12 caracteres"/></label>}
      {!note&&<label>Repita a senha<input type="password" required autoComplete="new-password" value={confirm} onChange={e=>repeat(e.target.value)}/></label>}
      {opened&&<label>Texto protegido<textarea required disabled={busy} maxLength={150000} rows={8} spellCheck={false} autoComplete="off" value={text} onChange={e=>edit(e.target.value)}/></label>}
      {opened&&note&&<Versions api={api} id={note.id} restore={async row=>edit(await unseal(password,row.content))} protectedNote/>}
      {error&&<p role="alert">{error}</p>}
      <button className="primary" disabled={busy}><LockKeyhole size={16}/>{busy?"Aguarde…":opened?"Salvar e bloquear":"Desbloquear"}</button>
    </form>
  </Modal>
}

export function Versions({id,api,restore,protectedNote=false}){
  const [rows,show]=useState(null),[error,warn]=useState("")
  async function toggle(){
    warn("")
    if(rows)return show(null)
    try{show(await api("/notes/"+id+"/history"))}
    catch{warn("Falha ao abrir o histórico.")}
  }
  return <div className="nv-versions">
    <button type="button" aria-expanded={!!rows} onClick={toggle}><History size={16}/>Histórico</button>
    {rows&&<div>
      <p>{rows.length?"Últimas versões do texto. Toque para restaurar.":"Ainda não há versões anteriores."}</p>
      {rows.map(row=><button key={row.id} type="button" onClick={async()=>{
        if(!window.confirm("Restaurar esta versão no editor?"))return
        try{await restore(row);show(null)}catch{warn("Falha ao recuperar a versão.")}
      }}>
        <time>{new Date(row.saved_at).toLocaleString("pt-BR")}</time>
        {!protectedNote&&<span>{row.title} · {row.content.slice(0,100)}</span>}
      </button>)}
    </div>}
    {error&&<p role="alert">{error}</p>}
  </div>
}
