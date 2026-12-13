import { test } from "node:test";
import assert from "node:assert/strict";
import { keccak256 } from "ethers";
import { checkReviewedDeployment, reviewedDeployment } from "../src/lib/zama/trusted-deployment.ts";
import type { ReviewedDeployment } from "../src/lib/zama/trusted-deployment.ts";
const config={rpcUrl:"https://rpc.example.org/",arenaAddress:`0x${"1".repeat(40)}`,tokenAddress:`0x${"2".repeat(40)}`};
const reviewed:ReviewedDeployment={chainId:11155111,arenaAddress:config.arenaAddress,tokenAddress:config.tokenAddress,
  arenaRuntimeCodeHash:keccak256("0x6000"),tokenRuntimeCodeHash:keccak256("0x6001"),
  arenaSourceUrl:`https://sepolia.etherscan.io/address/${config.arenaAddress}#code`,tokenSourceUrl:`https://sepolia.etherscan.io/address/${config.tokenAddress}#code`};
const rpc={request:async({method,params}:{method:string;params?:unknown[]})=>method==="eth_chainId"?"0xaa36a7":params?.[0]===config.arenaAddress?"0x6000":"0x6001"};

test("unreviewed configuration cannot self-certify through RPC",async()=>{
  assert.ok(reviewedDeployment);
  await assert.rejects(checkReviewedDeployment(config,reviewedDeployment,{request:async()=>{throw Error("must not query");}}),/identity mismatch/);
  await assert.rejects(checkReviewedDeployment(config,null,{request:async()=>{throw Error("must not query");}}),/disabled/);
});
test("accepts exact reviewed identity/runtime pair but rejects changed code or chain",async()=>{
  await checkReviewedDeployment(config,reviewed,rpc);
  await assert.rejects(checkReviewedDeployment(config,reviewed,{request:async({method})=>method==="eth_chainId"?"0xaa36a7":"0x6002"}),/bytecode/);
  await assert.rejects(checkReviewedDeployment(config,reviewed,{request:async()=>"0x1"}),/Sepolia/);
});
test("Sourcify source references bind exact full-match chain and contract identity",async()=>{
  const source=`https://repo.sourcify.dev/contracts/full_match/11155111/${config.arenaAddress}/`;
  await checkReviewedDeployment(config,{...reviewed,arenaSourceUrl:source},rpc);
  for(const invalid of [source.replace("11155111","1"),source.replace("full_match","partial_match"),
    source.replace(config.arenaAddress,config.tokenAddress),source+"?redirect=1",source+"#code",
    source.replace("repo.sourcify.dev","repo.sourcify.dev.attacker.invalid")]) {
    await assert.rejects(checkReviewedDeployment(config,{...reviewed,arenaSourceUrl:invalid},rpc),/source/);
  }
});
test("configuration, source-reference and runtime-hash substitutions fail closed",async()=>{
  await assert.rejects(checkReviewedDeployment({...config,arenaAddress:config.tokenAddress},reviewed,rpc),/identity/);
  await assert.rejects(checkReviewedDeployment(config,{...reviewed,arenaSourceUrl:"https://attacker.invalid"},rpc),/source/);
  await assert.rejects(checkReviewedDeployment(config,{...reviewed,arenaRuntimeCodeHash:"0x00"},rpc),/hash/);
  await assert.rejects(checkReviewedDeployment(config,reviewed,{request:async()=>{throw Error("RPC unavailable");}}),/unavailable/);
});
