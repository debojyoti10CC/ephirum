import {test} from "node:test";
import assert from "node:assert/strict";
import {parseArenaId,arenaIdFromInvite,createArenaInvite} from "../src/lib/zama/invite.ts";

test("arena IDs are canonical positive uint256 values",()=>{
  assert.equal(parseArenaId("1"),1n);assert.equal(parseArenaId(((1n<<256n)-1n).toString()),(1n<<256n)-1n);
  for(const value of ["", "0", "01", "-1", "1.2", "1e3", " 1", (1n<<256n).toString(), "9".repeat(1000)])assert.throws(()=>parseArenaId(value));
});
test("invites cannot choose contracts, RPC, wallet identity or duplicate arena IDs",()=>{
  assert.equal(arenaIdFromInvite("#arena=12"),12n);assert.equal(arenaIdFromInvite(""),null);
  for(const hash of ["#arena=1&arena=2", "#arena=1&rpc=https://attacker.invalid", "#contract=0x00", "#arena=0", "#arena=1&wallet=secret", "#arena=1&signature=secret"])
    assert.throws(()=>arenaIdFromInvite(hash));
});
test("generated invite strips old query/hash data and shares public ID only",()=>{
  assert.equal(createArenaInvite("https://game.example.org/play?rpc=private#signature=secret","12"),"https://game.example.org/play#arena=12");
  assert.equal(createArenaInvite("http://localhost:5173/","2"),"http://localhost:5173/#arena=2");
  for(const url of ["javascript:alert(1)","https://user:secret@game.example.org/","http://game.example.org/"])
    assert.throws(()=>createArenaInvite(url,"1"));
});
