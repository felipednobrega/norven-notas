// Entrada do aplicativo. Consulte docs/ARQUITETURA.md antes de mover responsabilidades.
import React, { useState, useEffect, useRef, useCallback } from "react";
import { LockedNote } from "./NoteTools.jsx";
import { isLocked } from "./locked.js";
import { createRoot } from "react-dom/client";
import { Gate, enabled } from "./cloud/Account.jsx";
import { FileText, BookOpen, MessageCircle, ChevronRight, ArrowUpRight, X, Check, CheckCheck, Upload, HardDrive, WifiOff, Loader2 } from "lucide-react";
import "@fontsource-variable/dm-sans";
import "./styles.css";
import Agenda from "./reminders/Agenda.jsx";
import Settings from "./Settings.jsx";
import { emptyProfile } from "./profile/model.js";
import { CalendarDays, Clock3 } from "lucide-react";

import { errorMessage, withDeadline, getStartupPhase } from "./mobile/startup.js";
import InboxView from "./Inbox.jsx";
import Library from "./Library.jsx";
import { Brand, useAppearance } from "./Appearance.jsx";
import "./theme.css";
import { parseNoteFile } from "./documents.js";
import { isMobile, web, embedded, mobileStorage, nativeExport, api, requestLocal, post, patch, appVersion } from "./localApi.js";
import { Btn, Modal, Message, paletteNames } from "./UiPrimitives.jsx";
import { Editor } from "./Editor.jsx";
import { Connect } from "./LegacyConnection.jsx";

if(isMobile)document.documentElement.classList.add('native-mobile')

// Composição da janela, navegação e consultas. O estado da conta fica em Gate.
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
  async function create(kind, quickText, template) {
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
        title: template?.title ?? (useTitle ? lines[0] : checklist && quick ? "Lista de tarefas" : ""),
        kind,
        content: template?.content ?? (checklist
          ? JSON.stringify(lines.filter(line => !quick || line.trim()).map(text => ({text,done:false})))
          : lines.slice(useTitle ? 1 : 0).join("\n")),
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
    setPane(["files","profile","account","connect"].includes(section) ? section : "general");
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
        <small>Nórven {appVersion} · Armazenamento neste aparelho</small>
      </div>
    );
  let title =
      state.notebooks.find((n) => n.id === book)?.name ||
      {
        all: "Todas as notas",
        favorites: "Favoritas",
        pinned: "Fixadas", recent: "Recentes",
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
        refresh={refresh}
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
        <Settings {...{pane,setPane,appearance,storage,profile,setProfile,toast,
          refresh,busy,setBusy,backup,setName,setModal}} />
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
                "Exporte uma conversa do WhatsApp sem mídia. Em Arquivos e backup, escolha Importar nota ou conversa e selecione o arquivo .txt.",
              ],
              [
                "03",
                "Você decide o que guardar",
                "Selecione mensagens na caixa de entrada, clique em Guardar e escolha o caderno e a nota.",
              ],
              [
                "04",
                "Guarde, encontre, compartilhe",
                "Toque numa etiqueta para filtrar as notas ou no alfinete para fixar uma nota no topo. No editor, grave um áudio e use Parar e anexar. O PDF identifica os anexos. Para guardar os arquivos originais, exporte um backup.",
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
