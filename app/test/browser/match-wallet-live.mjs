// Opt-in live smoke: ephemeral unfunded wallet, real Sepolia reads and API auth; no transactions.
// Run: EPHIRUM_WALLET_TEST_URL=https://ephirum.vercel.app node --test test/browser/match-wallet-live.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Wallet, JsonRpcProvider, getBytes } from "ethers";
import { chromium } from "playwright";

test("live wallet: switch to Sepolia, cancel/retry sign-in, connect, invalidate account", {
  skip: !process.env.EPHIRUM_WALLET_TEST_URL, timeout: 120_000,
}, async () => {
  const wallet = Wallet.createRandom();
  const rpc = new JsonRpcProvider("https://ethereum-sepolia-rpc.publicnode.com", 11155111, { staticNetwork: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const calls = [];
  let chain = "0x1";
  try {
    await page.exposeFunction("walletRequest", async ({ method, params = [] }) => {
      calls.push(method);
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [wallet.address];
      if (method === "eth_chainId") return chain;
      if (method === "wallet_switchEthereumChain") { chain = params[0].chainId; return null; }
      if (method === "personal_sign") return wallet.signMessage(getBytes(params[0]));
      assert.ok(["eth_getCode", "eth_call", "eth_blockNumber"].includes(method), `Unexpected wallet request: ${method}`);
      return rpc.send(method, params);
    });
    await page.addInitScript(() => {
      const listeners = new Map();
      window.rejectLogin = true;
      window.emitWalletEvent = event => listeners.get(event)?.forEach(fn => fn([]));
      window.ethereum = {
        async request(request) {
          if (request.method === "personal_sign" && window.rejectLogin) throw Object.assign(new Error("User rejected"), { code: 4001 });
          const result = await window.walletRequest(request);
          if (request.method === "eth_requestAccounts") listeners.get("accountsChanged")?.forEach(fn => fn(result));
          if (request.method === "wallet_switchEthereumChain") listeners.get("chainChanged")?.forEach(fn => fn(request.params[0].chainId));
          return result;
        },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); },
        removeListener(event, fn) { listeners.get(event)?.delete(fn); },
      };
    });
    await page.goto(process.env.EPHIRUM_WALLET_TEST_URL, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Play with Friends", exact: true }).click();
    await page.locator("[data-connect]").click();
    await page.waitForFunction(() => document.querySelector("[data-connect]").textContent === "Finish wallet sign-in", null, { timeout: 60_000 });
    assert.match(await page.locator("[data-wallet]").innerText(), /Wallet connected:.*Sepolia/);
    assert.match(await page.locator("[data-status]").innerText(), /cancelled/);
    assert.equal(await page.locator("[data-create]").isVisible(), false);
    await page.evaluate(() => { window.rejectLogin = false; });
    await page.locator("[data-connect]").click();
    await page.waitForFunction(() => document.querySelector("[data-connect]").hidden, null, { timeout: 60_000 });
    assert.equal(await page.locator("[data-connect]").isVisible(), false);
    assert.equal(await page.locator("[data-create]").isVisible(), true);
    assert.match(await page.locator("[data-wallet]").innerText(), /Connected:.*Sepolia/);
    assert.ok(calls.includes("wallet_switchEthereumChain"));
    assert.ok(calls.includes("personal_sign"));
    assert.equal(calls.some(method => /sendTransaction|signTransaction|signTypedData/.test(method)), false);
    await page.evaluate(() => window.emitWalletEvent("accountsChanged"));
    assert.equal(await page.locator("[data-connect]").isVisible(), true);
    assert.equal(await page.locator("[data-create]").isVisible(), false);
  } finally {
    await browser.close();
    rpc.destroy();
  }
});
