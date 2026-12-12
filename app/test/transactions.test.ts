import { test } from "node:test";
import assert from "node:assert/strict";
import { TransactionTracker } from "../src/lib/zama/transactions.ts";
const hash = `0x${"a".repeat(64)}`;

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
  await assert.rejects(tracker.send("join",async()=>{throw Object.assign(Error("User rejected"), {code:4001});}),/rejected/);
  assert.equal(tracker.snapshot(),null);
});
