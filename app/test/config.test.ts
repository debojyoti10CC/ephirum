import { test } from "node:test";
import assert from "node:assert/strict";
import { readPublicConfig, checkDeploymentPresence } from "../src/lib/zama/config.ts";
const env = { VITE_SEPOLIA_RPC_URL: "https://rpc.example.org", VITE_ARENA_ADDRESS: `0x${"1".repeat(40)}`, VITE_TOKEN_ADDRESS: `0x${"2".repeat(40)}` };

test("public configuration rejects missing, zero, malformed and identical addresses", () => {
  for (const value of [undefined, "", "0x1234", `0x${"0".repeat(40)}`]) {
    for (const key of ["VITE_ARENA_ADDRESS", "VITE_TOKEN_ADDRESS"]) assert.throws(() => readPublicConfig({ ...env, [key]: value }));
  }
  assert.throws(() => readPublicConfig({ ...env, VITE_TOKEN_ADDRESS: env.VITE_ARENA_ADDRESS }));
  assert.ok(Object.isFrozen(readPublicConfig(env)));
});
test("RPC URL cannot embed credentials or use insecure transport", () => {
  for (const value of ["", "garbage", "http://rpc.example.org", "https://user:secret@rpc.example.org", "https://rpc.example.org/#secret"]) {
    assert.throws(() => readPublicConfig({ ...env, VITE_SEPOLIA_RPC_URL: value }));
  }
});
test("presence check requires Sepolia and real hex bytecode at both addresses", async () => {
  const config = readPublicConfig(env);
  for (const chain of ["0x1", null, "invalid"]) await assert.rejects(checkDeploymentPresence(config, { request: async () => chain }), /Sepolia/);
  for (const code of ["0x", "0x00", "0x0000", "0xz1", "0x123", null]) {
    await assert.rejects(checkDeploymentPresence(config, { request: async ({ method }) => method === "eth_chainId" ? "0xaa36a7" : code }), /bytecode/);
  }
  const checked: unknown[] = [];
  await checkDeploymentPresence(config, { request: async ({ method, params }) => {
    if (method === "eth_chainId") return "0xaa36a7";
    checked.push(params?.[0]); return "0x6000";
  } });
  assert.deepEqual(checked, [config.arenaAddress, config.tokenAddress]);
  await assert.rejects(checkDeploymentPresence(config, { request: async () => { throw new Error("RPC unavailable"); } }), /unavailable/);
});
