// Telas de conexão legadas. Isoladas da sincronização da biblioteca e da conta Google.
import React, { useState, useEffect, useCallback } from "react";
import { enabled } from "./cloud/Account.jsx";
import { Link2, Search, MessageCircle, Inbox, Settings2, ChevronRight, CheckCheck, Download, ShieldCheck, HardDrive, Loader2 } from "lucide-react";
import { isMobile, mobileStorage, api, post } from "./localApi.js";
import { Modal } from "./UiPrimitives.jsx";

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

export { Connect,ServiceSettings };
