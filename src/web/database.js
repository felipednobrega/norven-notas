import init from "sql.js";
import wasm from "sql.js/dist/sql-wasm.wasm?url";

// Never send user data to the hosting service. Commit the SQLite snapshot
// and new media in one IndexedDB transaction, checking for concurrent writes.
function openStore(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("local");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function openWebDatabase(space='') {
  const name=space?'norven-web-'+space:'norven-web'
  const [SQL, store] = await Promise.all([init({ locateFile: () => wasm }), openStore(name)]);
  const pending = new Map();
  const channel = typeof BroadcastChannel === "function" && new BroadcastChannel(name);
  if (channel) channel.onmessage = () => window.dispatchEvent(new Event("elo-data-changed"));
  let db, version, dirty = false;
  function read(key) {
    if (pending.has(key)) return Promise.resolve(pending.get(key));
    return new Promise((resolve, reject) => {
      const request = store.transaction("local").objectStore("local").get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function reload() {
    const data = await read("snapshot");
    db?.close();
    db = new SQL.Database(data?.bytes);
    db.run("PRAGMA foreign_keys=ON");
    version = data?.version || 0;
    dirty = false;
    pending.clear();
  }
  function commit() {
    const bytes = db.export();
    db.run("PRAGMA foreign_keys=ON");
    return new Promise((resolve, reject) => {
      const tx = store.transaction("local", "readwrite");
      const local = tx.objectStore("local");
      const check = local.get("version");
      let conflict = false;
      check.onsuccess = () => {
        if ((check.result || 0) !== version) {
          conflict = true;
          tx.abort();
          return;
        }
        local.put({ version: version + 1, bytes }, "snapshot");
        local.put(version + 1, "version");
        for (const [path, data] of pending) local.put(data, path);
      };
      tx.oncomplete = () => {
        version++;
        dirty = false;
        pending.clear();
        if (channel) channel.postMessage(version);
        resolve();
      };
      tx.onabort = () => reject(Error(conflict
        ? "Outra aba alterou as notas. Tente salvar novamente."
        : "Falha ao salvar no navegador. Confira o espaço disponível e tente novamente."));
    });
  }
  async function operation(fn) {
    const work = async () => {
      if (!db || (await read("version") || 0) !== version) await reload();
      try {
        const result = await fn();
        if (dirty || pending.size) await commit();
        return result;
      } catch (e) {
        if (dirty || pending.size) await reload();
        throw e;
      }
    };
    return navigator.locks ? navigator.locks.request("norven-sql", work) : work();
  }
  const files = {
    async stat({ path }) {
      const data = await read(path);
      if (!data) throw Error("Arquivo ausente.");
      return { size: Math.floor(data.length * 0.75) };
    },
    async readFile({ path }) { return { data: await read(path) }; },
    async writeFile({ path, data }) { pending.set(path, data); },
    async deleteFile({ path }) { pending.delete(path); },
    async getUri({ path }) {
      const data = await read(path);
      if (!data) throw Error("Arquivo ausente.");
      const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
      return { uri: URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })) };
    }
  };
  return {
    files, operation,
    open() {},
    close() { db?.close(); store.close(); if (channel) channel.close(); },
    execute(sql) { dirty = true; db.run(sql); },
    query(sql, params = []) {
      if (sql.startsWith("PRAGMA journal_mode")) return { values: [] };
      const statement = db.prepare(sql);
      const values = [];
      try {
        statement.bind(params);
        while (statement.step()) values.push(statement.getAsObject());
      } finally { statement.free(); }
      return { values };
    },
    run(sql, params) {
      dirty = true;
      db.run(sql, params);
      return { changes: { changes: db.getRowsModified() } };
    },
    beginTransaction() { db.run("BEGIN"); },
    commitTransaction() { db.run("COMMIT"); },
    rollbackTransaction() { db.run("ROLLBACK"); }
  };
}
