import { ethers, fhevm, network } from "hardhat";
import { TransactionReceipt } from "ethers";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

interface Metrics {
  transactions: number;
  totalGas: string;
  maxGas: string;
  fheEvents: Record<string, number>;
  aclEvents: Record<string, number>;
}

async function main() {
  if (network.name !== "hardhat" || (await ethers.provider.getNetwork()).chainId !== 31337n) {
    throw new Error("Benchmark is restricted to disposable Hardhat mocks, never a funded network");
  }
  const executor = new ethers.Interface(require("@fhevm/host-contracts/artifacts/contracts/FHEVMExecutor.sol/FHEVMExecutor.json").abi);
  const acl = new ethers.Interface(require("@fhevm/host-contracts/artifacts/contracts/ACL.sol/ACL.json").abi);
  const metrics: Record<string, Metrics> = {};
  function record(stage: string, receipt: TransactionReceipt | null) {
    if (!receipt) throw new Error("Missing benchmark receipt");
    const item = metrics[stage] ??= { transactions: 0, totalGas: "0", maxGas: "0", fheEvents: {}, aclEvents: {} };
    item.transactions++;
    item.totalGas = String(BigInt(item.totalGas) + receipt.gasUsed);
    item.maxGas = String(receipt.gasUsed > BigInt(item.maxGas) ? receipt.gasUsed : BigInt(item.maxGas));
    for (const log of receipt.logs) {
      for (const [decoder, counts] of [[executor, item.fheEvents], [acl, item.aclEvents]] as const) {
        try {
          const event = decoder.parseLog(log);
          if (event) counts[event.name] = (counts[event.name] ?? 0) + 1;
        } catch { /* Logs from other contracts are not FHE/ACL operations. */ }
      }
    }
  }
  const players = (await ethers.getSigners()).slice(0, 6);
  const token = await (await ethers.getContractFactory("EphirumTestToken")).deploy();
  const arena = await (await ethers.getContractFactory("EphirumArena")).deploy(await token.getAddress());
  const address = await arena.getAddress();
  await (await arena.createArena()).wait();
  for (let i = 0; i < 6; i++) {
    await (await token.connect(players[i]).getFunction("faucet")()).wait();
    const now = (await ethers.provider.getBlock("latest"))!.timestamp;
    await (await token.connect(players[i]).getFunction("setOperator")(address, now + 86400)).wait();
    await (await arena.connect(players[i]).getFunction("requestJoin")(1)).wait();
    const proof = await fhevm.publicDecrypt([await arena.getFundingHandle(1, i)]);
    await (await arena.confirmJoin(1, i, true, proof.decryptionProof)).wait();
  }
  record("spawn", await (await arena.startArena(1)).wait());
  for (let round = 1; round <= 8; round++) {
    for (let i = 0; i < 6; i++) record("prepareView", await (await arena.prepareView(1, i)).wait());
    const deadline = (await arena.getPlanningState(1)).deadline;
    await ethers.provider.send("evm_setNextBlockTimestamp", [Number(deadline)]);
    record("lockDeadlineWaits", await (await arena.resolveRound(1, round)).wait());
    for (let i = 0; i < 6; i++) record("resolveMove", await (await arena.resolveMove(1, round, i)).wait());
    for (let i = 0; i < 6; i++) record(round < 8 ? "resolveDamageBeforeSuddenDeath" : "resolveDamageSuddenDeath",
      await (await arena.resolveDamage(1, round, i)).wait());
    const handle = await arena.getOutcomeHandle(1);
    const proof = await fhevm.publicDecrypt([handle]);
    record("finalizeOngoing", await (await arena.finalizeRound(1, round, 0, proof.decryptionProof)).wait());
  }
  // Sample terminal reveal and proof checks without recording any plaintext or proof bytes.
  const recovery = (await arena.getMatchTiming(1)).recoveryDeadline;
  await ethers.provider.send("evm_setNextBlockTimestamp", [Number(recovery)]);
  record("cancelUnfinished", await (await arena.recoverInactiveArena(1)).wait());
  for (const round of [0, 8]) {
    const total = Number((await arena.getTranscriptInfo(1, round)).handleCount);
    for (let start = 0; start < total; start += 12) {
      const count = Math.min(12, total - start);
      record("requestReplayReveal", await (await arena.requestReplayReveal(1, round, start, count)).wait());
      const handles = Array.from(await arena.getReplayHandles(1, round, start, count)) as string[];
      const proof = await fhevm.publicDecrypt([...new Set(handles)]);
      record("verifyReplayBatch", await (await arena.verifyReplayBatch(1, round, start, count,
        proof.abiEncodedClearValues, proof.decryptionProof)).wait());
    }
  }
  const report = {
    evidence: "local FHEVM mocks only; no Sepolia resource or latency claim",
    scenario: "six players, eight deadline-wait rounds including sudden death; global recovery then sampled terminal reveal of initial spawns and round 8",
    chainId: 31337,
    recordedAt: new Date().toISOString(),
    toolchain: {
      node: process.version,
      hardhat: require("../package.json").devDependencies.hardhat,
      fhevmPlugin: require("../package.json").devDependencies["@fhevm/hardhat-plugin"],
      fhevmSolidity: require("../package.json").dependencies["@fhevm/solidity"],
      solidity: "0.8.28",
      evm: "cancun",
      optimizerRuns: 200,
    },
    deployedBytecodeBytes: ((await ethers.provider.getCode(address)).length - 2) / 2,
    note: "Receipt event counts, including trivial encryption, cast and verify operations. ACL Allowed events count persistent grants; transient grant calls are not represented by this event count. No views, signatures or secret state are recorded.",
    metrics,
  };
  writeFileSync(resolve(__dirname, "../../docs/mock-benchmark.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log("Wrote docs/mock-benchmark.json (local mocks only).");
}

// The FHEVM plugin initializes its disposable coprocessor through the Hardhat test task.
describe("Mock resource benchmark", function () {
  this.timeout(180_000);
  it("records eight bounded rounds without publishing secret values", main);
});
