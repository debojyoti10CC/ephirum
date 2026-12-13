import { test } from "node:test";
import assert from "node:assert/strict";
import { TransactionTracker } from "../src/lib/zama/transactions.ts";
const hash = `0x${"a".repeat(64)}`;
const scope = {chainId:11155111n,account:`0x${"1".repeat(40)}`,arena:`0x${"2".repeat(40)}`};
function memoryStorage() {
  const data=new Map<string,string>();
  return {data,getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);},removeItem:(key:string)=>{data.delete(key);}};
}

test("refresh restores pending metadata scoped by chain, wallet and arena",async()=>{
  const storage=memoryStorage();const tracker=new TransactionTracker({storage,scope});
  await assert.rejects(tracker.send("join",async()=>({hash,wait:async()=>{throw Error("RPC failed");}})));
  const restored=new TransactionTracker({storage,scope});
  assert.deepEqual(restored.snapshot(),{hash,label:"join"});
  await assert.rejects(restored.send("join",async()=>{throw Error("must not submit");}),/pending/);
  const another=new TransactionTracker({storage,scope:{...scope,account:`0x${"3".repeat(40)}`}});
  assert.equal(another.snapshot(),null);
  await restored.reconcile(async()=>({status:1}));
  assert.equal(new TransactionTracker({storage,scope}).snapshot(),null);
});
test("unknown pre-hash submission survives refresh; corrupt storage fails closed",async()=>{
  const storage=memoryStorage();const tracker=new TransactionTracker({storage,scope});
  await assert.rejects(tracker.send("join",async()=>{throw Error("transport lost");}));
  assert.deepEqual(new TransactionTracker({storage,scope}).snapshot(),{hash:null,label:"join"});
  const key=[...storage.data.keys()][0];
  for(const value of ["broken", "null", '{"hash":"0x00","label":"join"}']) {
    storage.data.set(key,value);assert.throws(()=>new TransactionTracker({storage,scope}),/Corrupt/);
  }
});
test("storage failure cannot submit or release an unresolved transaction",async()=>{
  const storage=memoryStorage();let fail=false;const originalSet=storage.setItem;
  storage.setItem=(key,value)=>{if(fail)throw Error("Storage unavailable");originalSet(key,value);};
  const tracker=new TransactionTracker({storage,scope});fail=true;let sends=0;
  await assert.rejects(tracker.send("join",async()=>{sends++;throw Error("must not submit");}),/Storage/);
  assert.equal(sends,0);fail=false;
  await assert.rejects(tracker.send("join",async()=>({hash,wait:async()=>{throw Error("RPC");}})));
  storage.removeItem=()=>{throw Error("Storage unavailable");};
  await assert.rejects(tracker.reconcile(async()=>({status:1})),/Storage/);
  assert.deepEqual(tracker.snapshot(),{hash,label:"join"});
});

test("serializes wallet prompts and tracks success without retries", async () => {
  const tracker=new TransactionTracker(); let finish!: (value: {status:number})=>void;let prompts=0;
  const pending=tracker.send("join",async()=>{prompts++;return {hash, wait:()=>new Promise(done=>{finish=done;})};});
  await Promise.resolve();
  await assert.rejects(tracker.send("join",async()=>{throw Error("must not prompt");}),/pending/);
  assert.deepEqual(tracker.snapshot(),{hash,label:"join"});
  finish({status:1});await pending;
  assert.equal(tracker.snapshot(),null);assert.equal(prompts,1);
});
test("retains hash after wait failure and blocks repeat writes until receipt reconciles",async()=>{
  const tracker=new TransactionTracker();
  await assert.rejects(tracker.send("claim",async()=>({hash,wait:async()=>{throw Error("RPC down");}})),/RPC/);
  await assert.rejects(tracker.send("claim",async()=>{throw Error("must not send");}),/pending/);
  await assert.rejects(tracker.reconcile(async seen=>{assert.equal(seen,hash);return null;}),/unknown/);
  assert.ok(tracker.snapshot());
  await tracker.reconcile(async()=>({status:1}));assert.equal(tracker.snapshot(),null);
});
test("ambiguous submission without hash blocks repeats until explicit reconciliation",async()=>{
  const tracker=new TransactionTracker();
  await assert.rejects(tracker.send("deposit",async()=>{throw Error("transport lost after broadcast");}),/transport/);
  assert.deepEqual(tracker.snapshot(),{hash:null,label:"deposit"});
  await assert.rejects(tracker.send("deposit",async()=>{throw Error("must not send");}),/pending/);
  await tracker.reconcile(async seen=>{assert.equal(seen,null);return {status:1};});
  assert.equal(tracker.snapshot(),null);
});
test("definite revert clears pending state, rejected prompt propagates",async()=>{
  const tracker=new TransactionTracker();
  await assert.rejects(tracker.send("join",async()=>({hash,wait:async()=>({status:0})})),/reverted/);
  assert.equal(tracker.snapshot(),null);
  for (const code of [4001, "ACTION_REJECTED"]) {
    await assert.rejects(tracker.send("join",async()=>{throw Object.assign(Error("User rejected"), {code});}),/rejected/);
    assert.equal(tracker.snapshot(),null);
  }
});
