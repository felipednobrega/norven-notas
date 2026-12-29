import React,{useState,useEffect,useRef} from "react"
import {History,Mic,Square,LockKeyhole} from "lucide-react"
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

export function Voice({onFile,toast,busy,setBusy}){
  const [active,mark]=useState(false),[seconds,tick]=useState(0)
  const current=useRef(),mounted=useRef(true)
  useEffect(()=>()=>{mounted.current=false;current.current?.stream.getTracks().forEach(t=>t.stop())},[])
  useEffect(()=>{
    if(!active)return
    const timer=setInterval(()=>tick(v=>v+1),1000)
    return ()=>clearInterval(timer)
  },[active])
  async function record(){
    if(active){if(current.current.state==="recording")current.current.stop();return}
    if(busy)return
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return toast("Gravação indisponível. Use Anexar para incluir um áudio.")
    setBusy(true)
    let stream
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true})
      if(!mounted.current){stream.getTracks().forEach(t=>t.stop());return}
      const recorder=current.current=new MediaRecorder(stream,{audioBitsPerSecond:64000})
      const chunks=[]
      let bytes=0,failed=false
      recorder.ondataavailable=e=>{
        if(e.data.size){chunks.push(e.data);bytes+=e.data.size}
        if(bytes>=18*1024*1024&&recorder.state==="recording")recorder.stop()
      }
      recorder.onerror=()=>{failed=true}
      recorder.onstop=async()=>{
        stream.getTracks().forEach(t=>t.stop())
        if(!mounted.current)return
        mark(false)
        const type=(recorder.mimeType||chunks[0]?.type||"audio/webm").split(";")[0]
        const ext=type.includes("mp4")?"m4a":type.includes("ogg")?"ogg":"webm"
        try{
          if(!bytes||failed)throw Error("Não foi possível concluir a gravação.")
          await onFile(new File(chunks,"Voz-"+Date.now()+"."+ext,{type}))
        }catch(e){toast(e.message)}
        finally{setBusy(false)}
      }
      recorder.start(1000);tick(0);mark(true)
    }catch{
      stream?.getTracks().forEach(t=>t.stop())
      setBusy(false);toast("Confira o acesso ao microfone nas permissões do aplicativo.")
    }
  }
  return <button type="button" disabled={busy&&!active} onClick={record} className="nv-voice">
    {active?<><Square size={15}/>Parar e anexar · {seconds}s</>:<><Mic size={16}/>Gravar áudio</>}
  </button>
}
