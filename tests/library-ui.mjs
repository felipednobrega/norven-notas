// pnpm build && node tests/library-ui.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const puppeteer = require(
  require.resolve("puppeteer", {
    paths: [dirname(require.resolve("whatsapp-web.js"))],
  }),
);

export function launchBrowser() {
  const env = process.env;
  const local = {
    darwin: ["/Applications", join(homedir(), "Applications")].flatMap(
      (dir) => [
        join(dir, "Google Chrome.app/Contents/MacOS/Google Chrome"),
        join(dir, "Chromium.app/Contents/MacOS/Chromium"),
      ],
    ),
    linux: [
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/snap/bin/chromium",
    ],
    win32: [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA]
      .filter(Boolean)
      .map((dir) => join(dir, "Google/Chrome/Application/chrome.exe")),
  };
  const executablePath =
    env.PUPPETEER_EXECUTABLE_PATH ||
    env.CHROME_BIN ||
    env.CHROME_PATH ||
    env.CHROME ||
    local[process.platform]?.find(existsSync);
  return puppeteer.launch({
    executablePath,
    headless: true,
    args: ["--no-first-run", "--disable-gpu"],
  });
}

export function ready(server) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error("O servidor de teste não iniciou.")),
      15000,
    );
    let output = "";
    server.stdout.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/ELO_READY:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve("http://127.0.0.1:" + match[1]);
      }
    });
    server.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    server.once("exit", (code) => {
      clearTimeout(timer);
      reject(Error("Servidor encerrou: " + code));
    });
  });
}

