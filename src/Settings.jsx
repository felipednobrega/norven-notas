import React,{useRef,useLayoutEffect,useState} from 'react'
import {SlidersHorizontal,UserRound,Cloud,FolderOpen,Network,ChevronRight,HardDrive,
  ShieldCheck,Upload,Download,ArrowUpRight,FileText,BookOpen,FileDown} from 'lucide-react'
import {Modal} from './UiPrimitives.jsx'
import {AppearanceSettings} from './Appearance.jsx'
import {AccountPanel} from './cloud/Account.jsx'
import ProfileSettings,{Avatar} from './profile/ProfileSettings.jsx'
import {ServiceSettings} from './LegacyConnection.jsx'
import {api,web,embedded,isMobile,nativeExport} from './localApi.js'
import './settings.css'

const sections=[
  ['general','Geral',SlidersHorizontal],
  ['profile','Perfil',UserRound],
  ['account','Conta',Cloud],
  ['files','Arquivos',FolderOpen],
  ...web?[]:[['connect','Conexões',Network]]
]

// O formulário de perfil continua montado ao trocar de seção para preservar
// a edição. A navegação permanece visível, só o conteúdo tem rolagem.
export default function Settings({pane,setPane,appearance,storage,profile,setProfile,
  refresh,toast,busy,setBusy,backup,setName,setModal}){
  const content=useRef(null)
  const [exporting,setExporting]=useState(false)
  const [dirty,setDirty]=useState(false)
  useLayoutEffect(()=>{content.current.scrollTop=0},[pane])
  const canLeave=()=>!dirty||window.confirm('Descartar as alterações não salvas do perfil?')
  const close=()=>{if(canLeave())setModal('')}
  return <Modal title="Configurações" close={close} className="nv-settings">
    <div className="prefs-layout">
      <div className="prefs-rail">
        <nav className="settings-sections" aria-label="Seções de configurações">
          {sections.map(([key,label,Icon])=>
            <button key={key} type="button" data-section={key} aria-pressed={pane===key}
              onClick={()=>setPane(key)}>
              <Icon aria-hidden size={18}/><span>{label}</span>
              {key==='profile'&&dirty&&<i aria-label="Alterações pendentes"/>}
            </button>)}
        </nav>
        <small><img src="/norven.svg" width="20" height="20" alt=""/>Nórven 1.6.6</small>
      </div>
      <div className="form prefs-body" ref={content} tabIndex={0} role="region"
        aria-label={sections.find(([id])=>pane===id)?.[1]}>
        {pane==='general'&&<>
          <AppearanceSettings {...appearance}/>
          <button className="prefs-identity" onClick={()=>setPane('profile')}>
            <Avatar profile={profile}/>
            <span><b>{profile.nickname||profile.name||'Meu perfil'}</b>
              <small>Editar foto, nome e apelido</small></span>
            <ChevronRight size={18}/>
          </button>
        </>}
        <div hidden={pane!=='profile'}>
          <ProfileSettings api={api} toast={toast} onDirty={setDirty}
            onChanged={saved=>{setProfile(saved);refresh()}}/>
        </div>
        {pane==='account'&&<AccountPanel/>}
        {pane === "files" && (
              <>
                <div className="storage-card">
                  <HardDrive size={26} />
                  <div>
                    <h3>{web ? "Neste navegador" : "Neste dispositivo"}</h3>
                    <p>{web ? "Salvas só neste navegador. Exporte um backup antes de limpar os dados do site." : "Notas salvas automaticamente"}</p>
                    <div className="storage-stats">
                      <b>{storage?.notes ?? "—"} notas</b>
                      <b>{storage?.messages ?? "—"} mensagens</b>
                      <b>
                        {storage
                          ? (storage.bytes / 1024 / 1024).toLocaleString(
                              "pt-BR",
                              {
                                minimumFractionDigits: 1,
                                maximumFractionDigits: 1,
                              },
                            )
                          : "—"}{" "}
                        MB de dados
                      </b>
                    </div>
                    <span
                      className="integrity"
                      data-ok={storage?.integrity === "ok"}
                    >
                      <ShieldCheck size={13} />
                      {storage?.integrity === "ok"
                        ? "Integridade verificada"
                        : storage
                          ? "Verifique seu armazenamento"
                          : "Verificando…"}
                    </span>
                  </div>
                </div>
                <h3>Importação e backup</h3>
                <a
                  className="import-option"
                  aria-disabled={busy||exporting}
                  href={embedded ? "#backup" : "/api/backup"}
                  onClick={
                    embedded
                      ? async (e) => {
                          e.preventDefault();
                          if(busy||exporting)return;
                          setExporting(true);
                          try {
                            await nativeExport("backup");
                          } catch (error) {
                            toast(error.message);
                          } finally {
                            setExporting(false);
                          }
                        }
                      : undefined
                  }
                >
                  <Download size={20} />
                  <span>
                    {exporting?"Exportando…":"Exportar backup completo"}
                    <small>
                      {embedded
                        ? "Arquivo .elo-mobile com notas e anexos deste aparelho"
                        : "Notas, mensagens e anexos em um arquivo .elo"}
                    </small>
                  </span>
                  <ArrowUpRight size={16} />
                </a>
                <button
                  className="import-option"
                  disabled={busy||exporting}
                  onClick={() => backup.current.click()}
                >
                  <Upload size={20} />
                  <span>
                    {busy
                      ? "Importando…"
                      : embedded
                        ? "Importar backup .elo-mobile"
                        : "Importar backup .elo"}
                    <small>
                      Preserva suas notas atuais e evita duplicações
                    </small>
                  </span>
                  <ArrowUpRight size={16} />
                </button>
                <button
                  className="import-option"
                  onClick={() => {
                    if(!canLeave())return;
                    setName("");
                    setModal("import");
                  }}
                >
                  <FileText size={20} />
                  <span>
                    Importar nota ou conversa<small>Arquivos .txt e .md</small>
                  </span>
                  <ArrowUpRight size={16} />
                </button>
                {window.eloDesktop?.openDataFolder && (
                  <button
                    className="import-option"
                    onClick={() => window.eloDesktop.openDataFolder()}
                  >
                    <BookOpen size={20} />
                    <span>
                      Abrir pasta de dados
                      <small>Banco, mídias e sessão neste computador</small>
                    </span>
                    <ArrowUpRight size={16} />
                  </button>
                )}
                <div className="export-tip">
                  <FileDown size={21} />
                  <div>
                    <b>Quer salvar só uma nota?</b>
                    <p>
                      Abra a nota e escolha{" "}
                      <strong>{isMobile ? "PDF" : "Exportar PDF"}</strong> ou{" "}
                      <strong>{isMobile ? "Texto" : "Baixar texto"}</strong>{" "}
                      (.md). O backup guarda todos os cadernos e anexos locais.
                    </p>
                  </div>
                </div>
              </>
            )}
        {pane==='connect'&&!web&&<>
          <p className="prefs-note">Para manter suas notas iguais em outros aparelhos, use a mesma conta do Nórven.</p>
          <button className="secondary" onClick={()=>setPane('account')}><Cloud size={17}/>Conta e sincronização</button>
          <details className="prefs-service">
            <summary>Serviço de conexão antigo</summary>
            <ServiceSettings toast={toast} refresh={refresh}/>
          </details>
        </>}
        <small className="prefs-version">Nórven 1.6.6</small>
      </div>
    </div>
  </Modal>
}
