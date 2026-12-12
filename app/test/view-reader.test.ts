import { test } from "node:test";
import assert from "node:assert/strict";
import type { BaseContract } from "ethers";
import { readAuthorizedView } from "../src/lib/zama/view-reader.ts";
import { WalletSession } from "../src/lib/zama/wallet-session.ts";

async function fixture() {
  const account = `0x${"1".repeat(40)}`;
  const listeners = new Map<string, () => void>();
  const session = new WalletSession({ request: async ({method}) => method === "eth_chainId" ? "0xaa36a7" : [account],
    on: (event, listener) => { listeners.set(event,listener); }, removeListener() {} }, () => {});
  await session.connect();
  const handle = (n: number) => `0x${n.toString(16).padStart(64,"0")}`;
  const snapshot = { ownX:handle(1), ownY:handle(2), ownHP:handle(3), enemyVisible:[4,5,6,7,8].map(handle),
    enemyXOr255:[9,10,11,12,13].map(handle), enemyYOr255:[14,15,16,17,18].map(handle) };
  const state = { phase:2n,seats:6n, players:[account,...Array(5).fill(`0x${"2".repeat(40)}`)], confirmed:Array(6).fill(true) };
  const planning = {round:1n};
  const calls: {name:string; overrides?: {blockTag?:number;from?:string}}[] = [];
  const arena = {runner:{provider:{getBlockNumber: async()=>123}}, getFunction:(name:string)=>({staticCall:async(_id:bigint,overrides?:{blockTag?:number;from?:string})=>{
    calls.push({name,overrides}); return name === "getArena" ? state : name === "getView" ? [snapshot,1n] : planning;
  }})} as unknown as BaseContract;
  const values = [3,3,3,...Array(5).fill([0,255,255]).flat()];
  return {arena,session,listeners,state,planning,calls,snapshot,values};
}

test("pins snapshot reads, uses viewer from, flattens handles and omits hidden coordinates", async()=>{
  const f=await fixture(); let seen:readonly string[]=[];
  const view=await readAuthorizedView(f.arena,f.session,1n,async handles=>{seen=handles;return f.values;});
  assert.equal(view.opponents.length,5);
  assert.deepEqual(seen.slice(3,6),[f.snapshot.enemyVisible[0],f.snapshot.enemyXOr255[0],f.snapshot.enemyYOr255[0]]);
  assert.ok(f.calls.slice(0,3).every(call=>call.overrides?.blockTag===123 && call.overrides.from===f.state.players[0]));
  assert.ok(view.opponents.every(enemy=>!("x" in enemy)));
});
test("rejects phase/round drift after decryption and account changes", async()=>{
  for(const change of ["phase","round","account"]) {
    const f=await fixture();
    await assert.rejects(readAuthorizedView(f.arena,f.session,1n,async()=>{
      if(change==="phase")f.state.phase=3n;
      if(change==="round")f.planning.round=2n;
      if(change==="account")f.listeners.get("accountsChanged")!();
      return f.values;
    }), /stale|identity changed/);
  }
});
test("rejects nonmembers, wrong phase, missing provider and relayer failure",async()=>{
  const f=await fixture(); f.state.phase=3n;
  await assert.rejects(readAuthorizedView(f.arena,f.session,1n,async()=>f.values),/planning/);
  f.state.phase=2n;f.state.confirmed[0]=false;
  await assert.rejects(readAuthorizedView(f.arena,f.session,1n,async()=>f.values),/confirmed/);
  f.state.confirmed[0]=true;
  await assert.rejects(readAuthorizedView(f.arena,f.session,1n,async()=>{throw Error("Relayer failure");}),/Relayer/);
  await assert.rejects(readAuthorizedView({} as BaseContract,f.session,1n,async()=>f.values),/provider/);
});
