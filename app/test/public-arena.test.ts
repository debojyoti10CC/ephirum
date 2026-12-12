import { test } from "node:test";
import assert from "node:assert/strict";
import type { BaseContract } from "ethers";
import { readPublicArena } from "../src/lib/zama/public-arena.ts";
function fixture() {
  const state={phase:0n,seats:2n,deadline:1000n,players:[`0x${"1".repeat(40)}`,`0x${"2".repeat(40)}`,...Array(4).fill(`0x${"0".repeat(40)}`)],
    funded:[true,false,false,false,false,false],confirmed:[true,false,false,false,false,false],refunded:Array(6).fill(false)};
  const planning={round:0n,deadline:0n,submitted:Array(6).fill(false)};
  const result={outcome:0n,prizeClaimed:false};const calls:{name:string;tag:unknown}[]=[];
  const arena={runner:{provider:{getBlockNumber:async()=>123}},getFunction:(name:string)=>({staticCall:async(_id:bigint,options:{blockTag:number})=>{
    calls.push({name,tag:options.blockTag});return name==="getArena"?state:name==="getPlanningState"?planning:result;
  }})} as unknown as BaseContract;
  return {state,planning,result,calls,arena};
}
test("public lobby metadata is block-pinned and contains no encrypted handles or private state",async()=>{
  const f=fixture();const result=await readPublicArena(f.arena,1n);
  assert.deepEqual(f.calls.map(call=>call.tag),[123,123,123]);assert.equal(result.players.length,2);
  assert.equal(result.players[1].confirmed,false);assert.equal(result.round,0n);
  assert.ok(Object.isFrozen(result.players));
  assert.deepEqual(Object.keys(result.players[0]).sort(),["address","confirmed","funded","refunded","seat","submitted"]);
  assert.deepEqual(Object.keys(result).sort(),["block","lobbyDeadline","phase","planningDeadline","players","prizeClaimed","result","round"]);
});
test("public phase and result bounds reject malformed/duplicate metadata",async()=>{
  for(const kind of ["phase","result","duplicate","flag","shape"]) {
    const f=fixture();
    if(kind==="phase")f.state.phase=9n;
    if(kind==="result")f.result.outcome=8n;
    if(kind==="duplicate")f.state.players[1]=f.state.players[0];
    if(kind==="flag")f.state.funded[0]=1 as unknown as boolean;
    if(kind==="shape")f.planning.submitted=[];
    await assert.rejects(readPublicArena(f.arena,1n));
  }
});
test("invalid arena IDs and missing provider fail before RPC",async()=>{
  const f=fixture();await assert.rejects(readPublicArena(f.arena,0n),/ID/);
  await assert.rejects(readPublicArena({} as BaseContract,1n),/provider/);assert.equal(f.calls.length,0);
});
