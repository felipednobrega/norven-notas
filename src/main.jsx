import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useLayoutEffect,
} from "react";
import {LockedNote,Versions,Voice} from './NoteTools.jsx'
import {isLocked} from './locked.js'
import { createRoot } from "react-dom/client";
import {Gate,AccountPanel,enabled,changed as cloudChange} from './cloud/Account.jsx'
import {
  Link2,
  Plus,
  Search,
  FileText,
  Star,
  BookOpen,
  MessageCircle,
  Inbox,
  Settings2,
  ChevronRight,
  ArrowUpRight,
  X,
  Check,
  CheckCheck,
  Upload,
  Download,
  Paperclip,
  ShieldCheck,
  HardDrive,
  WifiOff,
  Loader2,
  FileDown,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "./styles.css";
import Agenda from "./reminders/Agenda.jsx";
import ProfileSettings from "./profile/ProfileSettings.jsx";
import EmailNoteButton from "./profile/EmailNoteButton.jsx";
import { emptyProfile } from "./profile/model.js";
import { CalendarDays, Clock3 } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import {
  errorMessage,
  withDeadline,
  getStartupPhase,
} from "./mobile/startup.js";
import InboxView from "./Inbox.jsx";
import Library from "./Library.jsx";
import { Brand, AppearanceSettings, useAppearance } from "./Appearance.jsx";
import "./theme.css";
import {
  readCompleteNote,
  fileName,
  parseNoteFile,
  markdown,
  downloadFile,
} from "./documents.js";
const isMobile = Capacitor.isNativePlatform();
const web = import.meta.env.MODE === "web";
const embedded = isMobile || web;
if (isMobile) document.documentElement.classList.add("native-mobile");
let nativeStorage;
async function mobileStorage() {
  if (!nativeStorage)
    nativeStorage = import("./mobile/storage.js")
      .then(async (m) => {
        await m.initMobileStorage();
        return m;
      })
      .catch((error) => {
        nativeStorage = null;
        throw error;
      });
  return nativeStorage;
}
async function nativeExport(kind, id) {
  await mobileStorage();
  const m = await import("./mobile/export.js");
  return kind === "backup"
    ? m.exportMobileBackup()
    : m.exportMobileNote(id, kind);
}

async function api(p, o = {}) {
  const result=await requestLocal(p,o)
  if(o.method && o.method!=='GET' && p!=='/cloud-state')cloudChange()
  return result
}
async function requestLocal(p, o = {}) {
  if (embedded) {
    if (p.startsWith("/whatsapp/")) {
      const sync = await import("./mobile/sync.js");
      return sync.remoteApi(p, o);
    }
    return (await mobileStorage()).mobileApi(p, o);
  }
  let r;
  try {
    r = await fetch("/api" + p, {
      ...o,
      headers:
        o.body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" },
    });
  } catch {
    throw Error(
      "O serviço local não respondeu. Reabra o aplicativo se o problema continuar.",
    );
  }
  let d;
  try {
    d = await r.json();
  } catch {
    throw Error(
      "O serviço local retornou uma resposta inválida. Tente novamente.",
    );
  }
  if (!r.ok) throw Error(d.error || "Não foi possível concluir.");
  return d;
}
const post = (p, b = {}) => api(p, { method: "POST", body: JSON.stringify(b) }),
  patch = (p, b) => api(p, { method: "PATCH", body: JSON.stringify(b) });
const date = (t) =>
    new Date(t).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }),
  time = (t) =>
    new Date(t).toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
