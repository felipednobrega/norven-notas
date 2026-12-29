// Run after vite build. Uses temporary databases, a headless browser and sample files only.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { launchBrowser, ready } from "./library-ui.mjs";

const dir = await mkdtemp(join(tmpdir(), "norven-docs-"));
const output = resolve("test-results/documents");
await mkdir(output, { recursive: true });
const downloads = await mkdtemp(join(output, "run-"));
console.log(downloads);
const servers = [];
async function start(name) {
  const s = spawn(process.execPath, ["server/index.js", "--production"], {
    env: {
      ...process.env,
      PORT: "0",
      ELO_DATA_DIR: join(dir, name),
      ELO_SYNC_HOST: "",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  servers.push(s);
  return ready(s);
}
let browser, page;
try {
  const origin = await start("source");
  const api = async (path, data, base = origin) => {
    const r = await fetch(
      base + "/api" + path,
      data instanceof FormData
        ? { method: "POST", body: data }
        : data
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(data),
            }
          : {},
    );
    const body = await r.json();
    assert.ok(r.ok, JSON.stringify(body));
    return body;
  };
  const notebook_id = (
    await api("/notebooks", { name: "Estúdio", color: "blue" })
  ).id;
  const note = async (n) => api("/notes", { notebook_id, ...n });
  const list = await note({
    title: "Lançamento da coleção",
    kind: "checklist",
    tags: ["produção", "outono"],
    content: JSON.stringify(
      [
        "Confirmar as peças e as cores da coleção com os fornecedores.",
        "Reservar o estúdio para a sessão de fotos.",
        "Fotografar cada peça de frente, de lado e de costas.",
        "Conferir o enquadramento das fotos no celular.",
        "Revisar o guia de tamanhos e o estoque de cada cor.",
        "Testar a compra do início ao fim antes de abrir a loja.",
        "Programar o envio da campanha de lançamento.",
        "Acompanhar os primeiros pedidos e as dúvidas dos clientes.",
      ].map((text, i) => ({ text, done: i < 5 })),
    ),
  });
  const text = await note({
    title: "Direção de arte",
    tags: ["marca"],
    content:
      "## Luz e composição\nUsar um fundo grafite para a versão escura e branco puro para a versão clara. Preservar o contraste entre o símbolo e a superfície.\n\n## Enquadramento\nCentralizar o símbolo e manter a mesma margem nos quatro lados. Conferir se a dobra do N continua visível no tamanho de ícone.\n\n## Entrega\nSalvar o original em vetor e preparar uma versão em PNG para o aplicativo.",
  });
  const assets = new FormData();
  assets.append(
    "files",
    new Blob([await readFile("desktop/norven.png")], { type: "image/png" }),
    "Símbolo.png",
  );
  assets.append(
    "files",
    new Blob(["ref"], { type: "text/plain" }),
    "Anotações.txt",
  );
  await api("/notes/" + text.id + "/attachments", assets);
  const history = Array.from(
    { length: 121 },
    (_, i) =>
      "15/12/2026, 10:" +
      String(i % 60).padStart(2, "0") +
      " - " +
      (i % 2 ? "Ana" : "João") +
      ": Mensagem " +
      String(i + 1).padStart(3, "0") +
      " da equipe.",
  );
  await api("/import/text", {
    text: history.join("\n"),
    name: "Estúdio",
    notebook_id,
  });
  const ids = [];
  let cursor = "";
  while (ids.length < 121) {
    let { messages } = await api("/messages" + cursor);
    assert.ok(messages.length);
    ids.push(...messages.map((m) => m.id));
    const last = messages.at(-1);
    cursor = "?before=" + last.sent_at + "&before_id=" + last.id;
  }
  const chat = await api("/messages/save", {
    notebook_id,
    ids,
    title: "Reunião da equipe",
  });
  browser = await launchBrowser();
  page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") console.error(msg.text());
  });
  page.setDefaultTimeout(7000);
  const client = await page.createCDPSession();
  await client.send("Page.setDownloadBehavior", {
    behavior: "allow",
    downloadPath: downloads,
  });
  await page.setViewport({ width: 1280, height: 910 });
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".elo-card-title");
  const press = async (selector, text) => {
    const button = await page.waitForFunction(
      (s, t) =>
        [...document.querySelectorAll(s)].find(
          (b) =>
            b.textContent.includes(t) &&
            b.getClientRects().length &&
            !b.disabled,
        ),
      {},
      selector,
      text,
    );
    await button.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await wait(180);
    await button.asElement().click();
  };
  async function download(ext, fn) {
    const old = await readdir(downloads);
    await fn();
    for (let i = 0; i < 150; i++) {
      const file = (await readdir(downloads)).find(
        (f) => !old.includes(f) && f.endsWith(ext),
      );
      if (file) {
        console.log("OK", file);
        return join(downloads, file);
      }
      await wait(80);
    }
    throw Error("Download " + ext + " falhou.");
  }
  let md;
  for (const n of [list, text, chat]) {
    if (n === text)
      await page.setViewport({
        width: 390,
        height: 844,
        isMobile: true,
        hasTouch: true,
      });
    await press(".elo-card-title", n.title);
    await page.waitForSelector(".editor-footer");
    await wait(300);
    await client.send("Page.setDownloadBehavior", {
      behavior: "allow",
      downloadPath: downloads,
    });
    const pdf = await download(".pdf", () =>
      press(".editor-footer button", "Exportar PDF"),
    );
    const file = await readFile(pdf);
    assert.equal(file.toString("ascii", 0, 5), "%PDF-");
    assert.ok(file.length > 10000);
    if (n === list)
      md = await download(".md", () =>
        press(".editor-footer button", "Baixar texto"),
      );
    await press(".editor-footer button", "Concluir");
    await page.waitForSelector(".editor-footer", { hidden: true });
  }
  await page.click(".elo-drawer-toggle");
  await press(".elo-nav button", "Arquivos e backup");
  await page.waitForSelector(".export-tip");
  await page.screenshot({ path: join(downloads, "files-mobile.png") });
  await page.setViewport({
    width: 1280,
    height: 910,
    isMobile: false,
    hasTouch: false,
  });
  if (!(await page.$(".export-tip")))
    await press(".elo-nav button", "Arquivos e backup");
  await page.waitForSelector(".export-tip");
  await page.screenshot({ path: join(downloads, "files.png") });
  const backup = await download(".elo", () =>
    press(".modal a", "Exportar backup"),
  );
  await press(".modal button", "Importar nota ou conversa");
  await page.waitForSelector('[aria-label="Importar arquivo"]');
  await (await page.$('input[accept=".txt,.md"]')).uploadFile(md);
  await page.waitForSelector(".editor-title");
  assert.equal(await page.$eval(".editor-title", (e) => e.value), list.title);
  assert.equal((await page.$$('[aria-label="Texto da tarefa"]')).length, 8);
  const dest = await start("dest");
  await page.goto(dest, { waitUntil: "domcontentloaded" });
  await press(".elo-nav button", "Arquivos e backup");
  const input = await page.$('input[accept=".elo"]');
  for (let i = 0; i < 2; i++) {
    const waitRestore = page.waitForResponse((r) =>
      r.url().endsWith("/backup/restore"),
    );
    await input.uploadFile(backup);
    const result = await waitRestore;
    const restoredData = await result.json();
    assert.ok(result.ok(), JSON.stringify(restoredData));
    assert.equal(restoredData.added > 0, i === 0);
    const read = (path) => api(path, null, dest);
    assert.equal((await read("/notes/" + chat.id)).total_messages, 121);
    assert.equal((await read("/notes/" + list.id)).content, list.content);
    const restored = await read("/notes/" + text.id);
    assert.equal(restored.attachments.length, 2);
    const image = restored.attachments.find((f) => f.mime === "image/png");
    assert.equal(image.name, "Símbolo.png");
    assert.deepEqual(
      Buffer.from(
        await (await fetch(dest + "/api/media/" + image.id)).arrayBuffer(),
      ),
      await readFile("desktop/norven.png"),
    );
  }
  assert.deepEqual(errors, []);
  console.log("OK: Markdown, PDF e restauração dupla em outro perfil");
} catch (error) {
  if (page)
    await page
      .screenshot({ path: join(downloads, "failure.png") })
      .catch(() => {});
  throw error;
} finally {
  await browser?.close();
  for (const s of servers)
    if (s.exitCode === null && s.signalCode === null) {
      const end = once(s, "exit");
      s.kill();
      await end;
    }
  await rm(dir, { recursive: true, force: true });
}
