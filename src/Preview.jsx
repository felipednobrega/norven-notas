import React,{useState,useEffect,useRef} from 'react'
import {mobileStorage,embedded} from './localApi.js'

// Uma página por vez, sem executar scripts ou carregar fontes externas do PDF.
let renders=Promise.resolve()
async function renderPDF(url,canvas,active){
  if(!active())return
  const [pdf,worker]=await Promise.all([import('pdfjs-dist/build/pdf.mjs'),import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  if(!active())return
  pdf.GlobalWorkerOptions.workerSrc=worker.default
  const job=pdf.getDocument({url,isEvalSupported:false,disableFontFace:true,maxImageSize:16000000,
    stopAtErrors:true,onPassword:undefined})
  job.onPassword=()=>job.destroy()
  try{
    const doc=await job.promise
    if(!active())return
    const page=await doc.getPage(1)
    const {width,height}=page.getViewport({scale:1})
    const viewport=page.getViewport({scale:680/Math.max(width,height)})
    if(!active())return
    canvas.width=viewport.width;canvas.height=viewport.height
    await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise
  }finally{await job.destroy()}
}

export default function Preview({id,mime,open}){
  const ref=useRef(),canvas=useRef()
  const [url,set]=useState(''),[failed,fail]=useState(false)
  const pdf=mime==='application/pdf',video=mime.startsWith('video/')
  useEffect(()=>{
    let live=true
    const visible=new IntersectionObserver(async entries=>{
      if(!entries.some(e=>e.isIntersecting))return
      visible.disconnect()
      try{
        const source=embedded?await (await mobileStorage()).mobileMediaUrl(id):'/api/media/'+encodeURIComponent(id)
        if(!live)return
        if(!source)throw Error()
        if(pdf){
          renders=renders.then(()=>renderPDF(source,canvas.current,()=>live)).catch(()=>{if(live)fail(true)})
        }else set(source)
      }catch{if(live)fail(true)}
    },{rootMargin:'140px'})
    visible.observe(ref.current)
    return ()=>{live=false;visible.disconnect()}
  },[id,pdf])
  return <button ref={ref} className="nv-preview" onClick={open} aria-label="Abrir nota com anexo">
    {failed?'Ver anexo':pdf?<canvas ref={canvas}/>:url&&(video?
      <video src={url+'#t=0.1'} playsInline muted preload="metadata" onError={()=>fail(true)}/>:
      <img src={url} alt="" loading="lazy" onError={()=>fail(true)}/>)}
    {pdf&&<small>PDF</small>}{video&&<small>Vídeo</small>}
  </button>
}