function Btn({ icon: I, label, onClick, pressed }) {
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <I size={18} fill={pressed ? "currentColor" : "none"} />
    </button>
  );
}
function Modal({ title, children, close, wide, side }) {
  const ref = useRef(),
    closeRef = useRef(close);
  closeRef.current = close;
  // On mobile the keyboard may shrink only the visual viewport, not the CSS viewport.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !window.matchMedia("(pointer: coarse)").matches) return;
    const overlay = ref.current.parentElement;
    function sync() {
      if (viewport.scale !== 1) return;
      overlay.style.setProperty("--visible-height", viewport.height + "px");
      overlay.style.setProperty("--visible-top", viewport.offsetTop + "px");
      overlay.classList.toggle("compact-viewport", viewport.height <= 520);
    }
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
    };
  }, []);
  useEffect(() => {
    let old = document.activeElement;
    const focus =
      ref.current?.querySelector(".settings-sections [aria-pressed=true]") ||
      ref.current?.querySelector(".editor-title") ||
      ref.current?.querySelector(
        "input:not([hidden]):not([type=file]):not([type=checkbox]),textarea,select",
      ) ||
      ref.current?.querySelector("button");
    focus?.focus();
    if (
      focus?.classList.contains("editor-title") &&
      focus.value === "Nota sem título"
    )
      focus.select();
    const k = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
      if (e.key === "Tab") {
        let a = [
          ...ref.current.querySelectorAll(
            "button:not(:disabled),input:not([hidden]):not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]",
          ),
        ].filter((el) => el.getClientRects().length);
        if (e.shiftKey && document.activeElement === a[0]) {
          e.preventDefault();
          a.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === a.at(-1)) {
          e.preventDefault();
          a[0]?.focus();
        }
      }
    };
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("keydown", k);
      old?.focus();
    };
  }, []);
  return (
    <div className="overlay">
      <section
        className={"modal " + (wide ? "wide" : "")+(side?" nv-split":"")}
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <h2>{title}</h2>
          <Btn icon={X} label="Fechar" onClick={close} />
        </header>
        {side}
        {children}
      </section>
    </div>
  );
}
function Media({ id, name, mime }) {
  const [url, setUrl] = useState(embedded ? "" : "/api/media/" + id),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const resolve = () =>
      mobileStorage()
        .then((m) => m.mobileMediaUrl(id))
        .then((u) => {
          if (active) {
            setUrl(u || "");
            setError(
              u
                ? ""
                : "Anexo não baixado neste aparelho. Sincronize para baixar.",
            );
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    if (embedded) {
      resolve();
      window.addEventListener("elo-data-changed", resolve);
    }
    return () => {
      active = false;
      window.removeEventListener("elo-data-changed", resolve);
    };
  }, [id]);
  const share = async (e) => {
    if (!isMobile) return;
    e.preventDefault();
    try {
      await (await import("./mobile/export.js")).shareMobileMedia(id, name);
    } catch (error) {
      setError(error.message);
    }
  };
  return (
    <div className="media">
      {url ? (
        mime?.startsWith("image/") ? (
          <img loading="lazy" src={url} alt={name} />
        ) : mime?.startsWith("audio/") ? (
          <audio controls preload="none" src={url} />
        ) : mime?.startsWith("video/") ? (
          <video controls preload="metadata" src={url} />
        ) : (
          <FileText size={22} />
        )
      ) : (
        <span className="muted">{error || "Abrindo anexo local…"}</span>
      )}
      <a
        href={url + (embedded ? "" : "?download=1")}
        onClick={share}
        download={web ? name || "Anexo" : !isMobile}
      >
        {name || "Anexo"}
        {isMobile ? <ArrowUpRight size={13} /> : <Download size={13} />}
      </a>
      {error && url && <p className="error-text">{error}</p>}
    </div>
  );
}
function Message({ m, selected, toggle }) {
  return (
    <article className={"message " + (selected ? "selected" : "")}>
      <div className="message-top">
        <label>
          {toggle && (
            <input
              type="checkbox"
              aria-label={
                "Selecionar mensagem de " + (m.sender || "participante")
              }
              checked={selected}
              onChange={toggle}
            />
          )}
          <span className="sender-avatar">{m.sender?.[0]}</span>
          <strong>{m.sender}</strong>
        </label>
        <small>{time(m.sent_at)}</small>
      </div>
      <small className="muted">
        {m.chat_name ? m.chat_name + " · " : ""}
        {date(m.sent_at)}
      </small>
      <p>{m.body}</p>
      {m.media_path ? (
        <Media id={m.media_path} name={m.media_name} mime={m.media_mime} />
      ) : (
        m.type &&
        m.type !== "chat" && (
          <span className="muted">
            <Paperclip size={13} /> {m.type} · arquivo não baixado
          </span>
        )
      )}
    </article>
  );
}
// Existing color keys are shared by desktop, mobile and older backups.
const paletteNames = {
  white: "Branco",
  purple: "Azul clássico",
  green: "Petróleo",
  blue: "Azul glacial",
  slate: "Grafite",
  peach: "Aço",
  yellow: "Neve",
  landscape: "Paisagem",
};
function Editor({ initial, notebooks, close, refresh, toast, notes, switchTo }) {
  let [n, setN] = useState(initial),
    [full, setFull] = useState(initial),
    [status, setStatus] = useState((web ? "Salvo neste navegador" : "Salvo neste dispositivo")),
    [exporting, setExporting] = useState(""),
    [tag, setTag] = useState(""),
    [busy, setBusy] = useState(false);
  let latest = useRef(n),
    saved = useRef(JSON.stringify(n)),
    queue = useRef(Promise.resolve()),
    timer = useRef(),
    file = useRef(),
    closing = useRef(false),
    busyRef = useRef(false),
    queued = useRef(null);
  latest.current = n;
  busyRef.current = busy;
  const change = (b) => setN((v) => ({ ...v, ...b }));
  const load = () => api("/notes/" + n.id).then(setFull);
  useEffect(() => {
    load().catch((e) => toast(e.message));
  }, []);
  const save = useCallback(async () => {
    clearTimeout(timer.current);
    let s = latest.current,
      j = JSON.stringify(s);
    if (j === queued.current) return queue.current;
    if (j === saved.current && queued.current === null) return;
    queued.current = j;
    setStatus("Salvando…");
    let p = queue.current
      .catch(() => {})
      .then(() =>
        patch("/notes/" + s.id, {
          title: s.title,
          content: s.content,
          kind: s.kind,
          notebook_id: s.notebook_id,
          tags: s.tags,
          color: s.color,
          favorite: s.favorite,
        }),
      );
    queue.current = p;
    try {
      await p;
      saved.current = j;
      if (queued.current === j) queued.current = null;
      setStatus(
        JSON.stringify(latest.current) === j
          ? (web ? "Salvo neste navegador" : "Salvo neste dispositivo")
          : "Alterações pendentes",
      );
      refresh();
    } catch (e) {
      if (queued.current === j) queued.current = null;
      setStatus("Falha ao salvar");
      throw e;
    }
  }, []);
  useEffect(() => {
    if (JSON.stringify(n) === saved.current && queued.current === null) return;
    setStatus("Alterações pendentes");
    timer.current = setTimeout(
      () => save().catch((e) => toast(e.message)),
      700,
    );
    return () => clearTimeout(timer.current);
  }, [n, save]);
  const done = useCallback(async () => {
    if (busyRef.current) {
      toast("Aguarde o arquivo terminar de salvar.");
      return;
    }
    if (closing.current) return;
    closing.current = true;
    try {
      await save();
      await queue.current;
      close();
    } catch (e) {
      toast("A nota ainda não foi salva. " + e.message);
    } finally {
      closing.current = false;
    }
  }, [save, close]);
  useEffect(() => {
    if (!window.eloDesktop?.onBeforeClose) return;
    return window.eloDesktop.onBeforeClose(async () => {
      try {
        if (busyRef.current)
          throw Error(
            "Aguarde o anexo ou PDF terminar de salvar antes de fechar o aplicativo.",
          );
        await save();
        await queue.current;
        if (JSON.stringify(latest.current) !== saved.current) {
          await save();
          await queue.current;
        }
        if (JSON.stringify(latest.current) !== saved.current)
          throw Error(
            "Há alterações pendentes. Aguarde o salvamento e tente fechar novamente.",
          );
      } catch (error) {
        toast(
          error.message ||
            "Não foi possível salvar a nota. O aplicativo continuará aberto.",
        );
        throw error;
      }
    });
  }, [save, toast]);
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden")
        save().catch((e) => toast(e.message));
    };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  }, [save, toast]);
  let checks = [];
  if (n.kind === "checklist")
    try {
      const rows = JSON.parse(n.content || "[]");
      if (
        Array.isArray(rows) &&
        rows.every((row) => typeof row?.text === "string")
      )
        checks = rows;
    } catch {}
  const taskList = useRef(null);
  const nextTask = useRef(null);
  useLayoutEffect(() => {
    if (nextTask.current === null) return;
    const input = taskList.current?.querySelectorAll(
      '[aria-label="Texto da tarefa"]',
    )[nextTask.current];
    nextTask.current = null;
    input?.focus();
  }, [n.content]);
  function addTask(after = checks.length - 1) {
    if (checks.length >= 10000)
      return toast("A lista atingiu o limite de tarefas.");
    const next = checks.slice();
    next.splice(after + 1, 0, { text: "", done: false });
    nextTask.current = after + 1;
    change({ content: JSON.stringify(next) });
  }
  return (
    <Modal
      title={
        n.kind === "checklist"
          ? "Lista de tarefas"
          : n.kind === "chat"
            ? "Conversa salva"
            : "Nota de texto"
      }
      wide
      side={<nav className="nv-side" aria-label="Notas desta visualização">
        {notes.map(note=><button key={note.id} aria-current={note.id===n.id?"page":undefined}
          disabled={busy||note.id===n.id} onClick={async()=>{
            if(closing.current||busyRef.current)return
            closing.current=true
            try{
              await save();await queue.current
              if(JSON.stringify(latest.current)!==saved.current)return toast("Conclua a edição antes de trocar de nota.")
              switchTo(await api("/notes/"+note.id))
            }catch(e){toast(e.message)}
            finally{closing.current=false}
          }}>
          <b>{note.title||"Nota sem título"}</b>
          <small>{isLocked(note)?"Protegida":note.kind==="checklist"?"Lista de tarefas":note.content?.slice(0,80)}</small>
        </button>)}
      </nav>}
      close={done}
    >
      <div className="editor">
        <div className="editor-top">
          <select
            aria-label="Caderno da nota"
            value={n.notebook_id}
            onChange={(e) => change({ notebook_id: e.target.value })}
          >
            {notebooks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <span>
            <CheckCheck size={14} />
            {status}
          </span>
        </div>
        <textarea
          rows={1}
          className="editor-title"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget
                .closest(".editor")
                .querySelector(
                  '.editor-text, [aria-label="Texto da tarefa"], .tags input',
                )
                ?.focus();
            }
          }}
          enterKeyHint="next"
          aria-label="Título da nota"
          value={n.title}
          maxLength={200}
          onChange={(e) =>
            change({ title: e.target.value.replace(/[\r\n]+/g, " ") })
          }
          placeholder="Dê um título à sua ideia"
        />
        <div className="editor-tools">
          <span>Cor da nota</span>
          <div className="colors">
            {["white", "purple", "blue", "green", "slate"].map((c) => (
              <button
                key={c}
                className={"swatch color-" + c}
                aria-label={paletteNames[c]}
                title={paletteNames[c]}
                aria-pressed={n.color === c}
                onClick={() => change({ color: c })}
              >
                {n.color === c && <Check size={12} />}
              </button>
            ))}
          </div>
          <Btn
            icon={Star}
            pressed={!!n.favorite}
            label={
              n.favorite ? "Remover das favoritas" : "Adicionar às favoritas"
            }
            onClick={() => change({ favorite: !n.favorite })}
          />
        </div>
        <div className="nv-note-tools">
          <Versions api={api} id={n.id} restore={async row=>{
            await save()
            change({title:row.title,content:row.content,kind:row.kind})
          }}/>
          <Voice busy={busy} setBusy={setBusy} toast={toast} onFile={async recording=>{
            await save()
            const body=new FormData()
            body.append("files",recording)
            await api("/notes/"+n.id+"/attachments",{method:"POST",body})
            await load();refresh();toast("Áudio salvo nesta nota.")
          }}/>
        </div>
        {n.kind === "checklist" ? (
          <div className="checklist" ref={taskList}>
            {checks.map((a, i) => (
              <div key={i}>
                <input
                  type="checkbox"
                  checked={a.done}
                  aria-label={"Concluir tarefa " + (a.text || "sem título")}
                  onChange={() =>
                    change({
                      content: JSON.stringify(
                        checks.map((v, j) =>
                          j === i ? { ...v, done: !v.done } : v,
                        ),
                      ),
                    })
                  }
                />
                <input
                  enterKeyHint="next"
                  aria-label="Texto da tarefa"
                  maxLength={10000}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      addTask(i);
                    }
                  }}
                  value={a.text}
                  placeholder="Uma tarefa…"
                  onChange={(e) =>
                    change({
                      content: JSON.stringify(
                        checks.map((v, j) =>
                          j === i ? { ...v, text: e.target.value } : v,
                        ),
                      ),
                    })
                  }
                />
                <Btn
                  icon={X}
                  label="Remover tarefa"
                  onClick={() =>
                    change({
                      content: JSON.stringify(checks.filter((_, j) => j !== i)),
                    })
                  }
                />
              </div>
            ))}
            <button className="text-btn" onClick={() => addTask()}>
              <Plus size={14} />
              Adicionar tarefa
            </button>
          </div>
        ) : n.kind === "chat" ? (
          <div className="saved-chat">
            {full.total_messages > full.messages?.length && (
              <button
                className="secondary"
                onClick={async () => {
                  try {
                    let r = await api(
                      "/notes/" +
                        n.id +
                        "?before=" +
                        full.messages[0].sent_at +
                        "&beforeId=" +
                        encodeURIComponent(full.messages[0].id),
                    );
                    setFull((f) => ({
                      ...f,
                      messages: [...r.messages, ...f.messages],
                    }));
                  } catch (e) {
                    toast(e.message);
                  }
                }}
              >
                Carregar anteriores
              </button>
            )}
            {full.messages?.map((m) => (
              <Message key={m.id} m={m} />
            ))}
          </div>
        ) : (
          <textarea
            aria-label="Conteúdo da nota"
            className="editor-text"
            value={n.content}
            placeholder="Escreva sua nota…"
            onChange={(e) => change({ content: e.target.value })}
          />
        )}
        <div className="attachments">
          {full.attachments?.map((a) => (
            <Media key={a.id} {...a} />
          ))}
        </div>
        <div className="tags">
          {n.tags.map((t) => (
            <button
              key={t}
              onClick={() => change({ tags: n.tags.filter((a) => a !== t) })}
            >
              #{t} ×
            </button>
          ))}
          <input
            aria-label="Adicionar etiqueta"
            placeholder="+ etiqueta (Enter)"
            value={tag}
            maxLength={40}
            onChange={(e) => setTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                let t = tag.trim().replace(/^#/, "");
                if (t && !n.tags.includes(t) && n.tags.length < 20)
                  change({ tags: [...n.tags, t] });
                setTag("");
              }
            }}
          />
        </div>
        <input
          type="file"
          multiple
          hidden
          ref={file}
          accept="image/*,video/*,audio/*,application/pdf,text/plain"
          onChange={async (e) => {
            setBusy(true);
            try {
              await save();
              let f = new FormData();
              for (let a of e.target.files) f.append("files", a);
              await api("/notes/" + n.id + "/attachments", {
                method: "POST",
                body: f,
              });
              await load();
              refresh();
              toast("Anexos salvos para usar offline.");
            } catch (err) {
              toast(err.message);
            } finally {
              setBusy(false);
              e.target.value = "";
            }
          }}
        />
        <footer className="editor-footer">
          <button
            className="secondary"
            disabled={busy}
            onClick={() => file.current.click()}
          >
            <Paperclip size={15} />
            {busy && !exporting ? "Salvando…" : "Anexar"}
          </button>
          <div>
            {["md", "pdf"].map((format) => (
              <button
                key={format}
                aria-label={format === "pdf" ? "Exportar PDF" : "Baixar texto"}
                className="secondary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setExporting(format);
                  try {
                    await save();
                    if (embedded) return await nativeExport(format, n.id);
                    const note = await readCompleteNote(api, n.id);
                    const name = fileName(note.title, format);
                    if (format === "md") {
                      downloadFile(
                        markdown(note),
                        name,
                        "text/markdown;charset=utf-8",
                      );
                      return;
                    }
                    const { notePdf } = await import("./notePdf.js");
                    const book = notebooks.find(
                      (b) => b.id === note.notebook_id,
                    );
                    const bytes = await notePdf(
                      note,
                      book?.name,
                      (id) => "/api/media/" + encodeURIComponent(id),
                    );
                    if (window.eloDesktop) {
                      const result = await window.eloDesktop.exportPdf(
                        name,
                        new Uint8Array(bytes),
                      );
                      if (result.success) toast("PDF salvo.");
                    } else {
                      downloadFile(bytes, name, "application/pdf");
                    }
                  } catch (error) {
                    toast("Não foi possível exportar. " + error.message);
                  } finally {
                    setExporting("");
                    setBusy(false);
                  }
                }}
              >
                {exporting === format ? (
                  <>
                    <Loader2 className="spin" size={15} />
                    Gerando…
                  </>
                ) : format === "pdf" ? (
                  <>
                    <FileDown size={15} />
                    {isMobile ? "PDF" : "Exportar PDF"}
                  </>
                ) : (
                  <>
                    <Download size={15} />
                    {isMobile ? "Texto" : "Baixar texto"}
                  </>
                )}
              </button>
            ))}
            {isMobile && (
              <EmailNoteButton
                noteId={n.id}
                save={save}
                toast={toast}
                disabled={busy || closing.current}
              />
            )}
            <button className="primary" disabled={busy} onClick={done}>
              <Check size={15} />
              Concluir
            </button>
          </div>
        </footer>
      </div>
    </Modal>
  );
}
function ServiceSettings({ toast, refresh }) {
  const [info, setInfo] = useState(null),
    [url, setUrl] = useState(""),
    [code, setCode] = useState(""),
    [device, setDevice] = useState("Meu celular"),
    [busy, setBusy] = useState(false),
    [pair, setPair] = useState(null);
  const load = useCallback(async () => {
    try {
      if (isMobile) await mobileStorage();
      const state = isMobile
        ? await (await import("./mobile/sync.js")).getSyncState()
        : await api("/sync/status");
      setInfo(state);
      if (state.url) setUrl(state.url);
    } catch (error) {
      setInfo({ error: error.message });
    }
  }, []);
  useEffect(() => {
    load();
    const changed = (e) => setInfo(e.detail);
    if (isMobile) window.addEventListener("elo-sync-state", changed);
    return () => window.removeEventListener("elo-sync-state", changed);
  }, [load]);
  const run = async (callback) => {
    setBusy(true);
    try {
      await callback();
      await load();
      refresh();
    } catch (error) {
      toast(error.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="service-settings">
      <h3>
        {isMobile
          ? "Conectar ao seu serviço Nórven"
          : "Vincular celular ou tablet"}
      </h3>
      <p>
        {isMobile
          ? "As notas deste aparelho funcionam offline. Um serviço Nórven vinculado disponibiliza as mensagens dos grupos autorizados quando houver internet."
          : "Ative um serviço de sincronização HTTPS para vincular Android ou iPhone. A vinculação dá acesso somente aos grupos escolhidos."}
      </p>
      {isMobile && info?.paired && (
        <>
          <div className="info">
            <ShieldCheck size={18} />
            <p>
              Vinculado a {info.url}
              <br />
              Estado:{" "}
              {info.status === "syncing"
                ? "sincronizando"
                : info.status === "error"
                  ? "aguardando conexão"
                  : "pronto para sincronizar"}
            </p>
          </div>
          <div className="actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await (await import("./mobile/sync.js")).disconnectService();
                  toast(
                    "Vínculo removido. As notas locais continuam disponíveis.",
                  );
                })
              }
            >
              Desvincular
            </button>
            <button
              className="primary"
              disabled={busy || info.status === "syncing"}
              onClick={() =>
                run(async () => {
                  const r = await (await import("./mobile/sync.js")).syncNow();
                  toast(
                    (r.added || 0) +
                      " mensagens recebidas. Escolha quais guardar.",
                  );
                })
              }
            >
              {busy ? "Aguarde…" : "Sincronizar agora"}
            </button>
          </div>
        </>
      )}
      {isMobile && !info?.paired && (
        <>
          <label>
            Endereço HTTPS do serviço
            <input
              type="url"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="https://seu-servico.exemplo"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
          <label>
            Código gerado no computador
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="8 dígitos"
              maxLength={11}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^0-9 ]/g, ""))}
            />
          </label>
          <label>
            Nome deste aparelho
            <input
              maxLength={80}
              value={device}
              onChange={(e) => setDevice(e.target.value)}
            />
          </label>
          <button
            className="primary"
            disabled={
              busy || !url.trim() || code.replace(/\s/g, "").length !== 8
            }
            onClick={() =>
              run(async () => {
                await mobileStorage();
                await (
                  await import("./mobile/sync.js")
                ).pairService(url, code, device.trim() || "Meu celular");
                await (await import("./mobile/sync.js")).syncNow();
                toast(
                  "Aparelho vinculado. As mensagens importadas ficam disponíveis offline.",
                );
              })
            }
          >
            <Link2 size={16} />
            {busy ? "Vinculando…" : "Vincular aparelho"}
          </button>
          <p className="fine">
            Use o endereço HTTPS e o código temporário exibidos no Nórven do
            computador. Você pode criar e importar notas sem vincular.
          </p>
        </>
      )}
      {!isMobile && info?.enabled && (
        <>
          <p className="fine">Endereço do serviço: {info.url}</p>
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              run(async () =>
                setPair(await post("/sync/pair", { name: "Meu celular" })),
              )
            }
          >
            <Link2 size={16} />
            Gerar código temporário
          </button>
          {pair?.code && (
            <div className="pair-code">
              <strong>{pair.code}</strong>
              <p>
                Digite este código e o endereço HTTPS nas Configurações do
                celular. Válido até{" "}
                {new Date(pair.expiresAt).toLocaleTimeString("pt-BR")}.
              </p>
            </div>
          )}
        </>
      )}
      {!isMobile && !info?.enabled && (
        <div className="info">
          <HardDrive size={18} />
          <p>
            Serviço HTTPS não habilitado. As notas e o WhatsApp local continuam
            funcionando. Para vincular celulares, configure o serviço conforme o
            guia de instalação.
          </p>
        </div>
      )}
      {info?.error && <p className="error-text">{info.error}</p>}
    </section>
  );
}
function Connect({ state, close, toast, refresh, openSettings }) {
  let [groups, setGroups] = useState([]),
    [groupsLoaded, setGroupsLoaded] = useState(false),
    [ids, setIds] = useState(
      state.rules.filter((r) => r.enabled).map((r) => r.chat_id),
    ),
    [loading, setLoading] = useState(false),
    [own, setOwn] = useState(!!state.rules.find((r) => r.enabled)?.own_only),
    [media, setMedia] = useState(
      state.rules.some((r) => r.enabled)
        ? !!state.rules.find((r) => r.enabled)?.include_media
        : true,
    ),
    [b, setB] = useState(
      state.rules.find((r) => r.enabled)?.notebook_id || state.notebooks[0].id,
    ),
    [q, setQ] = useState("");
  let [remoteReady, setRemoteReady] = useState(!isMobile);
  useEffect(() => {
    if (isMobile)
      import("./mobile/sync.js")
        .then((m) => m.getSyncState())
        .then((s) => setRemoteReady(!!s.paired))
        .catch(() => setRemoteReady(false));
  }, []);
  let wa = state.whatsapp;
  useEffect(() => {
    if (wa.status === "connected") {
      setLoading(true);
      api("/whatsapp/groups")
        .then((r) => {
          setGroups(r.groups);
          setGroupsLoaded(true);
        })
        .catch((e) => toast(e.message))
        .finally(() => setLoading(false));
    }
  }, [wa.status]);
  async function authorize(history) {
    setLoading(true);
    try {
      let chosen = groups.filter((g) => ids.includes(g.id));
      await api("/whatsapp/rules", {
        method: "PUT",
        body: JSON.stringify({
          groups: chosen,
          notebook_id: b,
          own_only: own,
          include_media: media,
        }),
      });
      if (history)
        await post("/whatsapp/import", { ids: chosen.map((g) => g.id) });
      refresh();
      toast(
        history
          ? "Importação iniciada. Você pode continuar usando o Nórven."
          : "Grupos selecionados salvos.",
      );
      close();
    } catch (e) {
      toast(e.message);
    } finally {
      setLoading(false);
    }
  }
  if (isMobile && !remoteReady)
    return (
      <Modal title="WhatsApp no seu celular" close={close}>
        <div className="form">
          <MessageCircle size={32} />
          <h3>Escolha de grupos com um serviço conectado</h3>
          <p>
            Suas notas já funcionam offline. Para receber mensagens novas do
            WhatsApp, vincule este aparelho ao serviço Nórven por endereço HTTPS
            e código de pareamento.
          </p>
          <p>
            O QR Code vincula o WhatsApp ao serviço. No celular, você recebe
            somente as mensagens dos grupos autorizados e escolhe o que guardar.
          </p>
          <button className="primary" onClick={openSettings}>
            <Settings2 size={16} />
            Configurar conexão
          </button>
          <button className="secondary" onClick={close}>
            Continuar offline
          </button>
        </div>
      </Modal>
    );
  return (
    <Modal title="Seu WhatsApp, com mais espaço" close={close}>
      <div className="form">
        <p className="muted">
          Conecte. Escolha seus grupos. Guarde o que importa.
        </p>
        <div className="steps">
          <span className="active">1 · Conectar</span>
          <ChevronRight size={14} />
          <span>2 · Escolher grupos</span>
          <ChevronRight size={14} />
          <span>3 · Organizar</span>
        </div>
        {wa.status !== "connected" ? (
          <>
            <div className="qr-area">
              {wa.qr ? (
                <img src={wa.qr} alt="QR Code do WhatsApp" />
              ) : ["starting", "authenticated"].includes(wa.status) ? (
                <>
                  <Loader2 size={34} className="spin" />
                  <h3>Preparando a conexão…</h3>
                  <p>Pode levar até dois minutos.</p>
                </>
              ) : (
                <>
                  <MessageCircle size={44} />
                  <h3>Uma conversa. Mil possibilidades.</h3>
                  <p>Vincule sua conta para selecionar seus grupos.</p>
                  <button
                    className="primary"
                    onClick={() =>
                      post("/whatsapp/connect").catch((e) => toast(e.message))
                    }
                  >
                    <Link2 size={16} />
                    Gerar QR Code
                  </button>
                </>
              )}
            </div>
            {wa.error && <p className="error-text">{wa.error}</p>}
            <ol className="instructions">
              <li>Abra o WhatsApp no celular.</li>
              <li>
                Vá em <strong>Aparelhos conectados → Conectar aparelho.</strong>
              </li>
              <li>Aponte a câmera para o QR Code acima.</li>
            </ol>
          </>
        ) : (
          <>
            <div className="info">
              <CheckCheck size={18} />
              <p>Conectado. Apenas os grupos marcados serão acompanhados.</p>
              <button
                className="text-btn"
                onClick={() =>
                  post("/whatsapp/disconnect").catch((e) => toast(e.message))
                }
              >
                Desconectar
              </button>
            </div>
            <label className="search">
              <Search size={16} />
              <input
                placeholder="Buscar grupo…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <div className="groups">
              {loading ? (
                <Loader2 className="spin" />
              ) : (
                groups
                  .filter((g) => g.name.toLowerCase().includes(q.toLowerCase()))
                  .map((g) => (
                    <label key={g.id}>
                      <MessageCircle size={20} />
                      <span>{g.name}</span>
                      <input
                        type="checkbox"
                        checked={ids.includes(g.id)}
                        onChange={() =>
                          setIds((a) =>
                            a.includes(g.id)
                              ? a.filter((v) => v !== g.id)
                              : [...a, g.id],
                          )
                        }
                      />
                    </label>
                  ))
              )}
            </div>
            <label>
              Caderno sugerido
              <select value={b} onChange={(e) => setB(e.target.value)}>
                {state.notebooks.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={own}
                onChange={(e) => setOwn(e.target.checked)}
              />
              Somente mensagens que eu enviar
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={media}
                onChange={(e) => setMedia(e.target.checked)}
              />
              Baixar imagens, vídeos e áudios (até 20 MB por arquivo)
            </label>
            <div className="info">
              <Inbox size={19} />
              <p>
                As mensagens chegam na caixa de entrada.{" "}
                <strong>Você decide quais guardar em notas.</strong>
              </p>
            </div>
            <div className="actions">
              <button
                className="secondary"
                disabled={loading || !groupsLoaded}
                onClick={() => authorize(false)}
              >
                Salvar seleção
              </button>
              <button
                className="primary"
                disabled={loading || !groupsLoaded || !ids.length}
                onClick={() => authorize(true)}
              >
                <Download size={15} />
                Importar histórico
              </button>
            </div>
            <p className="fine">
              Importa todo o histórico disponível ao aparelho conectado.
              Arquivos antigos podem estar indisponíveis. Conversas individuais
              não são importadas.
            </p>
          </>
        )}
        <div className="privacy">
          <ShieldCheck size={15} />
          Dados locais. Só os grupos escolhidos. Você no controle.
        </div>
      </div>
    </Modal>
  );
}
function App() {
  const [startupPhase, setStartupPhase] = useState(getStartupPhase);
  useEffect(() => {
    const update = (e) => setStartupPhase(e.detail);
    window.addEventListener("elo-startup-phase", update);
    return () => window.removeEventListener("elo-startup-phase", update);
  }, []);
  const [profile, setProfile] = useState(emptyProfile);
  let [state, setState] = useState(null),
    [notes, setNotes] = useState([]),
    [total, setTotal] = useState(0),
    [view, setView] = useState("all"),
    [book, setBook] = useState(""),
    [q, setQ] = useState(""),
    [query, setQuery] = useState(""),
    [tag, setTag] = useState(""),
    [availableTags, setAvailableTags] = useState([]),
    [sort, setSort] = useState("updated"),
    [list, setList] = useState(false),
    [rev, setRev] = useState(0),
    [dueNotices, setDueNotices] = useState([]),
    [pane, setPane] = useState("general"),
    [modal, setModal] = useState(""),
    [editing, setEditing] = useState(null),
    [toastText, setToast] = useState(""),
    [messages, setMessages] = useState([]),
    [messageTotal, setMessageTotal] = useState(0),
    [selected, setSelected] = useState([]),
    [chat, setChat] = useState(""),
    [pending, setPending] = useState(true),
    [kind, setKind] = useState(""),
    [loadingMore, setLoadingMore] = useState(false),
    [renaming, setRenaming] = useState(""),
    [parentBook,setParentBook]=useState(""),
    [undo,setUndo]=useState(null),
    [name, setName] = useState(""),
    [target, setTarget] = useState("personal"),
    [targetNote, setTargetNote] = useState(""),
    [options, setOptions] = useState([]),
    [color, setColor] = useState("purple"),
    [busy, setBusy] = useState(false),
    [storage, setStorage] = useState(null),
    [error, setError] = useState(""),
    [order, setOrder] = useState("dmy");
  let timer = useRef(),
    search = useRef(),
    file = useRef(),
    backup = useRef(),
    textNote = useRef(),
    request = useRef(0),
    remoteWhatsapp = useRef(null);
  const refresh = useCallback(() => setRev((v) => v + 1), []),
    toast = useCallback((t,action=null) => {
      setUndo(()=>typeof action==="function"?action:null);
      setToast(t);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setToast(""), 5500);
    }, []);
  useEffect(() => {
    if (!window.eloDesktop?.onReminder) return;
    return window.eloDesktop.onReminder((payload) => {
      const r = payload?.reminder;
      if (!r) return;
      if (payload.event === "open") {
        setView("agenda");
        setBook("");
        return;
      }
      setDueNotices((list) =>
        list.some((item) => item.id === r.id && item.due_at === r.due_at)
          ? list
          : [...list, r],
      );
    });
  }, []);
  useEffect(() => {
    if (!isMobile || !state) return;
    let dispose,
      cancelled = false;
    mobileStorage()
      .then(() => import("./reminders/native.js"))
      .then(async (native) => {
        const cleanup = await native.listenReminderNotifications(
          async (payload) => {
            try {
              const r = await api("/reminders/" + payload.id);
              const alreadyHandled =
                r.completed ||
                r.deleted ||
                (r.repeat === "none" && r.notified_at !== null) ||
                payload.due_at < r.due_at;
              if (alreadyHandled) {
                if (payload.type === "action") {
                  setView("agenda");
                  setBook("");
                  refresh();
                }
                return;
              }
              const occurrence = { ...r, due_at: payload.due_at };
              await post("/reminders/" + payload.id + "/notified", {
                due_at: payload.due_at,
              });
              if (payload.type === "action") {
                setView("agenda");
                setBook("");
              } else
                setDueNotices((list) =>
                  list.some((x) => x.id === r.id && x.due_at === payload.due_at)
                    ? list
                    : [...list, occurrence],
                );
              refresh();
            } catch (error) {
              toast(error.message);
            }
          },
        );
        if (cancelled) cleanup();
        else dispose = cleanup;
      })
      .catch((error) => toast(errorMessage(error)));
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [!!state]);
  useEffect(() => {
    if (!isMobile || !state) return;
    const renew = () =>
      mobileStorage()
        .then((m) => m.refreshMobileReminderNotifications())
        .catch((error) =>
          toast("Não foi possível programar os avisos: " + error.message),
        );
    const foreground = () => {
      if (document.visibilityState === "visible") renew();
    };
    const warning = (event) =>
      toast(
        "Não foi possível programar os avisos: " +
          String(event.detail || "Tente novamente."),
      );
    renew();
    document.addEventListener("visibilitychange", foreground);
    window.addEventListener("elo-reminder-warning", warning);
    return () => {
      document.removeEventListener("visibilitychange", foreground);
      window.removeEventListener("elo-reminder-warning", warning);
    };
  }, [!!state]);
  useEffect(() => {
    if (state)
      api("/profile")
        .then(setProfile)
        .catch(() => {});
  }, [rev, !!state]);
  const loadState = () =>
    withDeadline(() => api("/state"), getStartupPhase(), 30000)
      .then((value) => {
        setError("");
        setState(
          isMobile && remoteWhatsapp.current
            ? { ...value, whatsapp: remoteWhatsapp.current }
            : value,
        );
      })
      .catch((e) => setError(errorMessage(e)));
  useEffect(() => {
    let t;
    if (isMobile) {
      const changed = () => {
        clearTimeout(t);
        t = setTimeout(refresh, 150);
      };
      const whatsapp = (e) => {
        remoteWhatsapp.current = e.detail;
        setState((s) => (s ? { ...s, whatsapp: e.detail } : s));
      };
      const foreground = () => {
        if (document.visibilityState === "visible") {
          refresh();
          mobileStorage()
            .then(() => import("./mobile/sync.js"))
            .then((m) => m.syncNow())
            .catch(() => {});
        }
      };
      window.addEventListener("elo-data-changed", changed);
      window.addEventListener("elo-whatsapp", whatsapp);
      document.addEventListener("visibilitychange", foreground);
      let stopPolling;
      let stopped = false;
      if (state)
        mobileStorage()
          .then(() => import("./mobile/sync.js"))
          .then((m) => {
            if (!stopped) stopPolling = m.startSyncPolling();
          })
          .catch(() => {});
      return () => {
        stopped = true;
        stopPolling?.();
        clearTimeout(t);
        window.removeEventListener("elo-data-changed", changed);
        window.removeEventListener("elo-whatsapp", whatsapp);
        document.removeEventListener("visibilitychange", foreground);
      };
    }
    if (web) {
      const changed = () => {
        clearTimeout(t);
        t = setTimeout(refresh, 100);
      };
      let checking = false;
      const check = async () => {
        if (!state || checking || document.hidden) return;
        checking = true;
        try {
          const { reminders } = await api("/reminders/due");
          for (const r of reminders) {
            await post("/reminders/" + r.id + "/notified", { due_at: r.due_at });
            setDueNotices(list => list.some(item => item.id === r.id && item.due_at === r.due_at) ? list : [...list, r]);
          }
        } catch (err) { toast(err.message); }
        finally { checking = false; }
      };
      window.addEventListener("elo-data-changed", changed);
      document.addEventListener("visibilitychange", check);
      check();
      const interval = setInterval(check, 15000);
      return () => {
        clearInterval(interval);
        clearTimeout(t);
        window.removeEventListener("elo-data-changed", changed);
        document.removeEventListener("visibilitychange", check);
      };
    }
    let es = new EventSource("/api/events");
    es.addEventListener("changed", () => {
      clearTimeout(t);
      t = setTimeout(refresh, 200);
    });
    es.addEventListener("whatsapp", (e) =>
      setState((s) => (s ? { ...s, whatsapp: JSON.parse(e.data) } : s)),
    );
    es.addEventListener("sync-error", (e) => toast(JSON.parse(e.data).message));
    return () => {
      es.close();
      clearTimeout(t);
    };
  }, [!!state]);
  useEffect(() => {
    let t = setTimeout(() => setQuery(q), 220);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    loadState();
  }, [rev]);
  const noteQuery = (offset = 0) =>
    new URLSearchParams({
      view,
      q: query,
      sort,
      offset,
      ...(tag ? { tag } : {}),
      ...(kind ? { kind } : {}),
      ...(book ? { notebook: book } : {}),
    });
  async function loadMore() {
    if (loadingMore) return;
    const id = request.current;
    setLoadingMore(true);
    try {
      const page = await api("/notes?" + noteQuery(notes.length));
      if (id === request.current) {
        setNotes((prev) => [...prev, ...page.notes]);
        setTotal(page.total);
      }
    } catch (e) {
      toast(e.message);
    } finally {
      setLoadingMore(false);
    }
  }
  useEffect(() => {
    let id = ++request.current;
    if (!state || view === "agenda" || view === "inbox") return;
    let p = noteQuery();
    api("/notes?" + p)
      .then((r) => {
        if (id === request.current) {
          setNotes(r.notes);
          setTotal(r.total);
          if (!tag)
            setAvailableTags(
              [...new Set(r.notes.flatMap((n) => n.tags))].sort((a, b) =>
                a.localeCompare(b, "pt-BR"),
              ),
            );
        }
      })
      .catch((e) => toast(e.message));
  }, [view, book, query, sort, tag, kind, rev, !!state]);
  useEffect(() => {
    if (!state || view !== "inbox") return;
    let cancelled = false;
    let p = new URLSearchParams({
      pending: String(pending),
      ...(chat ? { chat } : {}),
      ...(view === "inbox" ? { q: query } : {}),
    });
    api("/messages?" + p)
      .then((r) => {
        if (!cancelled) {
          setMessages(r.messages);
          setMessageTotal(r.total);
        }
      })
      .catch((e) => toast(e.message));
    return () => {
      cancelled = true;
    };
  }, [rev, pending, chat, view, query, !!state]);
  useEffect(() => {
    const k = (e) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector(".modal") &&
        search.current
      ) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const nav = (v, b = "") => {
    setView(v);
    setBook(b);
    setKind("");
    setQuery("");
    setQ("");
    setTag("");
    setAvailableTags([]);
    setSelected([]);
  };
  async function create(kind, quickText) {
    try {
      const quick = typeof quickText === "string";
      const lines = quick ? quickText.trim().split("\n") : [""];
      const checklist = kind === "checklist";
      const useTitle = quick && !checklist && lines[0].length <= 100;
      let n = await post("/notes", {
        notebook_id:
          book ||
          state.notebooks.find((n) => n.id === "personal")?.id ||
          state.notebooks[0].id,
        title: useTitle ? lines[0] : checklist && quick ? "Lista de tarefas" : "",
        kind,
        content: checklist
          ? JSON.stringify(lines.filter(line => !quick || line.trim()).map(text => ({text,done:false})))
          : lines.slice(useTitle ? 1 : 0).join("\n"),
        color: "white",
      });
      if (quick) toast(checklist ? "Lista salva" : "Nota salva");
      else setEditing(n);
      refresh();
      return true;
    } catch (e) {
      toast(e.message);
    }
  }
  async function modify(n, b) {
    try {
      await patch("/notes/" + n.id, b);
      refresh();
      if(b.deleted)toast("Nota na lixeira",async()=>{
        try{await patch("/notes/"+n.id,{deleted:false});refresh();toast("Nota restaurada.")}
        catch(e){toast(e.message)}
      });
    } catch (e) {
      toast(e.message);
    }
  }
  function saveDialog(ids) {
    setSelected(ids);
    setName(
      ids.length === 1
        ? messages.find((m) => m.id === ids[0])?.body?.slice(0, 70) ||
            "Mensagem do WhatsApp"
        : "Mensagens do WhatsApp",
    );
    setTarget(
      state.notebooks.find((n) => n.id === "personal")?.id ||
        state.notebooks[0].id,
    );
    setTargetNote("");
    setModal("save");
  }
  useEffect(() => {
    if (modal !== "save") return;
    let cancelled = false;
    setOptions([]);
    async function loadDestinations() {
      const pages = [];
      while (!cancelled) {
        const params = new URLSearchParams({
          view: "all",
          notebook: target,
          kind: "chat",
          offset: pages.length,
        });
        const page = await api("/notes?" + params);
        pages.push(...page.notes);
        if (!page.notes.length || pages.length >= page.total) break;
      }
      if (!cancelled) setOptions(pages);
    }
    loadDestinations().catch((e) => {
      if (!cancelled) toast(e.message);
    });
    return () => {
      cancelled = true;
    };
  }, [modal, target]);
  function openBook(notebook) {
    setRenaming(notebook?.id || "");
    setParentBook(notebook?.parent_id || "");
    setName(notebook?.name || "");
    setColor(notebook?.color || "purple");
    setModal("book");
  }
  function showModal(value) {
    setName("");
    setModal(value);
  }
  const appearance = useAppearance(toast);
  const settings = (section) => {
    setPane(section === "files" ? "files" : "general");
    setModal("settings");
    api("/storage")
      .then(setStorage)
      .catch((e) => toast(e.message));
  };
  if (!state)
    return (
      <div className="app-loading">
        <Brand />
        {error ? (
          <>
            <h2>Não foi possível abrir o Nórven</h2>
            <p role="alert">{error}</p>
            <button
              className="primary"
              onClick={() => window.location.reload()}
            >
              Reabrir aplicativo
            </button>
          </>
        ) : (
          <>
            <Loader2 className="spin" />
            <p>Preparando seu espaço…</p>
            <small role="status">{startupPhase}</small>
          </>
        )}
        <small>Nórven 1.6.5 · Armazenamento neste aparelho</small>
      </div>
    );
  let title =
      state.notebooks.find((n) => n.id === book)?.name ||
      {
        all: "Todas as notas",
        favorites: "Favoritas",
        tasks: "Tarefas",
        attachments: "Anexos",
        archived: "Arquivadas",
        trash: "Lixeira",
        inbox: "Caixa de entrada",
        agenda: "Agenda",
      }[view],
    wa = state.whatsapp,
    connected = wa.status === "connected";
  let counts = {
    ...state.counts,
    all: state.counts.all_notes,
    inbox: state.pending,
    favorites: state.counts.favorites,
    archived: state.counts.archived,
  };
  return (
    <div className={"app elo-app " + (isMobile ? "native-app" : "")}>
      <Library
        appearance={appearance}
        {...{
          api,
          profile,
          state,
          title,
          view,
          book,
          nav,
          counts,
          search,
          q,
          setQ,
          query,
          tag,
          setTag,
          kind,
          setKind,
          sort,
          setSort,
          list,
          setList,
          notes,
          total,
          loadMore,
          loadingMore,
          create,
          modify,
          setEditing,
          settings,
          openBook,
          showModal,
          rev,
          toast,
          connected,
          setSelected,
        }}
        tags={
          view === "archived" || view === "trash"
            ? availableTags
            : state.tags || availableTags
        }
        inbox={
          <InboxView
            Message={Message}
            {...{
              api,
              post,
              messages,
              setMessages,
              messageTotal,
              selected,
              setSelected,
              chat,
              setChat,
              pending,
              setPending,
              saveDialog,
              state,
              connected,
              query,
              setQ,
              toast,
              refresh,
              view,
            }}
            setModal={showModal}
          />
        }
        agenda={
          <Agenda
            {...{ api, Modal, isMobile, toast, refresh }}
            revision={rev}
            openNote={setEditing}
          />
        }
      />
      {(modal==="private"||isLocked(editing))&&<LockedNote key={editing?.id||"new"} Modal={Modal} api={api}
        note={editing} refresh={refresh} book={book||state.notebooks.find(b=>b.id==="personal")?.id||state.notebooks[0]?.id}
        close={()=>{setEditing(null);setModal("")}}/>}
      {editing && !isLocked(editing) && (
        <Editor notes={notes} switchTo={setEditing}
          key={editing.id}
          initial={editing}
          notebooks={state.notebooks}
          close={() => setEditing(null)}
          refresh={refresh}
          toast={toast}
        />
      )}
      {modal === "connect" && (
        <Connect
          state={state}
          close={() => setModal("")}
          toast={toast}
          refresh={refresh}
          openSettings={settings}
        />
      )}
      {modal === "book" && (
        <Modal
          title={renaming ? "Renomear caderno" : "Novo caderno"}
          close={() => setModal("")}
        >
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const r = renaming
                  ? await patch("/notebooks/" + renaming, { name,parent_id:parentBook })
                  : await post("/notebooks", { name, color,parent_id:parentBook });
                setModal("");
                refresh();
                nav("all", renaming || r.id);
              } catch (err) {
                toast(err.message);
              }
            }}
          >
            <label>
              Nome do caderno
              <input
                required
                maxLength={60}
                placeholder="Ex.: Meu próximo projeto"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>Dentro de
              <select value={parentBook} onChange={e=>setParentBook(e.target.value)}>
                <option value="">Meus cadernos</option>
                {state.notebooks.filter(b=>b.id!==renaming).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            {!renaming && (
              <>
                <label>Cor do caderno</label>
                <div className="colors">
                  {["purple", "blue", "green", "slate"].map((c) => (
                    <button
                      type="button"
                      key={c}
                      className={"swatch color-" + c}
                      aria-label={paletteNames[c]}
                      title={paletteNames[c]}
                      aria-pressed={color === c}
                      onClick={() => setColor(c)}
                    >
                      {color === c && <Check size={14} />}
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="actions">
              <button className="primary" disabled={!name.trim()}>
                {renaming ? "Salvar nome" : "Criar caderno"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {modal === "save" && (
        <Modal title="Guardar mensagens" close={() => setModal("")}>
          <div className="form">
            <p className="muted">
              {selected.length} mensagens selecionadas. Os anexos também serão
              guardados.
            </p>
            <label>
              Caderno
              <select
                value={target}
                onChange={(e) => {
                  setTarget(e.target.value);
                  setTargetNote("");
                }}
              >
                {state.notebooks.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Destino
              <select
                value={targetNote}
                onChange={(e) => setTargetNote(e.target.value)}
              >
                <option value="">Criar nova nota</option>
                {options
                  .filter((n) => n.notebook_id === target && n.kind === "chat")
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title}
                    </option>
                  ))}
              </select>
            </label>
            {!targetNote && (
              <label>
                Título da nota
                <input
                  maxLength={200}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}
            <div className="info">
              <WifiOff size={20} />
              <p>
                Depois de guardar, você pode consultar essas mensagens e os
                anexos baixados sem internet.
              </p>
            </div>
            <div className="actions">
              <button className="secondary" onClick={() => setModal("")}>
                Voltar
              </button>
              <button
                className="primary"
                disabled={busy || (!name.trim() && !targetNote)}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await post("/messages/save", {
                      ids: selected,
                      notebook_id: target,
                      note_id: targetNote || undefined,
                      title: name,
                    });
                    setSelected([]);
                    setModal("");
                    refresh();
                    toast("Mensagens guardadas para acessar offline.");
                  } catch (e) {
                    toast(e.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Check size={16} />
                Guardar mensagens
              </button>
            </div>
          </div>
        </Modal>
      )}
      {modal === "import" && (
        <Modal title="Importar arquivo" close={() => setModal("")}>
          <div className="form">
            <button
              className="import-option"
              disabled={busy}
              onClick={() => textNote.current.click()}
            >
              <FileText size={20} />
              <span>
                Importar uma nota<small>Texto ou Markdown · .txt e .md</small>
              </span>
              <ArrowUpRight size={16} />
            </button>
            <button
              className="import-option"
              disabled={busy}
              onClick={() => backup.current.click()}
            >
              <HardDrive size={20} />
              <span>
                Importar backup do Nórven
                <small>
                  {embedded
                    ? "Arquivo .elo-mobile deste aparelho"
                    : "Notas, mensagens e anexos de um arquivo .elo"}
                </small>
              </span>
              <ArrowUpRight size={16} />
            </button>
            <button
              className="import-option"
              disabled={busy}
              onClick={() => setModal("importChat")}
            >
              <MessageCircle size={20} />
              <span>
                Conversa do WhatsApp
                <small>Histórico exportado sem mídia · .txt</small>
              </span>
              <ChevronRight size={16} />
            </button>
          </div>
        </Modal>
      )}
      {modal === "importChat" && (
        <Modal title="Importar conversa" close={() => setModal("")}>
          <div className="form">
            <div className="import-heading">
              <MessageCircle size={25} />
              <div>
                <h3>Conversa do WhatsApp</h3>
                <p>
                  No celular: abra o grupo → menu → Mais → Exportar conversa →
                  Sem mídia. Importe o arquivo .txt.
                </p>
              </div>
            </div>
            <label>
              Nome do grupo
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Usar nome do arquivo"
                maxLength={100}
              />
            </label>
            <label>
              Formato das datas
              <select value={order} onChange={(e) => setOrder(e.target.value)}>
                <option value="dmy">Dia / mês / ano (Brasil)</option>
                <option value="mdy">Mês / dia / ano (EUA)</option>
              </select>
            </label>
            <button
              className="primary"
              disabled={busy}
              onClick={() => file.current.click()}
            >
              <Upload size={16} />
              {busy ? "Importando…" : "Escolher conversa .txt"}
            </button>
            <p className="fine">
              {web ? "O .txt contém somente texto. Você pode anexar arquivos à nota depois." : "O .txt contém somente texto. Para trazer mídias, conecte o WhatsApp e habilite o download de anexos."}
            </p>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => setModal("import")}
            >
              Voltar
            </button>
          </div>
        </Modal>
      )}
      {modal === "settings" && (
        <Modal title="Configurações" close={() => setModal("")}>
          <div className="form">
            <div
              className="settings-sections"
              role="group"
              aria-label="Seções de configurações"
            >
              {[
                ["general", "Geral"],
                ["files", "Arquivos"],
                ["connect", web ? "Dados" : "Conexões"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  aria-pressed={pane === key}
                  onClick={() => setPane(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="settings-content" hidden={pane !== "general"}>
              <AppearanceSettings {...appearance} />
              <AccountPanel />
              <ProfileSettings
                api={api}
                toast={toast}
                onChanged={(saved) => {
                  setProfile(saved);
                  refresh();
                }}
              />
            </div>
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
                  href={embedded ? "#backup" : "/api/backup"}
                  onClick={
                    embedded
                      ? async (e) => {
                          e.preventDefault();
                          setBusy(true);
                          try {
                            await nativeExport("backup");
                          } catch (error) {
                            toast(error.message);
                          } finally {
                            setBusy(false);
                          }
                        }
                      : undefined
                  }
                >
                  <Download size={20} />
                  <span>
                    Exportar backup completo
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
                  disabled={busy}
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
                {window.eloDesktop && (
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
            {pane === "connect" && web && (
              <div className="info">
                <HardDrive size={20} />
                <div>
                  <h3>Dados locais</h3>
                  <p>Suas notas ficam neste navegador. Para levar os dados a outro aparelho, exporte um backup em Arquivos e importe no destino. Limpar os dados do site apaga a cópia local.</p>
                  <p>Na web, importe conversas do WhatsApp em .txt. A conexão por QR Code está disponível no aplicativo para computador.</p>
                </div>
              </div>
            )}
            {pane === "connect" && !web && (
              <>
                <ServiceSettings toast={toast} refresh={refresh} />
                <div className="info">
                  <WifiOff size={20} />
                  <p>
                    Notas e anexos baixados funcionam offline. Internet só é
                    necessária para conectar o WhatsApp e receber mensagens
                    novas.
                  </p>
                </div>
                <p className="fine">
                  Nórven 1.6.5 ·{" "}
                  {isMobile
                    ? Capacitor.getPlatform()
                    : window.eloDesktop
                      ? "Desktop"
                      : "Web"}{" "}
                  · Integração independente com whatsapp-web.js. Mudanças no
                  WhatsApp podem exigir atualização do aplicativo.
                </p>
              </>
            )}
          </div>
        </Modal>
      )}
      {modal === "help" && (
        <Modal title="Seu espaço, sem complicação" close={() => setModal("")}>
          <div className="form help">
            {[
              [
                "01",
                "Capture uma ideia",
                "Clique em Nova nota para escrever. Na seta ao lado, escolha Lista de tarefas ou Importar arquivo. O salvamento é automático. Você também pode anexar imagens, vídeos, áudios e PDFs.",
              ],
              [
                "02",
                "Traga o que importa",
                web ? "Exporte uma conversa do WhatsApp sem mídia e importe o arquivo .txt." : "Conecte seu WhatsApp por QR Code e marque os grupos que quer acompanhar. Conversas individuais não são importadas.",
              ],
              [
                "03",
                "Você decide o que guardar",
                "Selecione mensagens na caixa de entrada, clique em Guardar e escolha o caderno e a nota.",
              ],
              [
                "04",
                "Guarde, encontre, compartilhe",
                "Busque por palavras e use seus cadernos. Exporte cada nota como texto ou PDF. Áudios e vídeos são reproduzidos no aplicativo; no PDF ficam identificados como anexos. Faça backups nas Configurações.",
              ],
            ].map(([n, t, p]) => (
              <div key={n}>
                <b>{n}</b>
                <section>
                  <h3>{t}</h3>
                  <p>{p}</p>
                </section>
              </div>
            ))}
            <div className="keyboard">
              <kbd>Ctrl K</kbd> Buscar ideias <kbd>Esc</kbd> Fechar janela
            </div>
          </div>
        </Modal>
      )}
      <input
        hidden
        type="file"
        accept=".txt"
        ref={file}
        onChange={async (e) => {
          let f = e.target.files[0];
          if (!f) return;
          e.target.value = "";
          if (f.size > 20000000)
            return toast("Escolha um arquivo de até 20 MB.");
          setBusy(true);
          try {
            let r = await post("/import/text", {
              text: await f.text(),
              name: name.trim() || f.name.replace(/\.txt$/i, ""),
              notebook_id: target,
              dateOrder: order,
            });
            toast(
              r.added + " mensagens novas importadas. Escolha quais guardar.",
            );
            setModal("");
            setChat("");
            setPending(true);
            nav("inbox");
            refresh();
          } catch (err) {
            toast(err.message);
          } finally {
            setBusy(false);
            e.target.value = "";
          }
        }}
      />
      <input
        hidden
        type="file"
        accept={embedded ? ".elo-mobile,.json" : ".elo"}
        ref={backup}
        onChange={async (e) => {
          let f = e.target.files[0];
          if (!f) return;
          setBusy(true);
          try {
            let d = new FormData();
            d.append("file", f);
            const restored = await api("/backup/restore", {
              method: "POST",
              body: d,
            });
            refresh();
            if (modal === "settings")
              api("/storage")
                .then(setStorage)
                .catch(() => {});
            else setModal("");
            toast(
              restored.added === 0
                ? "Todos os registros já estavam neste dispositivo."
                : "Backup importado. Dados atuais preservados.",
            );
          } catch (err) {
            toast(err.message);
          } finally {
            setBusy(false);
            e.target.value = "";
          }
        }}
      />
      <input
        hidden
        type="file"
        accept=".txt,.md"
        ref={textNote}
        onChange={async (e) => {
          let f = e.target.files[0];
          if (!f) return;
          e.target.value = "";
          if (f.size > 4200000)
            return toast(
              "Use uma nota de até 4,2 MB e 1 milhão de caracteres.",
            );
          setBusy(true);
          try {
            let n = await post("/notes", {
              notebook_id:
                book ||
                state.notebooks.find((n) => n.id === "personal")?.id ||
                state.notebooks[0].id,
              ...parseNoteFile(f.name, await f.text()),
            });
            setEditing(n);
            setModal("");
            refresh();
          } catch (err) {
            toast(err.message);
          } finally {
            setBusy(false);
          }
        }}
      />
      {dueNotices.length > 0 && (
        <section
          className="reminder-notice"
          role="alert"
          aria-label="Lembrete da agenda"
        >
          <header>
            <CalendarDays size={16} />É hora de lembrar
            <button
              aria-label="Fechar aviso"
              onClick={() => setDueNotices((a) => a.slice(1))}
            >
              <X size={15} />
            </button>
          </header>
          <h3>{dueNotices[0].title}</h3>
          {dueNotices[0].description && <p>{dueNotices[0].description}</p>}
          <div className="actions">
            <button
              className="secondary"
              onClick={async () => {
                try {
                  await post("/reminders/" + dueNotices[0].id + "/snooze", {
                    minutes: 10,
                    due_at: dueNotices[0].due_at,
                  });
                  setDueNotices((a) => a.slice(1));
                  refresh();
                } catch (error) {
                  toast(error.message);
                }
              }}
            >
              <Clock3 size={14} />
              Adiar 10 min
            </button>
            <button
              className="primary"
              onClick={async () => {
                try {
                  await post("/reminders/" + dueNotices[0].id + "/complete", {
                    due_at: dueNotices[0].due_at,
                  });
                  setDueNotices((a) => a.slice(1));
                  refresh();
                } catch (error) {
                  toast(error.message);
                }
              }}
            >
              <Check size={14} />
              Concluir
            </button>
          </div>
          <button
            className="notice-open"
            onClick={() => {
              nav("agenda");
              setDueNotices((a) => a.slice(1));
            }}
          >
            Ver minha agenda →
          </button>
        </section>
      )}
      {toastText && (
        <div className="toast" role="status">
          <CheckCheck size={20} />
          <span>{toastText}</span>
          {undo&&<button onClick={undo} className="nv-undo">Desfazer</button>}
          <Btn icon={X} label="Fechar aviso" onClick={() => setToast("")} />
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(enabled ? <Gate api={requestLocal} embedded={embedded}><App /></Gate> : <App />);
