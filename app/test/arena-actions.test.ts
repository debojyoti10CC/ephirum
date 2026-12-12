import { test } from "node:test";
import assert from "node:assert/strict";
import type { BaseContract } from "ethers";
import { createArenaActions } from "../src/lib/zama/arena-actions.ts";
import { WalletSession } from "../src/lib/zama/wallet-session.ts";
import { TransactionTracker } from "../src/lib/zama/transactions.ts";
async function fixture() {
  const account=`0x${"1".repeat(40)}`, arenaAddress=`0x${"2".repeat(40)}`, tokenAddress=`0x${"3".repeat(40)}`;
  const handle=`0x${"4".repeat(64)}` as const;
  const session=new WalletSession({request:async({method})=>method==="eth_chainId"?"0xaa36a7":[account],on(){},removeListener(){}},()=>{});
  await session.connect();
  let bound=tokenAddress,chainId=11155111n,signerAddress=account,success:unknown=true;
  const calls:{method:string;args:unknown[]}[]=[];
  const runner={getAddress:async()=>signerAddress,provider:{getNetwork:async()=>({chainId}),getBlock:async()=>({timestamp:1000})}};
  const contract=(address:string)=>({runner,getAddress:async()=>address,getFunction:(method:string)=>Object.assign(async(...args:unknown[])=>{
    calls.push({method,args});return {hash:`0x${"5".repeat(64)}`,wait:async()=>({status:1})};
  },{staticCall:async()=>method==="token"?bound:handle})}) as unknown as BaseContract;
  const tracker=new TransactionTracker();
  const actions=createArenaActions(contract(arenaAddress),contract(tokenAddress),session,tracker,async handles=>{
    assert.deepEqual(handles,[handle]);return {clearValues:{[handle]:success},decryptionProof:"0x1234"};
  });
  return {actions,calls,arenaAddress,tracker,setBound:(value:string)=>{bound=value;},setChain:(value:bigint)=>{chainId=value;},
    setSigner:(value:string)=>{signerAddress=value;},setSuccess:(value:unknown)=>{success=value;}};
}
test("mint, time-limited ERC7984 operator grant, create/join/start and claims map to exact methods",async()=>{
  const f=await fixture();await f.actions.mint();await f.actions.authorizeEntry();await f.actions.create();await f.actions.join(1n);
  await f.actions.start(1n);await f.actions.claimPrize(1n);await f.actions.claimRefund(1n);
  assert.deepEqual(f.calls.map(call=>call.method),["faucet","setOperator","createArena","requestJoin","startArena","claimPrize","claimRefund"]);
  assert.deepEqual(f.calls[1].args,[f.arenaAddress,4600]);
});
test("funding confirmation uses exact stored handle and boolean proof; false is not invented success",async()=>{
  const f=await fixture();await f.actions.confirmFunding(1n,2);
  assert.deepEqual(f.calls[0],{method:"confirmJoin",args:[1n,2,true,"0x1234"]});
  f.setSuccess(false);await f.actions.confirmFunding(1n,2);assert.equal(f.calls[1].args[2],false);
  f.setSuccess(1n);await assert.rejects(f.actions.confirmFunding(1n,2),/plaintext/);
});
test("binding, signer and chain mismatch prevent wallet submission",async()=>{
  for(const kind of ["binding","signer","chain"]) {
    const f=await fixture();
    if(kind==="binding")f.setBound(`0x${"9".repeat(40)}`);
    if(kind==="signer")f.setSigner(`0x${"9".repeat(40)}`);
    if(kind==="chain")f.setChain(1n);
    await assert.rejects(f.actions.join(1n),/mismatch/);assert.equal(f.calls.length,0);assert.equal(f.tracker.snapshot(),null);
  }
});
test("invalid arena IDs and seats fail before submission",async()=>{
  const f=await fixture();assert.throws(()=>f.actions.join(0n),/Invalid arena/);
  assert.throws(()=>f.actions.join(1n<<256n),/Invalid arena/);
  await assert.rejects(f.actions.confirmFunding(1n,6),/Invalid seat/);assert.equal(f.calls.length,0);
});
