import { launchBrowser } from "./library-ui.mjs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";

const origin = process.argv[2] || "http://127.0.0.1:4199/";
const browser = await launchBrowser();
const dir = await mkdtemp(join(tmpdir(), "norven-web-"));
const issues = [];
let page;
async function open(context, mobile) {
  page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", e => issues.push(e.message));
  page.on("request", r => {
    if (r.method() !== "GET" || r.url().includes("/api/")) issues.push(r.url());
  });
  await page.setViewport(mobile ? {width:390,height:844,isMobile:true,hasTouch:true} : {width:1320,height:900});
  await page.goto(origin, {waitUntil:"domcontentloaded"});
  await page.waitForSelector(".elo-create", {visible:true});
  assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
}
async function press(selector, text) {
  const btn = await page.waitForFunction((s,t)=>[...document.querySelectorAll(s)].find(e=>e.textContent.includes(t) && e.getClientRects().length && !e.disabled),{},selector,text);
  await btn.asElement().click();
}
async function download(selector, ext) {
  await page.click(selector);
  for(let i=0;i<150;i++){
    const name=(await readdir(dir)).find(n=>n.endsWith(ext));
    if(name) return join(dir,name);
    await wait(100);
  }
  throw Error("Download "+ext);
}
try {
  await open(browser.defaultBrowserContext(), true);
  await page.tap(".elo-create");
  await page.waitForSelector(".editor-text");
  await page.type(".editor-text","Teste Nórven 381");
  await (await page.$("input[type=file][multiple]")).uploadFile("desktop/norven.png");
  await page.waitForFunction(()=>document.querySelector(".attachments img")?.naturalWidth>0);
  await page.waitForSelector(".editor-footer .primary:not(:disabled)");
  await wait(220);
  await page.tap(".editor-footer .primary");
  await page.waitForSelector(".editor-text",{hidden:true});
  await page.reload();
  await page.waitForFunction(()=>document.querySelector(".elo-grid")?.textContent.includes("Teste Nórven 381"));
  console.log("Mobile e persistência OK");
  await page.click(".elo-card-title");
  await page.waitForFunction(()=>document.querySelector(".attachments img")?.naturalWidth>0);
  const client = await page.createCDPSession();
  await client.send("Page.setDownloadBehavior",{behavior:"allow",downloadPath:dir});
  const pdf=await download('button[aria-label="Exportar PDF"]',".pdf");
  assert.equal((await readFile(pdf)).toString("ascii",0,5),"%PDF-");
  assert((await readFile(await download('button[aria-label="Baixar texto"]',".md"),"utf8")).includes("Teste Nórven"));
  await page.click(".editor-footer .primary");
  await page.waitForSelector(".editor-text",{hidden:true});
  await page.click(".elo-drawer-toggle");
  await press(".elo-nav button","Arquivos e backup");
  await page.waitForSelector(".export-tip");
  const file=await download('a[href="#backup"]',".elo-mobile");
  assert.equal(JSON.parse(await readFile(file,"utf8")).media.length,1);
  console.log("PDF, Markdown, backup OK");
  await open(await browser.createBrowserContext(), false);
  assert.equal(await page.$(".elo-card-title"),null);
  await press(".elo-nav button","Arquivos e backup");
  await page.waitForSelector(".export-tip");
  await (await page.$('input[accept*=".elo-mobile"]')).uploadFile(file);
  await page.waitForSelector(".elo-card-title");
  await page.reload();
  await page.waitForSelector(".elo-card-title");
  await page.click(".elo-card-title");
  await page.waitForFunction(()=>document.querySelector(".attachments img")?.naturalWidth>0);
  assert.equal(await page.$eval(".editor-text",el=>el.value),"Teste Nórven 381");
  assert.deepEqual(issues,[]);
  console.log("Desktop, isolamento e restauração com anexo OK",origin);
} catch(error) {
  console.log(issues,await page.evaluate(()=>document.body.innerText.slice(-900)).catch(()=>""));
  throw error;
} finally {
  await browser.close();
  await rm(dir,{recursive:true,force:true});
}
