// Fronteira da interface com SQLite, IndexedDB e o serviço local do Electron.
import { Capacitor } from '@capacitor/core'
import {changed as cloudChange} from './cloud/Account.jsx'
export { version as appVersion } from '../package.json'
const isMobile = Capacitor.isNativePlatform();
const web = import.meta.env.MODE === "web";
const embedded = isMobile || web;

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

// Só as ações do usuário disparam envio. O retorno da nuvem usa requestLocal
// diretamente para não criar um ciclo download -> alteração -> upload.
async function api(p, o = {}) {
  const result=await requestLocal(p,o)
  if(o.method && o.method!=='GET' && p!=='/layout' && p!=='/cloud-state' && !p.startsWith('/drafts/') && !p.startsWith('/whatsapp/'))cloudChange()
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

export {isMobile,web,embedded,mobileStorage,nativeExport,api,requestLocal,post,patch}
