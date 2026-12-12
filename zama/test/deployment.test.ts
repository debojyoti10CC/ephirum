import { expect } from "chai";
import { artifacts, ethers } from "hardhat";
import { deployArenaPair, DeploymentRecord, readDeploymentEnvironment } from "../lib/deployment";

describe("Deployment tooling (local mocks, never Sepolia evidence)", function () {
  it("requires explicit confirmation, HTTPS RPC and dedicated key before networking", function () {
    expect(()=>readDeploymentEnvironment({})).to.throw("confirmation");
    expect(()=>readDeploymentEnvironment({EPHIRUM_DEPLOY_CONFIRM:"deploy-ephirum-sepolia",SEPOLIA_RPC_URL:"http://localhost"})).to.throw("HTTPS");
    expect(()=>readDeploymentEnvironment({EPHIRUM_DEPLOY_CONFIRM:"deploy-ephirum-sepolia",SEPOLIA_RPC_URL:"https://rpc.example.org"})).to.throw("key");
  });
  it("journals exact nonce/address/hash/runtime code and verifies immutable token binding", async function () {
    const [signer]=await ethers.getSigners();
    const records:{name:string;record:DeploymentRecord}[]=[];
    const pair=await deployArenaPair(signer,await artifacts.readArtifact("EphirumTestToken"),await artifacts.readArtifact("EphirumArena"),
      (name,record)=>records.push({name,record}));
    expect(records.map(item=>item.record.status)).to.deep.equal(["awaiting-broadcast","submitted","deployed","awaiting-broadcast","submitted","deployed"]);
    for(const record of records.filter(item=>item.record.status==="deployed")) {
      expect(record.record.runtimeCodeHash).to.equal(ethers.keccak256(await ethers.provider.getCode(record.record.address)));
      expect(record.record.transactionHash).to.match(/^0x[0-9a-f]{64}$/);
    }
    const arena=await ethers.getContractAt("EphirumArena",pair.arena);
    expect(await arena.token()).to.equal(pair.token);
  });
  it("cannot broadcast if the initial journal write fails", async function () {
    const [signer]=await ethers.getSigners();const before=await signer.getNonce();
    let failed=false;
    try {await deployArenaPair(signer,await artifacts.readArtifact("EphirumTestToken"),await artifacts.readArtifact("EphirumArena"),()=>{throw Error("disk unavailable");});}
    catch(error){failed=(error as Error).message==="disk unavailable";}
    expect(failed).to.equal(true);expect(await signer.getNonce()).to.equal(before);
  });
});
