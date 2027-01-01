import React,{useState} from 'react'

function Value({field,value}){
  if(field==='Foto'){
    return typeof value==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(value)
      ?<img width="64" height="64" src={value} alt="Foto de perfil"/>:<span>Sem foto</span>
  }
  return <span className="nv-version-text">{value||'Em branco'}</span>
}

// A escolha só vale para o par exibido. O motor faz nova leitura antes de aplicá-la.
export default function ConflictReview({review,disabled,verify}){
  const [choices,setChoices]=useState(new Map())
  const [position,move]=useState(0)
  const {items,apply}=review
  const index=Math.min(position,items.length-1)
  const item=items[index]
  const missing=items.filter(i=>!choices.has(i.key)).length
  return <div className="nv-review">
    <strong>Revisar alterações · {index+1} de {items.length}</strong>
    <p>Escolha qual versão manter em todos os aparelhos. A sincronização aguarda sua decisão.</p>
    <fieldset disabled={disabled}>
      <legend>{item.label} · {item.field}</legend>
      {['local','remote'].map((side,i)=>{
        const time=i?item.remoteTime:item.localTime
        return <label key={side} data-active={choices.get(item.key)===side}>
          <input type="radio" name="sync-choice" checked={choices.get(item.key)===side}
            onChange={()=>setChoices(new Map(choices).set(item.key,side))}/>
          <b>{i?'Na conta':'Neste aparelho'}</b>
          {time>0&&<small>{new Date(time).toLocaleString('pt-BR')}</small>}
          <Value field={item.field} value={item.values[i]}/>
        </label>
      })}
    </fieldset>
    {items.length>1&&<div>
      <button disabled={!index} onClick={()=>move(index-1)}>Anterior</button>
      <button disabled={index===items.length-1} onClick={()=>move(index+1)}>Próxima</button>
    </div>}
    <button disabled={disabled||missing>0} onClick={()=>{apply(choices);verify()}}>
      {missing?'Falta escolher · '+missing:'Aplicar e sincronizar'}
    </button>
  </div>
}