async function checkLibrary(page, origin) {
  const title = "Roteiro de conteúdo";
  const content = "Revisar o material de lançamento.";
  const book = "Campanhas locais";
  const search = 'input[aria-label="Buscar notas"]';
  const themeToggle = "header.elo-top .elo-theme-toggle";
  const errors = [];
  page.setDefaultTimeout(8000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (res) => {
    if (res.url().startsWith(origin + "/api/") && res.status() >= 400)
      errors.push(res.status() + " " + res.url());
  });

  async function api(path, options) {
    const response = await fetch(origin + "/api" + path, options);
    assert.ok(response.ok, path + " HTTP " + response.status);
    return response.json();
  }
  async function click(selector, scope = page) {
    if (scope === page) return page.locator(selector).click();
    const el = await scope.waitForSelector(selector, { visible: true });
    await el.click();
  }
  async function fill(selector, value) {
    const el = await page.waitForSelector(selector, { visible: true });
    await el.click({ clickCount: 3 });
    await page.keyboard.press("Backspace");
    if (value) await el.type(value);
  }
  async function closeEditor() {
    await click(".modal > header button");
    await page.waitForSelector(".editor-title", { hidden: true });
  }
  async function assertTheme(theme) {
    await page.waitForFunction(
      (expected) => document.documentElement.dataset.theme === expected,
      {},
      theme,
    );
  }
  async function reloadWithTheme(theme) {
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(themeToggle, { visible: true });
    await assertTheme(theme);
  }
  async function assertThemeChoice(theme) {
    await assertTheme(theme);
    for (const choice of ["light", "dark"]) {
      const selector = '.modal [data-theme-choice="' + choice + '"]';
      await page.waitForSelector(selector, { visible: true });
      assert.equal(
        await page.$eval(selector, (el) => el.getAttribute("aria-pressed")),
        String(choice === theme),
        "Seleção de tema nas configurações: " + choice,
      );
    }
  }
  async function card() {
    const result = await page.waitForFunction(
      (text) =>
        [...document.querySelectorAll(".elo-card-title")]
          .find((node) => node.textContent.trim() === text)
          ?.closest(".elo-card"),
      {},
      title,
    );
    return result.asElement();
  }
  async function assertCards(query = "") {
    const expected = (await api("/notes?" + query)).notes
      .map((n) => n.title)
      .sort();
    await page
      .waitForFunction(
        (titles) => {
          const actual = [...document.querySelectorAll(".elo-card-title")]
            .map((el) => el.textContent.trim())
            .sort();
          return JSON.stringify(actual) === JSON.stringify(titles);
        },
        {},
        expected,
      )
      .catch(async (error) => {
        const actual = await page.$$eval(".elo-card-title", (els) =>
          els.map((el) => el.textContent.trim()).sort(),
        );
        assert.deepEqual(
          actual,
          expected,
          "Cartões para " + (query || "todas as notas"),
        );
        throw error;
      });
  }
  async function navigate(view) {
    await click('[data-view="' + view + '"]');
    await assertCards("view=" + view);
  }
  async function update(selector, field, value, scope) {
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url() === origin + "/api/notes/" + note.id &&
          res.request().method() === "PATCH",
      ),
      click(selector, scope),
    ]);
    assert.ok(response.ok(), selector);
    assert.equal((await api("/notes/" + note.id))[field], value, selector);
  }

  // Add a real attachment to the isolated library so the filter has a positive result.
  const task = await api("/notes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      notebook_id: "work",
      kind: "checklist",
      title: "Briefing da campanha",
      content: JSON.stringify([
        { text: "Revisar o texto", done: false },
        { text: "Aprovar as imagens", done: false },
      ]),
    }),
  });
  const form = new FormData();
  form.append(
    "files",
    new Blob(["Texto de teste"], { type: "text/plain" }),
    "briefing.txt",
  );
  await api("/notes/" + task.id + "/attachments", {
    method: "POST",
    body: form,
  });

  await page.setViewport({ width: 1440, height: 920 });
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".elo-app .workspace", { visible: true });
  assert.match(await page.title(), /Nórven/);
  await page.waitForSelector(".elo-brand", { visible: true });
  assert.match(await page.$eval(".elo-brand", (el) => el.innerText), /Nórven/);
  await assertTheme("dark");
  await click(themeToggle);
  await assertTheme("light");
  await reloadWithTheme("light");
  await click(".elo-profile");; await click('[data-section="general"]');
  await assertThemeChoice("light");
  for (const theme of ["dark", "light", "dark"]) {
    await click('.modal [data-theme-choice="' + theme + '"]');
    await assertThemeChoice(theme);
  }
  await click(".modal > header button");
  await page.waitForSelector(".modal", { hidden: true });
  await reloadWithTheme("dark");
  await assertCards();
  await click(".elo-add-book");
  await fill(".modal input:not([type=hidden])", book);
  await page.keyboard.press("Enter");
  await page.waitForSelector(".modal", { hidden: true });
  const notebook = (await api("/state")).notebooks.find((n) => n.name === book);
  assert.ok(notebook, "Caderno criado pela interface");
  await click('[aria-label="Renomear caderno"]');
  await fill(".modal input:not([type=hidden])", "Campanhas de inverno");
  await page.keyboard.press("Enter");
  await page.waitForSelector(".modal", { hidden: true });
  assert.equal(
    (await api("/state")).notebooks.find((n) => n.id === notebook.id).name,
    "Campanhas de inverno",
  );
  await click(".elo-create");
  await page.waitForFunction(() =>
    document.activeElement?.classList.contains("editor-title"),
  );
  await page.keyboard.type(title);
  await click('[aria-label="Petróleo"]');
  await fill(".editor-text", content);
  assert.equal(
    await page.$eval('select[aria-label="Caderno da nota"]', (el) => el.value),
    notebook.id,
  );
  await closeEditor();
  const note = (await api("/notes?notebook=" + notebook.id)).notes.find(
    (n) => n.title === title,
  );
  assert.equal(note?.color, "green");
  assert.equal(
    note?.content,
    content,
    "A nota foi salva com o caderno escolhido",
  );

  await page.reload({ waitUntil: "domcontentloaded" });
  await click(".elo-card-title", await card());
  await page.waitForSelector(".editor-title");
  assert.equal(await page.$eval(".editor-title", (el) => el.value), title);
  assert.equal(await page.$eval(".editor-text", (el) => el.value), content);
  assert.equal(
    await page.$eval('select[aria-label="Caderno da nota"]', (el) => el.value),
    notebook.id,
  );
  await closeEditor();

  await fill(search, "conteudo");
  await assertCards("q=conteudo");
  await fill(search, "");
  await assertCards();
  await navigate("tasks");
  await click(".elo-create");
  await fill(".editor-title", "Rotina mensal");
  await fill('[aria-label="Texto da tarefa"]', "Conferir relatórios");
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () =>
      document.querySelectorAll('[aria-label="Texto da tarefa"]')[1] ===
      document.activeElement,
  );
  await page.keyboard.type("Organizar arquivos");
  await closeEditor();
  const added = (await api("/notes?view=tasks")).notes.find(
    (n) => n.title === "Rotina mensal",
  );
  assert.equal(JSON.parse(added.content)[1].text, "Organizar arquivos");
  await navigate("attachments");
  await click(".elo-checks input[type=checkbox]");
  await page.waitForSelector('.elo-checks progress[value="1"]');
  assert.equal(
    JSON.parse((await api("/notes/" + task.id)).content)[0].done,
    true,
  );
  await navigate("all");
  const created = await card();
  await created.hover();
  await update(".elo-star", "favorite", true, created);
  await navigate("favorites");
  await click(".elo-more", await card());
  await update(".elo-trash", "deleted", true);
  await assertCards("view=favorites");
  await navigate("trash");
  await click(".elo-more", await card());
  await update(".elo-restore", "deleted", false);
  await assertCards("view=trash");
  await navigate("all");
  await page.screenshot({
    path: join(root, "test-results/library-desktop.png"),
  });

  await page.setViewport({
    width: 390,
    height: 844,
    isMobile: true,
    hasTouch: true,
  });
  await assertCards();
  await page.waitForSelector(".elo-drawer-toggle", { visible: true });
  await click(themeToggle);
  await assertTheme("light");
  await click(themeToggle);
  await assertTheme("dark");
  await page.evaluate(() => document.fonts.ready);
  const fits = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return (
      width <= 390 &&
      document.documentElement.scrollWidth <= width + 1 &&
      [...document.querySelectorAll(".workspace, .elo-card")].every((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.left >= -1 && r.right <= width + 1;
      })
    );
  });
  assert.ok(
    fits,
    "Não deve haver rolagem horizontal nem cartões cortados no celular",
  );
  await page.screenshot({
    path: join(root, "test-results/library-mobile.png"),
  });
  await click(".elo-drawer-toggle");
  await navigate("favorites");
  await click(".elo-card-title", await card());
  await page.waitForSelector(".editor-title");
  assert.equal(await page.$eval(".editor-text", (el) => el.value), content);
  await closeEditor();
  assert.deepEqual(errors, []);
}

async function run() {
  assert.ok(
    existsSync(join(root, "dist/index.html")),
    "Execute pnpm build antes deste teste.",
  );
  await mkdir(join(root, "test-results"), { recursive: true });
  const data = await mkdtemp(join(tmpdir(), "elo-library-ui-"));
  const server = spawn(process.execPath, ["server/index.js", "--production"], {
    cwd: root,
    env: { ...process.env, ELO_DATA_DIR: data, ELO_SYNC_HOST: "", PORT: "0" },
    windowsHide: true,
    stdio: ["ignore", "pipe", "inherit"],
  });
  let browser;
  try {
    const origin = await ready(server);
    browser = await launchBrowser();
    const page = await browser.newPage();
    try {
      await checkLibrary(page, origin);
      console.log("Biblioteca verificada no computador e em tela móvel.");
    } catch (error) {
      await page
        .screenshot({ path: join(root, "test-results/library-error.png") })
        .catch(() => {});
      throw error;
    }
  } finally {
    await browser?.close();
    if (server.exitCode === null && server.signalCode === null) {
      const stopped = once(server, "exit");
      server.kill();
      await stopped;
    }
    await rm(data, { recursive: true, force: true });
  }
}

if (import.meta.main) await run();
