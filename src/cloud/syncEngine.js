import {baseline,fingerprint,pull} from './shared.js'

// Motor independente de React. Cada instância pertence a um único espaço.
// read() sempre retorna o estado atual; uma edição pode chegar durante qualquer
// await. persist() mescla campos sem descartar os avisos da fila.
export function createSyncEngine({auth,store,owner,api,metadata,snapshot,read,persist,onMerge,onReview=()=>{}}){
  let auditAt=0,waiting=false
  const review={choices:new Map(),show(items){
    waiting=true
    onReview(items,choices=>{review.choices=new Map(choices)})
  }}
  async function authorize(){
    const {data,error}=await auth.getSession()
    if(error&&error.status!==400&&error.status!==401)throw error
    if(data.session?.user?.id!==owner||read().owner!==owner)throw Error('reauth')
  }

  return async function synchronize({force=false}={}){
    if(waiting&&!force)throw Error('review')
    await authorize()
    const head=await store.head()
    const state=read()
    // Nunca substituir uma biblioteca já conhecida por uma cópia possivelmente
    // incompleta quando o servidor não consegue localizar a revisão.
    if(!head&&state.revision)throw Error('missing')
    let compare=head&&(force||head.revision!==state.revision||!state.base?.fingerprint)
    if(head&&!compare&&!state.dirty&&Date.now()>=auditAt){
      // Detecta gravações sem aviso da interface (inclusive encerramento
      // abrupto entre COMMIT e envio). A leitura não abre arquivos de mídia.
      const local=await metadata()
      compare=await fingerprint(local.tables)!==state.base.fingerprint
      if(!compare)auditAt=Date.now()+120000
    }
    let received=false
    if(compare){
      const result=await pull(store,head,owner,api,metadata,state.base,review)
      await persist({base:result.base,revision:head.revision,date:head.saved_at,
        dirty:!!(read().dirty||result.dirty),inFlight:null,migrating:false})
      auditAt=Date.now()+120000
      if(waiting){waiting=false;review.choices.clear();onReview([])}
      received=result.changed
      if(received)onMerge()
    }
    if(head&&!read().dirty)return {
      ...head,checked:!!compare,received,counts:read().base?.counts
    }

    // A cópia só é enviada após o download da revisão atual. Se outro
    // aparelho publicar primeiro, a atualização condicional falha e a fila
    // repete a leitura antes de tentar novamente.
    // A verificação manual continua lendo a cópia completa. Nas edições
    // comuns, evita ler, converter e enviar novamente todos os arquivos.
    const meta=!force&&head&&store.hasMedia?.(head.revision)?await metadata():null
    const plan=meta&&store.mediaPlan(head.revision,meta.tables)
    const local=plan?{format:'elo-mobile',version:1,created_at:Date.now(),tables:meta.tables,media:plan.media}:await snapshot().catch(e=>{
      if(e.message==='size'||e.message?.includes('64 MB'))throw Error('size')
      throw e
    })
    const files=new Set(local.media.map(m=>m.id))
    const {attachments=[],messages=[]}=local.tables
    if(attachments.some(x=>!files.has(x.id))||messages.some(x=>x.media_path&&!files.has(x.media_path))){
      throw Error('incomplete')
    }
    if(!plan&&local.media.some(m=>m.base64.length>28*1024**2))throw Error('size')
    const base=await baseline(local.tables)
    const blob=new Blob([JSON.stringify({...local,owner})],{type:'application/json'})
    await authorize()
    const inFlight=crypto.randomUUID()
    await persist({inFlight,dirty:true})
    let saved
    try{saved=await store.save(blob,head?.revision,inFlight,plan?.known)}
    catch(e){
      if(e.message==='conflict'||e.code==='23505')throw Error('retry')
      throw e
    }
    if(saved?.revision!==inFlight)throw Error('retry')
    // O botão manual confirma a publicação. Uma resposta perdida ou uma
    // alteração simultânea precisa de nova leitura antes do aviso de sucesso.
    if(force&&(await store.head())?.revision!==inFlight)throw Error('retry')
    await persist({base,revision:saved.revision,date:saved.saved_at,inFlight:null,migrating:false})
    // A fila só retira dirty se não entrou uma nova edição durante o envio.
    auditAt=Date.now()+120000
    return {...saved,checked:true,sent:true,received,counts:base.counts}
  }
}

export function syncFailure(error){
  const reason={
    review:'Há edições simultâneas. Abra Conta e backup para escolher o que manter.',
    size:'A cópia excede 45 MiB ou há um anexo acima de 21 MiB. Exporte uma cópia local.',
    incomplete:'Falta um arquivo neste aparelho. Use Sincronizar agora para tentar recuperá-lo.',
    missing:'A cópia da conta não foi encontrada. Seus dados locais foram preservados.',
    retry:'Outra gravação chegou. Tentaremos combinar as alterações novamente.',
    integrity:'O download não passou na verificação. Vamos baixar a cópia novamente.',
    workspace:'A cópia é incompatível com esta conta. Importação interrompida.'
  }
  return reason[error?.message]||'Sincronização pendente. Seus dados estão neste aparelho. Tentaremos novamente.'
}
