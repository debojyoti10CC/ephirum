import { expect } from "chai";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { exportAbis } from "../scripts/export-abi";

const names = ["EphirumArena", "EphirumTestToken"];

describe("Client ABI export", function () {
  let directory: string;
  beforeEach(function () { directory = mkdtempSync(resolve(tmpdir(), "ephirum-abi-")); });
  afterEach(function () { rmSync(directory, { recursive: true, force: true }); });

  it("exports only game/token interfaces matching compiled artifacts, deterministically", function () {
    const artifacts = resolve(__dirname, "../artifacts/contracts");
    exportAbis(artifacts, directory);
    expect(readdirSync(directory).sort()).to.deep.equal(names.map((name) => `${name}.json`).sort());
    const first = names.map((name) => readFileSync(resolve(directory, `${name}.json`), "utf8"));
    for (const [index, name] of names.entries()) {
      const artifact = JSON.parse(readFileSync(resolve(artifacts, `${name}.sol`, `${name}.json`), "utf8"));
      expect(JSON.parse(first[index])).to.deep.equal(artifact.abi);
      expect(Array.isArray(JSON.parse(first[index]))).to.equal(true);
    }
    exportAbis(artifacts, directory);
    expect(names.map((name) => readFileSync(resolve(directory, `${name}.json`), "utf8"))).to.deep.equal(first);
  });

  it("rejects malformed or wrong-contract artifacts before touching any existing output", function () {
    const artifacts = resolve(directory, "artifacts");
    const output = resolve(directory, "output");
    mkdirSync(output);
    writeFileSync(resolve(output, "EphirumArena.json"), "previous-output");
    for (const name of names) {
      mkdirSync(resolve(artifacts, `${name}.sol`), { recursive: true });
      writeFileSync(resolve(artifacts, `${name}.sol`, `${name}.json`), JSON.stringify({ contractName: name, abi: [] }));
    }
    const tokenArtifact = resolve(artifacts, "EphirumTestToken.sol", "EphirumTestToken.json");
    for (const invalid of [{ contractName: "WrongContract", abi: [] }, { contractName: "EphirumTestToken", abi: {} }]) {
      writeFileSync(tokenArtifact, JSON.stringify(invalid));
      expect(() => exportAbis(artifacts, output)).to.throw("Invalid compiled ABI artifact");
      expect(readFileSync(resolve(output, "EphirumArena.json"), "utf8")).to.equal("previous-output");
      expect(readdirSync(output)).to.deep.equal(["EphirumArena.json"]);
    }
  });
});
