import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { launchBrowser, ready } from "./library-ui.mjs";

const data = await mkdtemp(join(tmpdir(), "norven-phone-"));
const out = "test-results/mobile-layout";
await mkdir(out, { recursive: true });
const server = spawn(process.execPath, ["server/index.js", "--production"], {
  env: { ...process.env, PORT: "0", ELO_DATA_DIR: data, ELO_SYNC_HOST: "" },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser, page;
const problems = [];
try {
  const origin = await ready(server);
  browser = await launchBrowser();
  for (const [width, height, theme] of [
    [390, 844, "dark"],
    [320, 568, "dark"],
    [360, 740, "light"],
    [430, 932, "light"],
    [768, 1024, "dark"],
    [844, 390, "light"],
  ]) {
    console.log("viewport", width, height, theme);
    page = await browser.newPage();
    page.setDefaultTimeout(4000);
    page.on("pageerror", (e) => problems.push(e.message));
    const viewport = {
      width,
      height,
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
    };
    await page.setViewport(viewport);
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".elo-card-title");
    await page.evaluate(() => document.fonts.ready);
    const tap = async (s) => {
      const e = await page.waitForSelector(s, { visible: true });
      await e.tap();
    };
    const scan = async (id) => {
      await wait(95);
      const issues = await page.evaluate(() => {
        const result = [];
        for (const el of document.querySelectorAll(
          "html,body,.modal,.modal .form,.elo-sidebar,.elo-main,.elo-top,.editor,.elo-heading,.editor-footer,.elo-filter,.profile-settings,.calendar-panel,.agenda-page,.elo-card,.settings-sections,.elo-inbox,.checklist,.editor-tools,.storage-card,.elo-nav",
        )) {
          if (el.clientWidth > 0 && el.scrollWidth - el.clientWidth > 2)
            result.push(
              (el.className || el.tagName) +
                " " +
                el.scrollWidth +
                "/" +
                el.clientWidth,
            );
        }
        return result;
      });
      if (issues.length) {
        console.log(id, issues);
        problems.push({ width, id, issues });
      }
      if (issues.length || [320, 390, 430, 844].includes(width))
        await page.screenshot({ path: out + "/" + width + "-" + id + ".png" });
    };
    const close = async () => {
      await tap(".modal > header button");
      await page.waitForSelector(".modal", { hidden: true });
    };
    const go = async (key) => {
      await tap(".elo-drawer-toggle");
      await tap('.elo-nav [data-view="' + key + '"]');
      await page.waitForSelector(".elo-sidebar.opened", { hidden: true });
    };
    if (
      (await page.evaluate(() => document.documentElement.dataset.theme)) !==
      theme
    )
      await tap(".elo-theme-toggle");
    await scan("home");
    const compact=width===844
    assert.equal(await page.$eval('.elo-today',el=>el.dataset.compact),String(compact))
    await tap('.nv-greeting-toggle')
    await page.waitForSelector('.elo-today[data-compact="'+!compact+'"]')
    await scan('toggle')
    await tap('.nv-greeting-toggle')
    await page.waitForSelector('.elo-today[data-compact="'+compact+'"]')
    if (width === 390) {
      await tap(".elo-theme-toggle");
      await scan("light");
      await tap(".elo-theme-toggle");
    }
    await tap('.elo-switch button[aria-label="Lista"]');
    await scan("list");
    await tap(".elo-create");
    await page.waitForSelector(".editor-text");
    await scan("editor");
    await page.setViewport({
      ...viewport,
      height: Math.max(265, Math.round(height * 0.55)),
    });
    await tap(".editor-text");
    await page.keyboard.type("Revisar no celular " + width);
    await scan("keyboard");
    await page.setViewport(viewport);
    await tap(".editor-footer .primary");
    await page.waitForSelector(".editor-text", { hidden: true });
    await tap(".elo-search input");
    await page.keyboard.type("celular " + width);
    await page.waitForFunction(
      (w) =>
        document
          .querySelector(".elo-grid")
          ?.textContent.includes("celular " + w),
      {},
      width,
    );
    await tap(".elo-search button");
    await go("tasks");
    await tap(".elo-create");
    await page.waitForSelector(".checklist");
    await tap('[aria-label="Texto da tarefa"]');
    await page.keyboard.type("Terminar");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Enviar");
    assert.deepEqual(
      await page.$$eval('[aria-label="Texto da tarefa"]', (els) =>
        els.map((e) => e.value),
      ),
      ["Terminar", "Enviar"],
    );
    await tap(".checklist input[type=checkbox]");
    await scan("task");
    await close();
    await go("agenda");
    await page.waitForSelector(".calendar-grid");
    await scan("agenda");
    await tap(".agenda-empty button");
    await page.waitForSelector(".agenda-form");
    await scan("reminder");
    await close();
    await go("inbox");
    await page.waitForSelector(".elo-inbox");
    await scan("inbox");
    await tap(".ei-sources button");
    await page.waitForSelector('[aria-label="Importar conversa"]');
    await scan("import");
    await close();
    await tap(".elo-drawer-toggle");
    await scan("menu");
    await tap(".elo-profile");
    await page.waitForSelector(".profile-fields");
    await scan("profile");
    await tap('[data-section=files]');
    await scan("files");
    await tap('[data-section=connect]');
    await scan("connections");
    await close();
    await page.close();
  }
  assert.deepEqual(problems, []);
  console.log("mobile layouts OK");
} catch (e) {
  if (page && !page.isClosed())
    await page.screenshot({ path: out + "/failure.png" });
  throw e;
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const done = once(server, "exit");
    server.kill();
    await done;
  }
  await rm(data, { recursive: true, force: true });
}
