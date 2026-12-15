import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, preview } from "vite";
import { chromium } from "playwright";
let directory, fixtureServer, browser, fixtureBase, productServer, productBase;
const identities = { escrowAddress: `0x${"1".repeat(40)}`, tokenAddress: `0x${"2".repeat(40)}`, authorityAddress: `0x${"3".repeat(40)}`, chainId: 11155111 };
before(async () => {
  directory = await mkdtemp(join(tmpdir(), "ephirum-match-lobby-"));
  await build({ configFile: false, logLevel: "error", plugins: [{
    name: "wallet-boundary-fixture", enforce: "pre",
    transform(code, id) { if (id.endsWith("/match-lobby.ts")) return code.replace('from "../lib/match/wallet"', 'from "virtual:fixture-wallet"'); },
    resolveId(id) { if (id === "virtual:fixture-wallet") return "\0fixture-wallet"; },
    load(id) { if (id === "\0fixture-wallet") return `
      export function readMatchConfig(){return ${JSON.stringify({ api: "", escrow: identities.escrowAddress, authority: identities.authorityAddress, token: identities.tokenAddress, hash: "0x" + "4".repeat(64) })};}
      export class MatchWallet {
        constructor(_provider,_config,clear){this.clear=clear;globalThis.clearMatchWallet=clear;}
        async connect(connected){const address="0x"+"5".repeat(40);connected?.(address);return address} async sign(){if(globalThis.rejectSign)throw Object.assign(new Error("User rejected"),{code:4001});return "fixture-signature"}
        async entry(){return this.ticket??globalThis.failedTicket??null} async enter(){if(this.ticket??globalThis.failedTicket)return this.ticket??globalThis.failedTicket;globalThis.entries=(globalThis.entries??0)+1;return this.ticket={id:1n,confirmed:false,funded:false,started:false,settled:false,deadline:9999999999}}
        async confirm(){this.ticket.confirmed=true;this.ticket.funded=true;return true} async mint(){globalThis.mints=(globalThis.mints??0)+1}
        async refundExpired(){} async refundFailed(){globalThis.refunds=(globalThis.refunds??0)+1;this.ticket=null;globalThis.failedTicket=null;} dispose(){}
      }`; },
  }], build: { outDir: directory, emptyOutDir: true, lib: { entry: resolve("src/ui/match-lobby.ts"), formats: ["es"], fileName: () => "lobby.js" } } });
  fixtureServer = await preview({ configFile: false, build: { outDir: directory }, preview: { host: "127.0.0.1", port: 0 } });
  fixtureBase = `http://127.0.0.1:${fixtureServer.httpServer.address().port}`;
  productServer = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  productBase = `http://127.0.0.1:${productServer.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true });
});
after(async () => {
  await browser?.close();
  for (const server of [fixtureServer, productServer]) await new Promise(done => server ? server.httpServer.close(done) : done());
  if (directory) await rm(directory, { recursive: true, force: true });
});
for (const width of [1280, 390]) test(`two primary modes and honest deployment gate at ${width}px`, async () => {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  try {
    await page.goto(productBase);
    assert.equal(await page.locator("#open-picker-btn").textContent(), "Play");
    assert.equal(await page.locator("#open-sepolia-btn").textContent(), "Play with Friends");
    await page.locator("#open-picker-btn").click();
    assert.equal(await page.locator("#match-title").textContent(), "Play");
    assert.deepEqual(await page.locator(".match-payouts strong").allTextContents(), ["30", "18", "9", "3", "0", "0"]);
    assert.equal(await page.locator("[data-connect]").isDisabled(), true);
    assert.match(await page.locator("[data-status]").textContent(), /deployed|set up/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const fits = await page.locator(".match-dialog").evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; });
    assert.equal(fits, true);
    await page.locator("[data-close]").click();
    await page.locator("#open-sepolia-btn").click();
    assert.equal(await page.locator("#match-title").textContent(), "Play with Friends");
  } finally { await page.close(); }
});

async function fixture(mode = "friends", failed = false, rejectSign = false) {
  const page = await browser.newPage();
  const requests = [];
  let state = { phase: "idle" };
  let unauthorized = false;
  await page.route("**/api/match/**", async route => {
    const path = new URL(route.request().url()).pathname.replace("/api/match", "");
    if (path === "/state" && unauthorized) return route.fulfill({ status: 401, json: { error: "Session expired. Reconnect." } });
    const body = route.request().postDataJSON();
    requests.push({ path, body });
    let response;
    if (path === "/config") response = identities;
    else if (path === "/challenge") response = { message: "Wallet-bound fixture challenge" };
    else if (path === "/authenticate") response = { session: "fixture-session" };
    else if (path === "/friends/create" || path === "/queue") response = state = { phase: "waiting", mode, host: true, code: "ABCD1234", remainingMs: 30000, players: [{ name: "You", bot: false }], entryId: "1" };
    else if (path === "/friends/start" && !body.fillBots) return route.fulfill({ status: 400, json: { error: "Six real players are required without bots" } });
    else if (path === "/friends/start") response = state = { ...state, phase: "playing", slot: 0, arena: {}, vision: {}, players: [{ name: "You", bot: false }, ...Array.from({ length: 5 }, () => ({ name: "Bot", bot: true }))] };
    else if (path === "/leave") response = state = { phase: "idle" };
    else response = state;
    await route.fulfill({ json: response });
  });
  await page.goto(`${fixtureBase}/lobby.js`);
  await page.evaluate(async mode => {
    document.body.innerHTML = '<main id="test-root"></main>';
    window.ethereum = { request() {}, on() {}, removeListener() {} };
    const { mountMatchLobby } = await import("/lobby.js");
    window.lobby = mountMatchLobby({ root: document.querySelector("#test-root"), selection: () => ({ mapId: 0, name: "You", skin: 0 }), onMatch: s => { window.launched = s; }, onState() {}, onIdentityChange() { window.identityCleared = true; } });
    window.lobby.open(mode);
  }, mode);
  if (failed) await page.evaluate(() => { window.failedTicket = { id: 1n, confirmed: true, funded: false, started: false, settled: false, deadline: 9999999999 }; });
  if (rejectSign) await page.evaluate(() => { window.rejectSign = true; });
  await page.locator("[data-connect]").click();
  if (rejectSign) await page.waitForFunction(() => document.querySelector("[data-connect]").textContent === "Finish wallet sign-in");
  else await page.waitForFunction(() => document.querySelector("[data-connect]").hidden);
  return { page, requests, setState: next => { state = next; }, expireSession: () => { unauthorized = true; } };
}

test("connected wallet with rejected sign-in shows retry instead of Connect wallet", async () => {
  const { page } = await fixture("play", false, true);
  try {
    assert.match(await page.locator("[data-wallet]").textContent(), /Wallet connected:.*Sepolia.*pending/);
    assert.match(await page.locator("[data-status]").textContent(), /cancelled/);
    assert.equal(await page.locator("[data-play]").isHidden(), true);
    await page.evaluate(() => { window.rejectSign = false; });
    await page.locator("[data-connect]").click();
    await page.waitForFunction(() => document.querySelector("[data-connect]").hidden);
    assert.equal(await page.locator("[data-connect]").isHidden(), true);
    assert.equal(await page.locator("[data-play]").isVisible(), true);
  } finally { await page.close(); }
});

test("friends host can wait for six humans or explicitly fill five empty seats with bots", async () => {
  const { page, requests } = await fixture();
  try {
    await page.locator("[data-create]").click();
    await page.waitForFunction(() => !document.querySelector("[data-host]").hidden);
    assert.equal(await page.locator("[data-invite-code]").inputValue(), "ABCD1234");
    assert.equal(await page.locator("[data-players] li").count(), 6);
    await page.locator("[data-fill]").uncheck();
    await page.locator("[data-start]").click();
    await page.waitForFunction(() => !document.querySelector("[data-start]").disabled);
    assert.equal(await page.evaluate(() => !!window.launched), false);
    await page.locator("[data-fill]").check();
    await page.locator("[data-start]").click();
    await page.waitForFunction(() => !!window.launched);
    assert.equal(await page.evaluate(() => window.launched.players.filter(p => p.bot).length), 5);
    assert.deepEqual(requests.filter(r => r.path === "/friends/start").map(r => r.body.fillBots), [false, true]);
    assert.equal(await page.evaluate(() => window.entries), 1);
    await page.evaluate(() => window.clearMatchWallet());
    assert.equal(await page.evaluate(() => window.identityCleared), true);
  } finally { await page.close(); }
});

test("public Play queues one paid entry and offers leave-and-refund while waiting", async () => {
  const { page, requests } = await fixture("play");
  try {
    await page.locator("[data-play]").click();
    await page.waitForFunction(() => !document.querySelector("[data-leave]").hidden);
    assert.match(await page.locator("[data-status]").textContent(), /30s/);
    assert.equal(await page.locator("[data-host]").isHidden(), true);
    await page.locator("[data-leave]").click();
    await page.waitForFunction(() => document.querySelector("[data-leave]").hidden);
    assert.equal(requests.filter(r => r.path === "/queue").length, 1);
    assert.equal(requests.filter(r => r.path === "/leave").length, 1);
  } finally { await page.close(); }
});


test("completed match polling does not override the user's newly selected mode", async () => {
  const { page, setState } = await fixture("play");
  try {
    setState({ phase: "finished", mode: "play", result: { first: 2, last: 2, amount: 18_000_000, settlement: "confirmed" } });
    await page.evaluate(() => window.lobby.open("friends"));
    await page.waitForTimeout(400);
    assert.equal(await page.locator("[data-create]").isVisible(), true);
    assert.equal(await page.locator("[data-play]").isHidden(), true);
    setState({ phase: "recovery", mode: "friends", error: "Expired room" });
    await page.evaluate(() => window.lobby.open("play"));
    await page.waitForTimeout(400);
    assert.equal(await page.locator("[data-play]").isVisible(), true);
  } finally { await page.close(); }
});

test("reconnecting after a failed funding proof offers an immediate refund", async () => {
  const { page } = await fixture("play", true);
  try {
    assert.equal(await page.locator("[data-refund]").isVisible(), true);
    assert.equal(await page.locator("[data-refund]").textContent(), "Refund failed entry");
    assert.match(await page.locator("[data-status]").textContent(), /not funded/);
    await page.locator("[data-refund]").click();
    await page.waitForFunction(() => window.refunds === 1);
    assert.equal(await page.evaluate(() => window.entries ?? 0), 0);
  } finally { await page.close(); }
});


test("a server restart or expired session surfaces wallet reconnection instead of a frozen match", async () => {
  const { page, expireSession } = await fixture("play");
  try {
    expireSession();
    await page.waitForFunction(() => !document.querySelector("[data-connect]").hidden);
    assert.equal(await page.locator("[data-connect]").isEnabled(), true);
    assert.match(await page.locator("[data-wallet]").textContent(), /Reconnect/);
    assert.equal(await page.evaluate(() => window.identityCleared), true);
  } finally { await page.close(); }
});
