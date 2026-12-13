import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

let server, browser, base;
before(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0, strictPort: true } });
  const address = server.httpServer.address();
  base = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true });
});
after(async () => {
  await browser?.close();
  await new Promise(resolve => server ? server.httpServer.close(resolve) : resolve());
});

async function walletPage(chain = "0xaa36a7") {
  const page = await browser.newPage();
  await page.addInitScript(({chain}) => {
    const listeners = {};
    window.mockWalletListeners = listeners;
    window.mockWalletEmit = (event, value) => listeners[event]?.forEach(listener => listener(value));
    window.mockWalletReject = false;
    window.mockWalletRequests = [];
    window.mockWalletChain = chain;
    window.ethereum = {
      async request({method,params}) {
        window.mockWalletRequests.push(method);
        if (window.mockWalletReject) throw Error("sensitive provider payload");
        if (method === "eth_requestAccounts") return ["0x1111111111111111111111111111111111111111"];
        if (method === "wallet_switchEthereumChain") {
          window.mockWalletChain = params[0].chainId;
          window.mockWalletEmit("chainChanged", window.mockWalletChain);
          return null;
        }
        return window.mockWalletChain;
      },
      on(event,listener) { (listeners[event] ??= new Set()).add(listener); },
      removeListener(event,listener) { listeners[event]?.delete(listener); },
    };
  }, {chain});
  await page.goto(base);
  return page;
}

async function openMultiplayer(page) {
  await page.locator("#open-picker-btn").click();
  await page.locator("#enter-multiplayer-btn").click();
}

test("missing wallet is explained without enabling transactions", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(base);
    await openMultiplayer(page);
    assert.equal(await page.locator("#connect-wallet").isDisabled(), true);
    assert.match(await page.locator("#wallet-status").textContent(), /No compatible wallet/);
    assert.equal(await page.locator("#load-view").isDisabled(), true);
    assert.match(await page.locator("#view-status").textContent(), /No deployment configured/);
    await page.locator("#clear-view").click();
    assert.equal(await page.locator("#arena-view canvas").count(), 0);
  } finally { await page.close(); }
});
test("Sepolia connection clears on identity events and errors never render provider payloads", async () => {
  const page = await walletPage();
  try {
    await openMultiplayer(page);
    for (const event of ["accountsChanged", "chainChanged", "disconnect"]) {
      await page.locator("#connect-wallet").click();
      await page.waitForFunction(() => document.querySelector("#wallet-status").textContent.includes("Connected 0x"));
      await page.evaluate(event => window.mockWalletEmit(event, []), event);
      assert.match(await page.locator("#wallet-status").textContent(), /identity cleared/);
      assert.equal(await page.locator("#switch-chain").isHidden(), true);
    }
    await page.evaluate(() => { window.mockWalletReject = true; });
    await page.locator("#connect-wallet").click();
    await page.waitForFunction(() => document.querySelector("#wallet-status").textContent.includes("failed"));
    assert.ok(!(await page.locator("#wallet-status").textContent()).includes("sensitive provider"));
    assert.equal(await page.locator("#connect-wallet").isEnabled(), true);
  } finally { await page.close(); }
});
test("escrow controls remain fail-closed without public deployment configuration even after wallet connect", async () => {
  const page = await walletPage();
  try {
    await openMultiplayer(page);
    await page.locator("#connect-wallet").click();
    await page.waitForFunction(() => document.querySelector("#wallet-status").textContent.includes("Connected 0x"));
    assert.equal(await page.locator('[data-action="join"]').isDisabled(), true);
    assert.match(await page.locator("#escrow-status").textContent(), /public Sepolia configuration/);
    assert.match(await page.locator("#escrow-panel").textContent(), /permanent postgame gameplay reveal/);
    const calls = await page.evaluate(() => window.mockWalletRequests.length);
    await page.locator('[data-action="join"]').dispatchEvent("click");
    assert.equal(await page.evaluate(() => window.mockWalletRequests.length), calls);
  } finally { await page.close(); }
});

test("invite selects public arena only, strips query data and never connects wallet automatically", async () => {
  const page = await walletPage();
  try {
    await page.goto(`${base}/?rpc=private#arena=42`);
    assert.equal(await page.locator("#arena-id").inputValue(),"42");
    assert.equal(await page.evaluate(() => window.mockWalletRequests.length),0);
    await page.locator("#share-arena").click();
    assert.equal(await page.locator("#arena-invite").inputValue(),`${base}/#arena=42`);
    await page.evaluate(() => {location.hash="arena=42&contract=0x00";});
    await page.waitForFunction(() => document.querySelector("#invite-status").textContent.includes("Invalid invite"));
    assert.equal(await page.evaluate(() => window.mockWalletRequests.length),0);
  } finally { await page.close(); }
});

test("mobile document scrolls, tutorial opens, touch targets fit and disabled shortcuts cannot prompt", async () => {
  const page=await walletPage();
  try {
    await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:"reduce"});
    await openMultiplayer(page);
    const layout=await page.evaluate(()=>({overflow:getComputedStyle(document.body).overflowY,scrolls:document.documentElement.scrollHeight>innerHeight,
      fits:document.documentElement.scrollWidth<=innerWidth+1,buttonHeight:document.querySelector('[data-action="join"]').getBoundingClientRect().height}));
    assert.equal(layout.overflow,"auto");assert.equal(layout.scrolls,true);assert.equal(layout.fits,true);assert.ok(layout.buttonHeight>=44);
    await page.locator("#game-tutorial summary").click();assert.equal(await page.locator("#game-tutorial").getAttribute("open"),"");
    await page.locator("#keyboard-planning").check();
    await page.locator("#arena-id").focus();await page.keyboard.press("f");
    assert.equal(await page.evaluate(()=>window.mockWalletRequests.length),0);
    await page.evaluate(()=>window.mockWalletEmit("accountsChanged",[]));
    assert.equal(await page.locator("#keyboard-planning").isChecked(),false);
  } finally {await page.close();}
});

test("wrong network requires switch then explicit reconnect", async () => {
  const page = await walletPage("0x1");
  try {
    await openMultiplayer(page);
    await page.locator("#connect-wallet").click();
    await page.waitForFunction(() => document.querySelector("#wallet-status").textContent.includes("Wrong network"));
    await page.locator("#switch-chain").click();
    await page.waitForFunction(() => document.querySelector("#wallet-status").textContent.includes("Reconnect to verify"));
    await page.locator("#connect-wallet").click();
    await page.waitForFunction(() => document.querySelector("#wallet-status").textContent.includes("Connected 0x"));
  } finally { await page.close(); }
});
