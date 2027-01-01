import React,{useRef,useState,useEffect} from 'react'
import {ScanLine,Link2,RotateCw} from 'lucide-react'

// A foto original fica somente na memória até o usuário anexar a digitalização.
export default function Scan({note,api,append,attach,follow,toast,busy,setBusy}){
  const [mode,show]=useState(''),[text,edit]=useState(''),[query,search]=useState('')
  const [rows,results]=useState([]),[progress,report]=useState('')
  const [image,setImage]=useState(null),[rot,rotate]=useState(0),[mono,toggle]=useState(true)
  const canvas=useRef(),job=useRef(0),panel=useRef()
  useEffect(()=>{
    if(!mode)return
    const frame=requestAnimationFrame(()=>panel.current?.scrollIntoView({block:'start'}))
    return ()=>cancelAnimationFrame(frame)
  },[mode,image,!!text])
  useEffect(()=>()=>{image?.close()},[image])
  useEffect(()=>{
    if(!image||mode!=='scan')return
    const el=canvas.current,c=el.getContext('2d')
    const scale=Math.min(1,2048/Math.max(image.width,image.height))
    const w=Math.max(1,Math.round(image.width*scale)),h=Math.max(1,Math.round(image.height*scale))
    el.width=rot%2?h:w;el.height=rot%2?w:h
    c.translate(el.width/2,el.height/2);c.rotate(Math.PI*rot/2)
    c.fillStyle='#fff';c.fillRect(-w/2,-h/2,w,h)
    c.filter=mono?'grayscale(1) contrast(1.45)':'none'
    c.drawImage(image,-w/2,-h/2,w,h)
  },[image,mode,rot,mono])
  useEffect(()=>{
    if(mode!=='links')return
    let live=true
    const t=setTimeout(()=>api('/notes?view=all&q='+encodeURIComponent(query)).then(r=>{
      if(live)results(r.notes.filter(x=>x.id!==note.id).slice(0,12))
    }).catch(e=>{if(live)toast(e.message)}),180)
    return ()=>{live=false;clearTimeout(t)}
  },[query,mode,note.id])
  async function pick(e){
    const file=e.target.files?.[0]
    if(!file)return
    e.target.value=''
    const id=++job.current
    try{
      if(file.size>20*1024**2)throw Error()
      const bitmap=await createImageBitmap(file)
      if(id!==job.current){bitmap.close();return}
      rotate(0);setImage(bitmap)
    }catch{toast('Escolha uma imagem compatível de até 20 MB.')}
  }
  async function recognize(){
    let worker,timer
    setBusy(true);report('Preparando leitura…')
    const id=++job.current
    try{
      const task=async()=>{
        const {createWorker}=await import('tesseract.js')
        const path=location.origin+'/ocr'
        worker=await createWorker('por',1,{workerPath:path+'/worker.js',corePath:path+'/core.js',
          langPath:path,gzip:false,workerBlobURL:false,cacheMethod:'none',logger:m=>{
            if(job.current===id&&m.status==='recognizing text')report('Lendo · '+Math.round(m.progress*100)+'%')
          }})
        if(job.current!==id){await worker.terminate();return}
        return (await worker.recognize(canvas.current)).data.text.trim()
      }
      const value=await Promise.race([task(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error()),90000)})])
      if(value)edit(value)
      else toast('Nenhum texto encontrado. Tente uma imagem mais nítida.')
    }catch{toast('Não foi possível ler o documento. Tente outra foto.')}
    finally{job.current++;clearTimeout(timer);worker?.terminate();report('');setBusy(false)}
  }
  async function save(){
    setBusy(true)
    try{
      const blob=await new Promise(resolve=>canvas.current.toBlob(resolve,'image/jpeg',.9))
      if(!blob)throw Error('Não foi possível digitalizar.')
      await attach(new File([blob],'Documento-'+Date.now()+'.jpg',{type:blob.type}))
      toast('Documento anexado.')
    }catch(e){toast(e.message)}finally{setBusy(false)}
  }
  const links=[...note.content.matchAll(/\[([^\]\n]{1,200})\]\(norven:([a-zA-Z0-9_-]{1,100})\)/g)]
  return <div className="nv-tools">
    <button disabled={busy} aria-expanded={mode==='scan'} onClick={()=>show(mode==='scan'?'':'scan')}><ScanLine size={15}/>Digitalizar</button>
    <button disabled={busy} aria-expanded={mode==='links'} onClick={()=>show(mode==='links'?'':'links')}><Link2 size={15}/>Vincular nota</button>
    {links.map(([_,title,id],i)=><button disabled={busy} key={i} onClick={()=>follow(id)}>↗ {title}</button>)}
    {mode==='links'&&<div className="nv-picker" ref={panel}>
      <input type="search" aria-label="Buscar nota para vincular" placeholder="Buscar nota" value={query} onChange={e=>search(e.target.value)}/>
      {rows.map(n=><button key={n.id} disabled={busy} onClick={()=>{
        append('['+(n.title||'Sem título').replace(/[\]\n]/g,' ')+'](norven:'+n.id+')');show('')
      }}>{n.title||'Sem título'}</button>)}
      {!rows.length&&<span>Nenhuma outra nota encontrada.</span>}
    </div>}
    {mode==='scan'&&<div className="nv-picker" ref={panel}>
      <label>Escolher imagem<input disabled={busy} type="file" accept="image/*" onChange={pick}/></label>
      <label>Fotografar<input disabled={busy} type="file" capture="environment" accept="image/*" onChange={pick}/></label>
      {image&&<>
        <canvas ref={canvas}/>
        <button disabled={busy} onClick={()=>rotate((rot+1)%4)}><RotateCw size={14}/>Girar</button>
        <button disabled={busy} aria-pressed={mono} onClick={()=>toggle(!mono)}>Preto e branco</button>
        <button disabled={busy} onClick={save}>Anexar digitalização</button>
        <button disabled={busy||!!text} onClick={recognize}>{progress||'Ler texto'}</button>
        {text&&<><textarea aria-label="Revisar texto reconhecido" value={text} onChange={e=>edit(e.target.value)}/>
          <button disabled={busy} onClick={()=>{append(text);edit('');show('')}}>Inserir texto</button>
          <button disabled={busy} onClick={()=>edit('')}>Descartar leitura</button></>}
      </>}
    </div>}
  </div>
}
