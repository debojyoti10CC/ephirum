import {before,after,test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {build,preview} from "vite";
import {chromium} from "playwright";
import {keccak256} from "ethers";
let directory,server,browser,base;
const arena=`0x${"2".repeat(40)}`,token=`0x${"3".repeat(40)}`;
const reviewed={chainId:11155111,arenaAddress:arena,tokenAddress:token,arenaRuntimeCodeHash:keccak256("0x6000"),tokenRuntimeCodeHash:keccak256("0x6000"),
  arenaSourceUrl:`https://sepolia.etherscan.io/address/${arena}#code`,tokenSourceUrl:`https://sepolia.etherscan.io/address/${token}#code`};
before(async()=>{
  directory=await mkdtemp(join(tmpdir(),"ephirum-lifecycle-"));
  await build({configFile:false,logLevel:"error",plugins:[{
    name:"test-only-reviewed-fixture",
    transform(code,id){
      if(id.endsWith("/trusted-deployment.ts"))return code.replace(/export const reviewedDeployment[^;]*= null;/,`export const reviewedDeployment = ${JSON.stringify(reviewed)};`);
      if(id.endsWith("/escrow-panel.ts"))return code.replace('import("../lib/zama/game-client")','import("virtual:test-game-client")');
    },
    resolveId(id){if(id==="virtual:test-game-client")return "\0test-game-client";},
    load(id){if(id==="\0test-game-client")return "export async function openGameClient(){ return globalThis.mockGameClient; }";},
  }],build:{outDir:directory,emptyOutDir:true,lib:{entry:{"game-client":resolve("src/lib/zama/game-client.ts"),"escrow-panel":resolve("src/ui/escrow-panel.ts")},formats:["es"],fileName:(_format,name)=>`${name}.js`}}});
  server=await preview({configFile:false,build:{outDir:directory},preview:{host:"127.0.0.1",port:0,strictPort:true}});
  base=`http://127.0.0.1:${server.httpServer.address().port}`;browser=await chromium.launch({headless:true});
});
after(async()=>{await browser?.close();await new Promise(done=>server?server.httpServer.close(done):done());if(directory)await rm(directory,{recursive:true,force:true});});

for(const event of ["accountsChanged","chainChanged","disconnect"]){
  test(`initialization rejects ${event} during deployment preflight before signer lookup`,async()=>{
    const page=await browser.newPage();try{
      await page.goto(`${base}/game-client.js`);
      const result=await page.evaluate(async({event,arena,token})=>{
        const {openGameClient}=await import("/game-client.js");const listeners=new Map();let release,started,signerCalls=0;
        const ready=new Promise(done=>started=done);
        const ethereum={on:(event,fn)=>{if(!listeners.has(event))listeners.set(event,new Set());listeners.get(event).add(fn);},removeListener:(event,fn)=>listeners.get(event)?.delete(fn),
          request:async({method})=>{if(method==="eth_chainId")return "0xaa36a7";if(method==="eth_getCode"){if(!release){started();return new Promise(done=>release=done);}return "0x6000";}signerCalls++;return [`0x${"1".repeat(40)}`];}};
        const session={runPrivate:operation=>operation({account:`0x${"1".repeat(40)}`,chainId:"0xaa36a7"})};
        const pending=openGameClient({rpcUrl:"https://unused.invalid",arenaAddress:arena,tokenAddress:token},ethereum,session).then(()=>"unexpected success",error=>error.message);
        await ready;listeners.get(event).forEach(fn=>fn());release("0x6000");
        return {message:await pending,signerCalls,listeners:[...listeners.values()].reduce((n,set)=>n+set.size,0)};
      },{event,arena,token});
      assert.match(result.message,/Wallet changed/);assert.equal(result.signerCalls,0);assert.equal(result.listeners,0);
    }finally{await page.close();}
  });
}
test("disposed client refuses reconciliation before receipt RPC",async()=>{
  const page=await browser.newPage();try{
    await page.goto(`${base}/game-client.js`);
    const result=await page.evaluate(async({arena,token})=>{
      const {openGameClient}=await import("/game-client.js");const listeners=new Map();let receipts=0;
      const ethereum={on:(event,fn)=>{if(!listeners.has(event))listeners.set(event,new Set());listeners.get(event).add(fn);},removeListener:(event,fn)=>listeners.get(event)?.delete(fn),
        request:async({method})=>{if(method==="eth_chainId")return "0xaa36a7";if(method==="eth_getCode")return "0x6000";if(method==="eth_getTransactionReceipt")receipts++;return [`0x${"1".repeat(40)}`];}};
      const session={runPrivate:operation=>operation({account:`0x${"1".repeat(40)}`,chainId:"0xaa36a7"})};
      const client=await openGameClient({rpcUrl:"https://unused.invalid",arenaAddress:arena,tokenAddress:token},ethereum,session);client.dispose();
      let message="";try{await client.reconcile();}catch(error){message=error.message;}return {message,receipts};
    },{arena,token});
    assert.match(result.message,/disposed/);assert.equal(result.receipts,0);
  }finally{await page.close();}
});
test("wallet change during pending join retains unresolved-hash warning",async()=>{
  const page=await browser.newPage();try{
    await page.goto(`${base}/escrow-panel.js`);
    const result=await page.evaluate(async({arena,token})=>{
      const {mountEscrowPanel}=await import("/escrow-panel.js");const listeners=new Map();let rejectJoin,started;
      const ready=new Promise(done=>started=done);const hash=`0x${"4".repeat(64)}`;
      globalThis.mockGameClient={actions:{join:()=>{started();return new Promise((_done,reject)=>rejectJoin=reject);}},tracker:{snapshot:()=>({hash,label:"join"})},dispose:()=>rejectJoin?.(Error("provider destroyed")),reconcile:async()=>{}};
      const ethereum={on:(event,fn)=>{if(!listeners.has(event))listeners.set(event,new Set());listeners.get(event).add(fn);},removeListener:(event,fn)=>listeners.get(event)?.delete(fn)};
      const session={snapshot:()=>({account:`0x${"1".repeat(40)}`,chainId:"0xaa36a7"})};
      document.body.innerHTML="<div id='panel'></div>";
      const panel=mountEscrowPanel(document.querySelector("#panel"),{rpcUrl:"https://unused.invalid",arenaAddress:arena,tokenAddress:token},ethereum,session,()=>1n);
      document.querySelector("#entry-consent").checked=true;document.querySelector('[data-action="join"]').click();
      await ready;listeners.get("accountsChanged").forEach(fn=>fn());await new Promise(done=>setTimeout(done,0));
      const message=document.querySelector("#escrow-status").textContent;panel.dispose();return {message,hash};
    },{arena,token});
    assert.match(result.message,/Inclusion unresolved/);assert.ok(result.message.includes(result.hash));
  }finally{await page.close();}
});
