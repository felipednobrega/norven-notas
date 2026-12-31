import React,{useState,useEffect,useRef} from "react"
import {Mic,Square,Pause,Play,Trash2,RotateCcw,X} from "lucide-react"

const release=stream=>stream?.getTracks().forEach(track=>track.stop())
const clock=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,"0")).join(":")

// Cada solicitação tem um identificador próprio. Se o usuário cancelar enquanto
// o sistema pede permissão, um stream que chegar depois é fechado imediatamente.
export default function Voice({onFile,toast,busy,setBusy}){
  const [phase,setPhase]=useState("idle")
  const [elapsed,setElapsed]=useState(0)
  const session=useRef(null)
  useEffect(()=>()=>{const s=session.current;session.current=null;release(s?.stream)},[])
  useEffect(()=>{
    if(phase!=="recording")return
    const s=session.current
    const timer=setInterval(()=>setElapsed(s.duration+performance.now()-s.start),250)
    return ()=>clearInterval(timer)
  },[phase])
  function clear(){
    const s=session.current
    session.current=null
    release(s?.stream)
    setPhase("idle")
    setBusy(false)
  }
  async function attach(s){
    if(s.saving||session.current!==s)return
    s.saving=true
    setPhase("saving")
    try{
      await onFile(s.file)
      if(session.current===s)clear()
    }catch(e){
      if(session.current!==s)return
      s.saving=false
      setPhase("retry")
      toast(e.message||"Não foi possível anexar o áudio.")
    }
  }
  function stop(){
    const recorder=session.current?.recorder
    if(!recorder||recorder.state==="inactive")return
    setPhase("saving")
    recorder.stop()
  }
  function pause(){
    const s=session.current
    if(s.recorder.state==="recording"){
      s.recorder.pause()
      s.duration+=performance.now()-s.start
      setElapsed(s.duration)
      setPhase("paused")
    }else if(s.recorder.state==="paused"){
      s.recorder.resume()
      s.start=performance.now()
      setPhase("recording")
    }
  }
  async function record(){
    if(busy||session.current)return
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)
      return toast("Gravação indisponível. Use Anexar para incluir um áudio.")
    const s={duration:0}
    session.current=s
    setBusy(true)
    setPhase("request")
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true})
      if(session.current!==s){release(stream);return}
      s.stream=stream
      const options={audioBitsPerSecond:64000}
      const mime=["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus"].find(type=>MediaRecorder.isTypeSupported?.(type))
      if(mime)options.mimeType=mime
      const recorder=s.recorder=new MediaRecorder(stream,options)
      const chunks=[]
      let bytes=0
      recorder.ondataavailable=event=>{
        if(session.current!==s||!event.data.size)return
        chunks.push(event.data)
        bytes+=event.data.size
        // Guarde uma margem abaixo do limite de 21 MiB por anexo.
        if(bytes>=18*1024**2&&recorder.state!=="inactive"){
          stop()
          toast("Limite de tamanho atingido. Finalizando áudio.")
        }
      }
      recorder.onerror=()=>{
        if(session.current!==s)return
        clear()
        toast("A gravação foi interrompida. Verifique o microfone.")
      }
      recorder.onstop=()=>{
        release(stream)
        if(session.current!==s)return
        if(!bytes){clear();toast("Nenhum áudio capturado. Tente gravar novamente.");return}
        const type=(recorder.mimeType||chunks[0].type||"audio/webm").split(";")[0]
        const ext=type.includes("mp4")?"m4a":type.includes("ogg")?"ogg":"webm"
        s.file=new File(chunks,"Voz-"+Date.now()+"."+ext,{type})
        chunks.length=0
        attach(s)
      }
      recorder.start(1000)
      s.start=performance.now()
      setElapsed(0)
      setPhase("recording")
    }catch(e){
      if(session.current!==s)return
      clear()
      toast(({NotAllowedError:"Permita o uso do microfone nas configurações do aplicativo.",
        NotFoundError:"Nenhum microfone encontrado.",NotReadableError:"O microfone está ocupado ou indisponível."})[e.name]||"Não foi possível iniciar a gravação. Tente anexar um áudio.")
    }
  }
  if(phase==="idle")return <button type="button" disabled={busy} onClick={record} className="nv-voice"><Mic size={16}/>Gravar áudio</button>
  const paused=phase==="paused"
  return <div className="nv-recorder" role="group" aria-label="Gravação de áudio">
    {phase==="request"?<><span role="status">Aguardando microfone…</span><button onClick={clear}><X size={16}/>Cancelar</button></>:
      phase==="saving"?<span role="status">Anexando áudio…</span>:<>
        {phase==="retry"?<>
          <span role="alert">Áudio ainda não salvo</span>
          <button className="nv-voice" onClick={()=>attach(session.current)}><RotateCcw size={16}/>Tentar salvar</button>
        </>:<>
          <span className="nv-timer" role="timer">{paused?"Pausado":"Gravando"} · {clock(elapsed)}</span>
          <button className="nv-pause" onClick={pause}>{paused?<><Play size={16}/>Retomar</>:<><Pause size={16}/>Pausar</>}</button>
          <button className="nv-voice" onClick={stop}><Square size={14} fill="currentColor"/>Parar e anexar</button>
        </>}
        <button aria-label="Descartar áudio" title="Descartar áudio" onClick={()=>{if(window.confirm("Descartar este áudio sem salvar?"))clear()}}><Trash2 size={17}/></button>
      </>}
  </div>
}
