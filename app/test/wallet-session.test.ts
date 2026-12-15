import { test } from "node:test";
import assert from "node:assert/strict";
import { WalletSession, SEPOLIA_CHAIN_ID } from "../src/lib/zama/wallet-session.ts";

function fixture() {
  const listeners = new Map<string, Set<() => void>>();
  const calls: string[] = [];
  let chain = SEPOLIA_CHAIN_ID;
  let reject = false;
  const provider = {
    async request({ method }: { method: string }) {
      calls.push(method);
      if (reject) throw new Error("User rejected");
      return method === "eth_requestAccounts" || method === "eth_accounts" ? ["0x1111111111111111111111111111111111111111"] : chain;
    },
    on(event: string, listener: () => void) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event)!.add(listener); },
    removeListener(event: string, listener: () => void) { listeners.get(event)?.delete(listener); },
  };
  let clears = 0;
  const session = new WalletSession(provider, () => clears++);
  return { session, calls, listeners, clears: () => clears, emit: (event: string) => listeners.get(event)?.forEach(fn => fn()),
    setChain: (value: string) => { chain = value; }, reject: () => { reject = true; } };
}

test("connects without persisting keys, guards wrong-chain work and propagates rejection", async () => {
  const f = fixture();
  await assert.rejects(f.session.runPrivate(async () => 1), /Connect/);
  f.setChain("0x1");
  await f.session.connect();
  await assert.rejects(f.session.runPrivate(async () => 1), /Connect/);
  await f.session.switchToSepolia();
  assert.equal(f.session.snapshot().account, null);
  assert.ok(f.calls.includes("wallet_switchEthereumChain"));
  f.reject();
  await assert.rejects(f.session.connect(), /User rejected/);
  assert.equal(f.session.snapshot().account, null);
});

for (const event of ["accountsChanged", "chainChanged", "disconnect"]) {
  test(`${event} clears identity and prevents late plaintext publication`, async () => {
    const f = fixture();
    await f.session.connect();
    let resolve!: (value: string) => void;
    const pending = f.session.runPrivate(() => new Promise<string>(done => { resolve = done; }));
    const before = f.clears();
    f.emit(event);
    assert.equal(f.clears(), before + 1);
    assert.equal(f.session.snapshot().account, null);
    resolve("private view");
    await assert.rejects(pending, /discard stale/);
  });
}

test("initial approval events are accepted only when the active account still matches", async () => {
  const listeners = new Map<string, () => void>();
  const account = "0x1111111111111111111111111111111111111111";
  let changed = false;
  const provider = {
    async request({ method }: { method: string }) {
      if (method === "eth_requestAccounts") { listeners.get("accountsChanged")?.(); return [account]; }
      if (method === "eth_accounts") return [changed ? "0x2222222222222222222222222222222222222222" : account];
      return SEPOLIA_CHAIN_ID;
    },
    on(event: string, listener: () => void) { listeners.set(event, listener); },
    removeListener(event: string) { listeners.delete(event); },
  };
  const session = new WalletSession(provider, () => {});
  assert.equal((await session.connect()).account, account);
  changed = true;
  await assert.rejects(session.connect(), /account changed during connection/);
  assert.equal(session.snapshot().account, null);
  session.dispose();
});

test("adds an unknown Sepolia network, then switches; never bypasses rejection", async () => {
  const calls: Array<{ method: string; params?: unknown[] }> = [];
  let known = false;
  const provider = {
    async request(request: { method: string; params?: unknown[] }) {
      calls.push(request);
      if (request.method === "wallet_switchEthereumChain" && !known) throw Object.assign(new Error("Unknown chain"), { code: 4902 });
      if (request.method === "wallet_addEthereumChain") known = true;
    },
    on() {}, removeListener() {},
  };
  const session = new WalletSession(provider, () => {});
  await session.switchToSepolia();
  assert.deepEqual(calls.map(c => c.method), ["wallet_switchEthereumChain", "wallet_addEthereumChain", "wallet_switchEthereumChain"]);
  assert.equal((calls[1].params?.[0] as { chainId: string }).chainId, SEPOLIA_CHAIN_ID);
  session.dispose();
  const rejected = new WalletSession({ ...provider, async request() { throw Object.assign(new Error("Cancelled"), { code: 4001 }); } }, () => {});
  await assert.rejects(rejected.switchToSepolia(), /Cancelled/);
  rejected.dispose();
});

test("dispose detaches listeners and invalidates pending work", async () => {
  const f = fixture();
  await f.session.connect();
  const result = f.session.runPrivate(async () => "private");
  f.session.dispose();
  await assert.rejects(result, /disposed/);
  assert.ok([...f.listeners.values()].every(set => set.size === 0));
  await assert.rejects(f.session.connect(), /disposed/);
});
