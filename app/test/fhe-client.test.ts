import { test } from "node:test";
import assert from "node:assert/strict";
import { createFheClient } from "../src/lib/zama/fhe-client.ts";
import { WalletSession } from "../src/lib/zama/wallet-session.ts";

test("experimental SDK adapter validates inputs and disposal without relayer requests", async () => {
  const provider = {
    request: async ({ method }: { method: string }) => method === "eth_chainId" ? "0xaa36a7" : [],
    on() {}, removeListener() {},
  };
  const session = new WalletSession(provider, () => {});
  // This mock implements only the requests used by constructor/disposal tests.
  const ethereum = provider as unknown as Parameters<typeof createFheClient>[0];
  assert.throws(() => createFheClient(ethereum, "0x00", session), /Invalid arena/);
  const client = createFheClient(ethereum, `0x${"1".repeat(40)}`, session);
  try {
    for (const action of [-1, 6, 1.5, NaN]) await assert.rejects(client.encryptAction(action), /Invalid action/);
    await assert.rejects(client.encryptAction(0), /Connect a Sepolia/);
    await assert.rejects(client.decryptView([]), /Invalid gameplay/);
    await assert.rejects(client.publicDecrypt(["0x00"]), /Invalid gameplay/);
  } finally { client.dispose(); session.dispose(); }
  await assert.rejects(client.encryptAction(0), /disposed/);
  await assert.rejects(client.decryptView([`0x${"1".repeat(64)}`]), /disposed/);
  await assert.rejects(client.publicDecrypt([`0x${"1".repeat(64)}`]), /disposed/);
});
