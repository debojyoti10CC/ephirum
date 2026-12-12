import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Coords = readonly [number, number];

interface VisibilityCase {
  label: string;
  own: Coords;
  enemy: Coords;
  expectedVisible: boolean;
}

const HIDDEN_SENTINEL = 255n;

describe("EncryptedVisibility helper (local mocks)", function () {
  async function deployHarness() {
    const [owner, unrelated, third] = await ethers.getSigners();
    const factory = await ethers.getContractFactory("VisibilityHarness");
    const harness = await factory.deploy();
    await harness.waitForDeployment();
    await fhevm.assertCoprocessorInitialized(harness, "VisibilityHarness");
    const address = await harness.getAddress();
    return { harness, address, owner, unrelated, third };
  }

  async function evaluateAndDecrypt(
    harness: Awaited<ReturnType<typeof deployHarness>>["harness"],
    address: string,
    signer: Awaited<ReturnType<typeof deployHarness>>["owner"],
    own: Coords,
    enemy: Coords,
  ) {
    const encrypted = await fhevm
      .createEncryptedInput(address, signer.address)
      .add8(own[0])
      .add8(own[1])
      .add8(enemy[0])
      .add8(enemy[1])
      .encrypt();

    await (
      await harness
        .connect(signer)
        .getFunction("evaluateSnapshot")(
          encrypted.handles[0],
          encrypted.handles[1],
          encrypted.handles[2],
          encrypted.handles[3],
          encrypted.inputProof,
        )
    ).wait();

    const [visibleHandle, xHandle, yHandle] = await harness.getSnapshot(signer.address);
    const visible = await fhevm.userDecryptEbool(visibleHandle, address, signer);
    const xOr255 = await fhevm.userDecryptEuint(FhevmType.euint8, xHandle, address, signer);
    const yOr255 = await fhevm.userDecryptEuint(FhevmType.euint8, yHandle, address, signer);

    return {
      encrypted,
      handles: { visible: visibleHandle, xOr255: xHandle, yOr255: yHandle },
      clear: { visible, xOr255, yOr255 },
    };
  }

  async function expectDecryptRejected(action: () => Promise<unknown>, reason: string) {
    let denied = false;
    try {
      await action();
    } catch {
      denied = true;
    }
    expect(denied, reason).to.equal(true);
  }

  it("evaluates distances 0, 1, 2, 3 and far corners with hidden sentinel 255", async function () {
    const { harness, address, owner } = await deployHarness();

    const cases: VisibilityCase[] = [
      // Distance 0
      { label: "distance 0 interior", own: [3, 4], enemy: [3, 4], expectedVisible: true },
      { label: "distance 0 origin", own: [0, 0], enemy: [0, 0], expectedVisible: true },
      { label: "distance 0 max corner", own: [7, 7], enemy: [7, 7], expectedVisible: true },

      // Distance 1
      { label: "distance 1 +x", own: [3, 4], enemy: [4, 4], expectedVisible: true },
      { label: "distance 1 -x", own: [3, 4], enemy: [2, 4], expectedVisible: true },
      { label: "distance 1 +y", own: [3, 4], enemy: [3, 5], expectedVisible: true },
      { label: "distance 1 -y", own: [3, 4], enemy: [3, 3], expectedVisible: true },

      // Distance 2 (axial and diagonal)
      { label: "distance 2 +x", own: [3, 4], enemy: [5, 4], expectedVisible: true },
      { label: "distance 2 -x", own: [3, 4], enemy: [1, 4], expectedVisible: true },
      { label: "distance 2 +y", own: [3, 4], enemy: [3, 6], expectedVisible: true },
      { label: "distance 2 -y", own: [3, 4], enemy: [3, 2], expectedVisible: true },
      { label: "distance 2 diagonal +x/+y", own: [3, 4], enemy: [4, 5], expectedVisible: true },
      { label: "distance 2 diagonal -x/-y", own: [3, 4], enemy: [2, 3], expectedVisible: true },
      { label: "distance 2 corner origin", own: [0, 0], enemy: [1, 1], expectedVisible: true },
      { label: "distance 2 corner max", own: [7, 7], enemy: [6, 6], expectedVisible: true },

      // Distance 3 (boundary outside visibility range)
      { label: "distance 3 +x", own: [3, 4], enemy: [6, 4], expectedVisible: false },
      { label: "distance 3 -x to zero", own: [3, 4], enemy: [0, 4], expectedVisible: false },
      { label: "distance 3 +y to max", own: [3, 4], enemy: [3, 7], expectedVisible: false },
      { label: "distance 3 -y", own: [3, 4], enemy: [3, 1], expectedVisible: false },
      { label: "distance 3 mixed +2/+1", own: [3, 4], enemy: [5, 5], expectedVisible: false },
      { label: "distance 3 mixed -2/-1", own: [3, 4], enemy: [1, 3], expectedVisible: false },
      { label: "distance 3 from origin", own: [0, 0], enemy: [1, 2], expectedVisible: false },
      { label: "distance 3 enemy at origin", own: [1, 2], enemy: [0, 0], expectedVisible: false },

      // Far corners (distance 7 and max distance 14)
      { label: "far corners (0,0) -> (7,7)", own: [0, 0], enemy: [7, 7], expectedVisible: false },
      { label: "far corners (7,7) -> (0,0)", own: [7, 7], enemy: [0, 0], expectedVisible: false },
      { label: "far corners (0,7) -> (7,0)", own: [0, 7], enemy: [7, 0], expectedVisible: false },
      { label: "far corners (7,0) -> (0,7)", own: [7, 0], enemy: [0, 7], expectedVisible: false },
      { label: "far edge (0,0) -> (0,7)", own: [0, 0], enemy: [0, 7], expectedVisible: false },
      { label: "far edge (7,0) -> (0,0)", own: [7, 0], enemy: [0, 0], expectedVisible: false },
    ];

    for (const testCase of cases) {
      const { clear } = await evaluateAndDecrypt(harness, address, owner, testCase.own, testCase.enemy);
      expect(clear.visible, `${testCase.label}: visible`).to.equal(testCase.expectedVisible);
      if (testCase.expectedVisible) {
        expect(clear.xOr255, `${testCase.label}: x`).to.equal(BigInt(testCase.enemy[0]));
        expect(clear.yOr255, `${testCase.label}: y`).to.equal(BigInt(testCase.enemy[1]));
      } else {
        expect(clear.xOr255, `${testCase.label}: hidden x sentinel`).to.equal(HIDDEN_SENTINEL);
        expect(clear.yOr255, `${testCase.label}: hidden y sentinel`).to.equal(HIDDEN_SENTINEL);
      }
    }
  });

  it("preserves symmetry across all x/y orderings and swapped endpoints without underflow", async function () {
    const { harness, address, owner } = await deployHarness();

    const orderedPairs: ReadonlyArray<{ a: Coords; b: Coords; expectedVisible: boolean }> = [
      // Distance 2 in all four relative quadrants around (4, 4)
      { a: [4, 4], b: [5, 5], expectedVisible: true }, // ownX < enemyX, ownY < enemyY
      { a: [4, 4], b: [3, 3], expectedVisible: true }, // ownX > enemyX, ownY > enemyY
      { a: [4, 4], b: [5, 3], expectedVisible: true }, // ownX < enemyX, ownY > enemyY
      { a: [4, 4], b: [3, 5], expectedVisible: true }, // ownX > enemyX, ownY < enemyY
      // Distance 3 in all four relative quadrants around (4, 4)
      { a: [4, 4], b: [6, 5], expectedVisible: false }, // ownX < enemyX, ownY < enemyY
      { a: [4, 4], b: [2, 3], expectedVisible: false }, // ownX > enemyX, ownY > enemyY
      { a: [4, 4], b: [6, 3], expectedVisible: false }, // ownX < enemyX, ownY > enemyY
      { a: [4, 4], b: [2, 5], expectedVisible: false }, // ownX > enemyX, ownY < enemyY
      // Asymmetric x/y magnitudes (dx=1, dy=2 vs dx=2, dy=1)
      { a: [1, 6], b: [2, 4], expectedVisible: false },
      { a: [2, 4], b: [1, 6], expectedVisible: false },
      { a: [1, 5], b: [2, 4], expectedVisible: true },
    ];

    for (const pair of orderedPairs) {
      const forward = await evaluateAndDecrypt(harness, address, owner, pair.a, pair.b);
      const reverse = await evaluateAndDecrypt(harness, address, owner, pair.b, pair.a);

      expect(forward.clear.visible).to.equal(pair.expectedVisible);
      expect(reverse.clear.visible).to.equal(forward.clear.visible);

      if (pair.expectedVisible) {
        expect(forward.clear.xOr255).to.equal(BigInt(pair.b[0]));
        expect(forward.clear.yOr255).to.equal(BigInt(pair.b[1]));
        expect(reverse.clear.xOr255).to.equal(BigInt(pair.a[0]));
        expect(reverse.clear.yOr255).to.equal(BigInt(pair.a[1]));
      } else {
        expect(forward.clear.xOr255).to.equal(HIDDEN_SENTINEL);
        expect(forward.clear.yOr255).to.equal(HIDDEN_SENTINEL);
        expect(reverse.clear.xOr255).to.equal(HIDDEN_SENTINEL);
        expect(reverse.clear.yOr255).to.equal(HIDDEN_SENTINEL);
      }
    }
  });

  it("allows owner snapshot decryption, rejects unrelated signers, and never grants ACL on raw enemy handles", async function () {
    const { harness, address, owner, unrelated, third } = await deployHarness();

    for (const scenario of [
      { label: "visible snapshot", own: [2, 2] as Coords, enemy: [3, 3] as Coords, expectedVisible: true },
      { label: "hidden snapshot", own: [0, 0] as Coords, enemy: [5, 5] as Coords, expectedVisible: false },
    ]) {
      const { encrypted, handles, clear } = await evaluateAndDecrypt(
        harness,
        address,
        owner,
        scenario.own,
        scenario.enemy,
      );

      expect(clear.visible).to.equal(scenario.expectedVisible);
      expect(clear.xOr255).to.equal(scenario.expectedVisible ? BigInt(scenario.enemy[0]) : HIDDEN_SENTINEL);
      expect(clear.yOr255).to.equal(scenario.expectedVisible ? BigInt(scenario.enemy[1]) : HIDDEN_SENTINEL);

      // Snapshot outputs must be distinct derived handles, never raw enemy input handles.
      const rawEnemyX = ethers.hexlify(encrypted.handles[2]);
      const rawEnemyY = ethers.hexlify(encrypted.handles[3]);
      expect(handles.xOr255).to.not.equal(rawEnemyX);
      expect(handles.yOr255).to.not.equal(rawEnemyY);

      // Raw enemy handles must not receive persistent ACL grants for owner or unrelated signers.
      for (const actor of [owner, unrelated]) {
        await expectDecryptRejected(
          () => fhevm.userDecryptEuint(FhevmType.euint8, rawEnemyX, address, actor),
          `${scenario.label}: raw enemyX handle must not be decryptable`,
        );
        await expectDecryptRejected(
          () => fhevm.userDecryptEuint(FhevmType.euint8, rawEnemyY, address, actor),
          `${scenario.label}: raw enemyY handle must not be decryptable`,
        );
      }

      // Unrelated signers must be rejected for all three snapshot handles.
      for (const intruder of [unrelated, third]) {
        await expectDecryptRejected(
          () => fhevm.userDecryptEbool(handles.visible, address, intruder),
          `${scenario.label}: unrelated signer cannot decrypt visible flag`,
        );
        await expectDecryptRejected(
          () => fhevm.userDecryptEuint(FhevmType.euint8, handles.xOr255, address, intruder),
          `${scenario.label}: unrelated signer cannot decrypt xOr255`,
        );
        await expectDecryptRejected(
          () => fhevm.userDecryptEuint(FhevmType.euint8, handles.yOr255, address, intruder),
          `${scenario.label}: unrelated signer cannot decrypt yOr255`,
        );
      }
    }
  });

  it("enforces proof-bound bundled inputs against wrong signer replay and malformed proofs", async function () {
    const { harness, address, owner, unrelated } = await deployHarness();

    const encrypted = await fhevm
      .createEncryptedInput(address, owner.address)
      .add8(1)
      .add8(1)
      .add8(2)
      .add8(2)
      .encrypt();

    await expect(
      harness
        .connect(unrelated)
        .getFunction("evaluateSnapshot")(
          encrypted.handles[0],
          encrypted.handles[1],
          encrypted.handles[2],
          encrypted.handles[3],
          encrypted.inputProof,
        ),
    ).to.be.reverted;

    await expect(
      harness
        .connect(owner)
        .getFunction("evaluateSnapshot")(
          encrypted.handles[0],
          encrypted.handles[1],
          encrypted.handles[2],
          encrypted.handles[3],
          "0x",
        ),
    ).to.be.reverted;
  });
});
