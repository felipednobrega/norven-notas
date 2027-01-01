// Edição, histórico, anexos e exportação da nota aberta. Não acessa diretamente o Supabase.
import React, { useState, useEffect, useRef, useCallback, useLayoutEffect } from "react";
import Scan from "./Scan.jsx";
import Voice from "./Voice.jsx";
import { Versions } from "./NoteTools.jsx";
import { isLocked } from "./locked.js";
import { Plus, Star, X, Check, CheckCheck, Download, Paperclip, Loader2, FileDown } from "lucide-react";
import EmailNoteButton from "./profile/EmailNoteButton.jsx";
import { readCompleteNote, fileName, markdown, downloadFile } from "./documents.js";
import { isMobile, web, embedded, nativeExport, api, patch } from "./localApi.js";
import { Btn,Modal,Message,Media,paletteNames } from "./UiPrimitives.jsx";

// Editor da nota aberta. O conteúdo em digitação tem precedência sobre
// atualizações de tela; a fila serializa salvamento, troca de nota e saída.
function Editor({ initial, notebooks, close, refresh, toast, notes, switchTo }) {
  let [n, setN] = useState(initial),
    [full, setFull] = useState(initial),
    [status, setStatus] = useState((web ? "Salvo neste navegador" : "Salvo neste dispositivo")),
    [exporting, setExporting] = useState(""),
    [tag, setTag] = useState(""),
    [voiceBusy, setVoiceBusy] = useState(false),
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
  const voiceRef = useRef(false);
  const lockVoice = (value) => {
    voiceRef.current = value;
    setVoiceBusy(value);
    setBusy(value);
  };
  const change = (b) => setN((v) => ({ ...v, ...b }));
  const attachments = useRef(null);
  const recordedName = useRef("");
  // Mostre o áudio recém-anexado sem mover a tela durante a edição normal.
  useLayoutEffect(() => {
    if (!recordedName.current) return;
    const player = [...attachments.current.querySelectorAll("[data-attachment]")]
      .find(node => node.dataset.attachment === recordedName.current);
    if (player) {
      recordedName.current = "";
      player.scrollIntoView({block:"center"});
    }
  }, [full,voiceBusy]);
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
      .then(() => {
        // Envie apenas os campos editados. Uma mudança de título não deve
        // sobrescrever texto ou favoritos recebidos de outro aparelho.
        const before = JSON.parse(saved.current);
        const fields = ["title","content","kind","notebook_id","tags","color","favorite"];
        const diff = fields.filter(k=>JSON.stringify(s[k])!==JSON.stringify(before[k]));
        if (!diff.length) return;
        return patch("/notes/" + s.id, Object.fromEntries(diff.map(k=>[k,s[k]])));
      });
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
      toast(voiceRef.current ? "Finalize ou descarte o áudio antes de fechar." : "Aguarde o arquivo terminar de salvar.");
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
            voiceRef.current ? "Finalize ou descarte o áudio antes de fechar." : "Aguarde o anexo ou PDF terminar de salvar antes de fechar o aplicativo.",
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
  useEffect(() => {
    // Um editor aberto não recebia as alterações já salvas no SQLite.
    // Não substituir texto se o usuário começou a digitar durante a consulta.
    const reloadRemote = async () => {
      const clean = () => !busyRef.current && !closing.current &&
        queued.current === null && JSON.stringify(latest.current) === saved.current;
      if (!clean()) return;
      try {
        const next = await api('/notes/' + initial.id);
        if (!clean() || next.id !== latest.current.id) return;
        saved.current = JSON.stringify(next);
        latest.current = next;
        setFull(next);
        setN(next);
      } catch (e) { toast(e.message); }
    };
    window.addEventListener('norven-synced', reloadRemote);
    return () => window.removeEventListener('norven-synced', reloadRemote);
  }, [initial.id,toast]);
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
          <Voice busy={busy} setBusy={lockVoice} toast={toast} onFile={async recording=>{
            await save()
            const body=new FormData()
            body.append("files",recording)
            await api("/notes/"+n.id+"/attachments",{method:"POST",body})
            refresh();
            // Se a leitura falhar após a gravação, não anexe o mesmo arquivo de novo.
            recordedName.current=recording.name;
            try { await load(); toast("Áudio salvo nesta nota.") }
            catch { toast("Áudio salvo. Reabra a nota para ouvir.") }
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
        {n.kind==="text"&&!isLocked(n)&&<Scan key={n.id} note={n} {...{api,toast,busy,setBusy}}
          append={value=>change({content:[latest.current.content,value].filter(Boolean).join("\n")})}
          attach={async file=>{
            await save()
            const body=new FormData()
            body.append("files",file)
            await api("/notes/"+n.id+"/attachments",{method:"POST",body})
            await load();refresh()
          }}
          follow={async id=>{
            if(closing.current||busyRef.current)return
            closing.current=true
            try{
              await save();await queue.current
              const target=await api("/notes/"+encodeURIComponent(id))
              if(JSON.stringify(latest.current)!==saved.current)return toast("Conclua a edição antes de trocar de nota.")
              if(!target?.id||target.deleted)return toast("Nota indisponível ou na lixeira.")
              switchTo(target)
            }catch(e){toast(e.message)}finally{closing.current=false}
          }}/>}
        <div className="attachments" ref={attachments}>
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
            {busy && !exporting && !voiceBusy ? "Salvando…" : "Anexar"}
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

export { Editor };
