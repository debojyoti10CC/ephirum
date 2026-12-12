import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Coords = readonly [number, number];
type SixNumbers = readonly [number, number, number, number, number, number];

const ACTION_WAIT = 0;
const ACTION_NORTH = 1;
const ACTION_EAST = 2;
const ACTION_SOUTH = 3;
const ACTION_WEST = 4;
const ACTION_ATTACK = 5;

interface HitCase {
  label: string;
  attacker: Coords;
  attackerHP: number;
  action: number;
  target: Coords;
  targetHP: number;
  expectedHit: number;
}

interface DamageCase {
  label: string;
  hp: number;
  incoming: number;
  round: number;
  expectedHP: number;
}

interface OutcomeCase {
  label: string;
  hp: SixNumbers;
  expectedOutcome: number;
}

describe("EncryptedCombat helper (local mocks)", function () {
  async function deployHarness() {
    const [owner, unrelated, third] = await ethers.getSigners();
    const factory = await ethers.getContractFactory("CombatHarness");
    const harness = await factory.deploy();
    await harness.waitForDeployment();
    await fhevm.assertCoprocessorInitialized(harness, "CombatHarness");
    const address = await harness.getAddress();
    return { harness, address, owner, unrelated, third };
  }

  async function evaluateHitAndDecrypt(
    harness: Awaited<ReturnType<typeof deployHarness>>["harness"],
    address: string,
    signer: Awaited<ReturnType<typeof deployHarness>>["owner"],
    attacker: Coords,
    attackerHP: number,
    action: number,
    target: Coords,
    targetHP: number,
  ) {
    const encrypted = await fhevm
      .createEncryptedInput(address, signer.address)
      .add8(attacker[0])
      .add8(attacker[1])
      .add8(attackerHP)
      .add8(action)
      .add8(target[0])
      .add8(target[1])
      .add8(targetHP)
      .encrypt();

    await (
      await harness
        .connect(signer)
        .getFunction("evaluateHit")(
          encrypted.handles[0],
          encrypted.handles[1],
          encrypted.handles[2],
          encrypted.handles[3],
          encrypted.handles[4],
          encrypted.handles[5],
          encrypted.handles[6],
          encrypted.inputProof,
        )
    ).wait();

    const hitHandle = await harness.getHitResult(signer.address);
    const hit = await fhevm.userDecryptEuint(FhevmType.euint8, hitHandle, address, signer);

    return { encrypted, handle: hitHandle, clear: hit };
  }

  async function evaluateDamageAndDecrypt(
    harness: Awaited<ReturnType<typeof deployHarness>>["harness"],
    address: string,
    signer: Awaited<ReturnType<typeof deployHarness>>["owner"],
    hp: number,
    incoming: number,
    round: number,
  ) {
    const encrypted = await fhevm
      .createEncryptedInput(address, signer.address)
      .add8(hp)
      .add8(incoming)
      .encrypt();

    await (
      await harness
        .connect(signer)
        .getFunction("evaluateApplyDamage")(
          encrypted.handles[0],
          encrypted.handles[1],
          round,
          encrypted.inputProof,
        )
    ).wait();

    const nextHPHandle = await harness.getDamageResult(signer.address);
    const nextHP = await fhevm.userDecryptEuint(FhevmType.euint8, nextHPHandle, address, signer);

    return { encrypted, handle: nextHPHandle, clear: nextHP };
  }

  async function evaluateOutcomeAndDecrypt(
    harness: Awaited<ReturnType<typeof deployHarness>>["harness"],
    address: string,
    signer: Awaited<ReturnType<typeof deployHarness>>["owner"],
    hp: SixNumbers,
  ) {
    const input = fhevm.createEncryptedInput(address, signer.address);
    for (const value of hp) {
      input.add8(value);
    }
    const encrypted = await input.encrypt();

    await (
      await harness
        .connect(signer)
        .getFunction("evaluateOutcome")(encrypted.handles.slice(0, 6), encrypted.inputProof)
    ).wait();

    const outcomeHandle = await harness.getOutcomeResult(signer.address);
    const outcome = await fhevm.userDecryptEuint(
      FhevmType.euint8,
      outcomeHandle,
      address,
      signer,
    );

    return { encrypted, handle: outcomeHandle, clear: outcome };
  }

  async function evaluatePairCombatAndDecrypt(
    harness: Awaited<ReturnType<typeof deployHarness>>["harness"],
    address: string,
    signer: Awaited<ReturnType<typeof deployHarness>>["owner"],
    a: Coords,
    aHP: number,
    aAction: number,
    b: Coords,
    bHP: number,
    bAction: number,
    round: number,
  ) {
    const encrypted = await fhevm
      .createEncryptedInput(address, signer.address)
      .add8(a[0])
      .add8(a[1])
      .add8(aHP)
      .add8(aAction)
      .add8(b[0])
      .add8(b[1])
      .add8(bHP)
      .add8(bAction)
      .encrypt();

    await (
      await harness
        .connect(signer)
        .getFunction("evaluatePairCombat")(
          encrypted.handles.slice(0, 8),
          round,
          encrypted.inputProof,
        )
    ).wait();

    const [hitAtoBHandle, hitBtoAHandle, postHPAHandle, postHPBHandle] =
      await harness.getPairCombatResult(signer.address);

    const hitAtoB = await fhevm.userDecryptEuint(FhevmType.euint8, hitAtoBHandle, address, signer);
    const hitBtoA = await fhevm.userDecryptEuint(FhevmType.euint8, hitBtoAHandle, address, signer);
    const postHPA = await fhevm.userDecryptEuint(FhevmType.euint8, postHPAHandle, address, signer);
    const postHPB = await fhevm.userDecryptEuint(FhevmType.euint8, postHPBHandle, address, signer);

    return {
      encrypted,
      handles: {
        hitAtoB: hitAtoBHandle,
        hitBtoA: hitBtoAHandle,
        postHPA: postHPAHandle,
        postHPB: postHPBHandle,
      },
      clear: { hitAtoB, hitBtoA, postHPA, postHPB },
    };
  }

  async function evaluateRoundAndDecrypt(
    harness: Awaited<ReturnType<typeof deployHarness>>["harness"],
    address: string,
    signer: Awaited<ReturnType<typeof deployHarness>>["owner"],
    xs: SixNumbers,
    ys: SixNumbers,
    hps: SixNumbers,
    actions: SixNumbers,
    round: number,
  ) {
    const input = fhevm.createEncryptedInput(address, signer.address);
    for (const v of xs) input.add8(v);
    for (const v of ys) input.add8(v);
    for (const v of hps) input.add8(v);
    for (const v of actions) input.add8(v);
    const encrypted = await input.encrypt();

    await (
      await harness
        .connect(signer)
        .getFunction("initRound")(
          encrypted.handles.slice(0, 6),
          encrypted.handles.slice(6, 12),
          encrypted.handles.slice(12, 18),
          encrypted.handles.slice(18, 24),
          round,
          encrypted.inputProof,
        )
    ).wait();

    for (let seat = 0; seat < 6; seat++) {
      await (await harness.connect(signer).getFunction("resolveSeat")(seat)).wait();
    }
    await (await harness.connect(signer).getFunction("finalizeRound")()).wait();

    const [incomingHandles, postHPHandles, outcomeHandle] = await harness.getRoundResult(
      signer.address,
    );

    const incoming: bigint[] = [];
    const postHP: bigint[] = [];
    for (let i = 0; i < 6; i++) {
      incoming.push(
        await fhevm.userDecryptEuint(FhevmType.euint8, incomingHandles[i], address, signer),
      );
      postHP.push(
        await fhevm.userDecryptEuint(FhevmType.euint8, postHPHandles[i], address, signer),
      );
    }
    const outcome = await fhevm.userDecryptEuint(
      FhevmType.euint8,
      outcomeHandle,
      address,
      signer,
    );

    return {
      encrypted,
      handles: { incoming: incomingHandles, postHP: postHPHandles, outcome: outcomeHandle },
      clear: { incoming, postHP, outcome },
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

  it("evaluates hit across Manhattan distances 0, 1, and 2 in all directions without underflow or overflow", async function () {
    const { harness, address, owner } = await deployHarness();

    const cases: HitCase[] = [
      // Distance 0
      { label: "dist 0 interior", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [3, 4], targetHP: 3, expectedHit: 1 },
      { label: "dist 0 origin", attacker: [0, 0], attackerHP: 1, action: ACTION_ATTACK, target: [0, 0], targetHP: 1, expectedHit: 1 },
      { label: "dist 0 max corner", attacker: [7, 7], attackerHP: 3, action: ACTION_ATTACK, target: [7, 7], targetHP: 2, expectedHit: 1 },

      // Distance 1 — all four cardinal directions
      { label: "dist 1 east (+x)", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [4, 4], targetHP: 3, expectedHit: 1 },
      { label: "dist 1 west (-x)", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [2, 4], targetHP: 3, expectedHit: 1 },
      { label: "dist 1 south (+y)", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [3, 5], targetHP: 3, expectedHit: 1 },
      { label: "dist 1 north (-y)", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [3, 3], targetHP: 3, expectedHit: 1 },
      { label: "dist 1 origin +x", attacker: [0, 0], attackerHP: 2, action: ACTION_ATTACK, target: [1, 0], targetHP: 1, expectedHit: 1 },
      { label: "dist 1 origin +y", attacker: [0, 0], attackerHP: 2, action: ACTION_ATTACK, target: [0, 1], targetHP: 1, expectedHit: 1 },
      { label: "dist 1 max corner -x", attacker: [7, 7], attackerHP: 2, action: ACTION_ATTACK, target: [6, 7], targetHP: 1, expectedHit: 1 },
      { label: "dist 1 max corner -y", attacker: [7, 7], attackerHP: 2, action: ACTION_ATTACK, target: [7, 6], targetHP: 1, expectedHit: 1 },

      // Distance 2 — all four axial directions
      { label: "dist 2 east (+2x)", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [5, 4], targetHP: 3, expectedHit: 0 },
      { label: "dist 2 west (-2x)", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [1, 4], targetHP: 3, expectedHit: 0 },
      { label: "dist 2 south (+2y)", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [3, 6], targetHP: 3, expectedHit: 0 },
      { label: "dist 2 north (-2y)", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [3, 2], targetHP: 3, expectedHit: 0 },

      // Distance 2 — all four diagonal directions
      { label: "dist 2 diagonal (+x,+y)", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [4, 5], targetHP: 3, expectedHit: 0 },
      { label: "dist 2 diagonal (-x,+y)", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [2, 5], targetHP: 3, expectedHit: 0 },
      { label: "dist 2 diagonal (+x,-y)", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [4, 3], targetHP: 3, expectedHit: 0 },
      { label: "dist 2 diagonal (-x,-y)", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [2, 3], targetHP: 3, expectedHit: 0 },

      // Far corners & uint8 wraparound safety (dx=255, dy=1 would wrap to 0 if unchecked)
      { label: "far corners (0,0)->(7,7)", attacker: [0, 0], attackerHP: 3, action: ACTION_ATTACK, target: [7, 7], targetHP: 3, expectedHit: 0 },
      { label: "far corners (7,7)->(0,0)", attacker: [7, 7], attackerHP: 3, action: ACTION_ATTACK, target: [0, 0], targetHP: 3, expectedHit: 0 },
      { label: "uint8 wraparound guard (0,0)->(255,1)", attacker: [0, 0], attackerHP: 3, action: ACTION_ATTACK, target: [255, 1], targetHP: 3, expectedHit: 0 },
    ];

    for (const tc of cases) {
      const { clear } = await evaluateHitAndDecrypt(
        harness,
        address,
        owner,
        tc.attacker,
        tc.attackerHP,
        tc.action,
        tc.target,
        tc.targetHP,
      );
      expect(clear, tc.label).to.equal(BigInt(tc.expectedHit));
    }
  });

  it("blocks hits when attacker or target is dead and for wait, move, or invalid action codes", async function () {
    const { harness, address, owner } = await deployHarness();

    const cases: HitCase[] = [
      // Dead attacker / dead target / both dead
      { label: "dead attacker dist 0", attacker: [3, 4], attackerHP: 0, action: ACTION_ATTACK, target: [3, 4], targetHP: 3, expectedHit: 0 },
      { label: "dead attacker dist 1", attacker: [3, 4], attackerHP: 0, action: ACTION_ATTACK, target: [4, 4], targetHP: 3, expectedHit: 0 },
      { label: "dead target dist 0", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [3, 4], targetHP: 0, expectedHit: 0 },
      { label: "dead target dist 1", attacker: [3, 4], attackerHP: 3, action: ACTION_ATTACK, target: [4, 4], targetHP: 0, expectedHit: 0 },
      { label: "both dead dist 0", attacker: [3, 4], attackerHP: 0, action: ACTION_ATTACK, target: [3, 4], targetHP: 0, expectedHit: 0 },
      { label: "both alive 1 HP dist 1", attacker: [3, 4], attackerHP: 1, action: ACTION_ATTACK, target: [4, 4], targetHP: 1, expectedHit: 1 },

      // Non-attack valid actions
      { label: "wait action (0) no hit", attacker: [3, 4], attackerHP: 3, action: ACTION_WAIT, target: [3, 4], targetHP: 3, expectedHit: 0 },
      { label: "north action (1) no hit", attacker: [3, 4], attackerHP: 3, action: ACTION_NORTH, target: [3, 3], targetHP: 3, expectedHit: 0 },
      { label: "east action (2) no hit", attacker: [3, 4], attackerHP: 3, action: ACTION_EAST, target: [4, 4], targetHP: 3, expectedHit: 0 },
      { label: "south action (3) no hit", attacker: [3, 4], attackerHP: 3, action: ACTION_SOUTH, target: [3, 5], targetHP: 3, expectedHit: 0 },
      { label: "west action (4) no hit", attacker: [3, 4], attackerHP: 3, action: ACTION_WEST, target: [2, 4], targetHP: 3, expectedHit: 0 },

      // Invalid action codes
      { label: "invalid action 6 no hit", attacker: [3, 4], attackerHP: 3, action: 6, target: [3, 4], targetHP: 3, expectedHit: 0 },
      { label: "invalid action 42 no hit", attacker: [3, 4], attackerHP: 3, action: 42, target: [4, 4], targetHP: 3, expectedHit: 0 },
      { label: "invalid action 255 no hit", attacker: [3, 4], attackerHP: 3, action: 255, target: [3, 4], targetHP: 3, expectedHit: 0 },
    ];

    for (const tc of cases) {
      const { clear } = await evaluateHitAndDecrypt(
        harness,
        address,
        owner,
        tc.attacker,
        tc.attackerHP,
        tc.action,
        tc.target,
        tc.targetHP,
      );
      expect(clear, tc.label).to.equal(BigInt(tc.expectedHit));
    }
  });

  it("applies saturating incoming damage (max 5), prevents resurrection, and enforces the round 7/8 sudden-death boundary", async function () {
    const { harness, address, owner } = await deployHarness();

    const cases: DamageCase[] = [
      // Round < 8 (no sudden death)
      { label: "round 0 no damage", hp: 3, incoming: 0, round: 0, expectedHP: 3 },
      { label: "round 1 partial damage", hp: 3, incoming: 1, round: 1, expectedHP: 2 },
      { label: "round 7 boundary no sudden death (hp=3, in=0)", hp: 3, incoming: 0, round: 7, expectedHP: 3 },
      { label: "round 7 boundary no sudden death (hp=1, in=0)", hp: 1, incoming: 0, round: 7, expectedHP: 1 },
      { label: "round 7 exact lethal (hp=3, in=3)", hp: 3, incoming: 3, round: 7, expectedHP: 0 },
      { label: "round 7 overkill saturation (hp=3, in=5)", hp: 3, incoming: 5, round: 7, expectedHP: 0 },
      { label: "round 7 dead stays dead with 0 incoming", hp: 0, incoming: 0, round: 7, expectedHP: 0 },
      { label: "round 7 dead stays dead with 5 incoming", hp: 0, incoming: 5, round: 7, expectedHP: 0 },

      // Round >= 8 (extra 1 HP sudden death with saturation)
      { label: "round 8 boundary sudden death (hp=3, in=0)", hp: 3, incoming: 0, round: 8, expectedHP: 2 },
      { label: "round 8 boundary sudden death lethal (hp=1, in=0)", hp: 1, incoming: 0, round: 8, expectedHP: 0 },
      { label: "round 8 combat + sudden death lethal (hp=3, in=2)", hp: 3, incoming: 2, round: 8, expectedHP: 0 },
      { label: "round 8 combat exact lethal + sudden death saturates (hp=3, in=3)", hp: 3, incoming: 3, round: 8, expectedHP: 0 },
      { label: "round 8 overkill + sudden death saturates (hp=3, in=5)", hp: 3, incoming: 5, round: 8, expectedHP: 0 },
      { label: "round 8 dead never resurrects (hp=0, in=0)", hp: 0, incoming: 0, round: 8, expectedHP: 0 },
      { label: "round 8 dead never resurrects (hp=0, in=5)", hp: 0, incoming: 5, round: 8, expectedHP: 0 },
      { label: "round 9 sudden death still active (hp=2, in=0)", hp: 2, incoming: 0, round: 9, expectedHP: 1 },
      { label: "round 100 sudden death saturates (hp=1, in=1)", hp: 1, incoming: 1, round: 100, expectedHP: 0 },

      // Incoming cap at max 5
      { label: "round 7 incoming capped at 5 (hp=7, in=6)", hp: 7, incoming: 6, round: 7, expectedHP: 2 },
      { label: "round 7 incoming capped at 5 (hp=7, in=255)", hp: 7, incoming: 255, round: 7, expectedHP: 2 },
      { label: "round 8 incoming capped at 5 plus sudden death (hp=7, in=6)", hp: 7, incoming: 6, round: 8, expectedHP: 1 },
      { label: "round 8 incoming capped at 5 plus sudden death (hp=6, in=255)", hp: 6, incoming: 255, round: 8, expectedHP: 0 },
    ];

    for (const tc of cases) {
      const { clear } = await evaluateDamageAndDecrypt(
        harness,
        address,
        owner,
        tc.hp,
        tc.incoming,
        tc.round,
      );
      expect(clear, tc.label).to.equal(BigInt(tc.expectedHP));
    }
  });

  it("computes outcome for every sole winner (1..6), all alive (0), multi-survivor (0), and all dead draw (7)", async function () {
    const { harness, address, owner } = await deployHarness();

    const cases: OutcomeCase[] = [
      // Every sole survivor seat (0..5 -> outcome 1..6)
      { label: "sole winner seat 0 -> 1", hp: [3, 0, 0, 0, 0, 0], expectedOutcome: 1 },
      { label: "sole winner seat 1 -> 2", hp: [0, 1, 0, 0, 0, 0], expectedOutcome: 2 },
      { label: "sole winner seat 2 -> 3", hp: [0, 0, 2, 0, 0, 0], expectedOutcome: 3 },
      { label: "sole winner seat 3 -> 4", hp: [0, 0, 0, 3, 0, 0], expectedOutcome: 4 },
      { label: "sole winner seat 4 -> 5", hp: [0, 0, 0, 0, 1, 0], expectedOutcome: 5 },
      { label: "sole winner seat 5 -> 6 (high HP)", hp: [0, 0, 0, 0, 0, 255], expectedOutcome: 6 },

      // All alive -> 0 (ongoing)
      { label: "all alive full HP -> 0", hp: [3, 3, 3, 3, 3, 3], expectedOutcome: 0 },
      { label: "all alive 1 HP -> 0", hp: [1, 1, 1, 1, 1, 1], expectedOutcome: 0 },

      // All dead -> 7 (draw)
      { label: "all dead -> 7 (draw)", hp: [0, 0, 0, 0, 0, 0], expectedOutcome: 7 },

      // Multi-survivor combinations -> 0 (ongoing)
      { label: "two survivors seats 0 & 1 -> 0", hp: [1, 1, 0, 0, 0, 0], expectedOutcome: 0 },
      { label: "two survivors seats 0 & 5 -> 0", hp: [2, 0, 0, 0, 0, 1], expectedOutcome: 0 },
      { label: "two survivors seats 2 & 4 -> 0", hp: [0, 0, 3, 0, 2, 0], expectedOutcome: 0 },
      { label: "three survivors -> 0", hp: [1, 0, 2, 0, 3, 0], expectedOutcome: 0 },
      { label: "four survivors -> 0", hp: [1, 2, 0, 3, 1, 0], expectedOutcome: 0 },
      { label: "five survivors -> 0", hp: [3, 3, 3, 3, 3, 0], expectedOutcome: 0 },
    ];

    for (const tc of cases) {
      const { clear } = await evaluateOutcomeAndDecrypt(harness, address, owner, tc.hp);
      expect(clear, tc.label).to.equal(BigInt(tc.expectedOutcome));
    }
  });

  it("resolves simultaneous lethal combat and multi-target adjacent attacks using frozen pre-damage HP", async function () {
    const { harness, address, owner } = await deployHarness();

    // 0. Single-tx two-player simultaneous lethal duel using frozen preHP
    const pairLethal = await evaluatePairCombatAndDecrypt(
      harness,
      address,
      owner,
      [3, 3],
      1,
      ACTION_ATTACK,
      [3, 4],
      1,
      ACTION_ATTACK,
      1,
    );
    expect(pairLethal.clear.hitAtoB).to.equal(1n);
    expect(pairLethal.clear.hitBtoA).to.equal(1n);
    expect(pairLethal.clear.postHPA).to.equal(0n);
    expect(pairLethal.clear.postHPB).to.equal(0n);

    // 1. Mutual simultaneous lethal duel in 6-seat round: seats 0 and 1 at 1 HP adjacent both attack -> draw (7)
    const mutualLethal = await evaluateRoundAndDecrypt(
      harness,
      address,
      owner,
      [3, 3, 0, 7, 0, 7],
      [3, 4, 0, 0, 7, 7],
      [1, 1, 0, 0, 0, 0],
      [ACTION_ATTACK, ACTION_ATTACK, ACTION_ATTACK, ACTION_WAIT, ACTION_WAIT, ACTION_WAIT],
      1,
    );
    expect(mutualLethal.clear.incoming).to.deep.equal([1n, 1n, 0n, 0n, 0n, 0n]);
    expect(mutualLethal.clear.postHP).to.deep.equal([0n, 0n, 0n, 0n, 0n, 0n]);
    expect(mutualLethal.clear.outcome).to.equal(7n);

    // 2. Six-player simultaneous melee: seat 0 and seat 1 share (3,3) surrounded by seats 2..5 at dist 1.
    //    All 6 attack simultaneously using frozen preHP.
    //    - Seats 0 & 1 each take 5 hits (from the other 5 seats); both saturate at 0 HP yet still hit all 5 opponents!
    //    - Seats 2..5 each sit at dist 1 from seats 0 & 1 and dist 2 from each other -> each takes 2 hits.
    const meleeXs: SixNumbers = [3, 3, 4, 2, 3, 3];
    const meleeYs: SixNumbers = [3, 3, 3, 3, 4, 2];
    const meleeHPs: SixNumbers = [3, 1, 2, 1, 3, 1];
    const meleeActions: SixNumbers = [
      ACTION_ATTACK,
      ACTION_ATTACK,
      ACTION_ATTACK,
      ACTION_ATTACK,
      ACTION_ATTACK,
      ACTION_ATTACK,
    ];

    const meleeRound7 = await evaluateRoundAndDecrypt(
      harness,
      address,
      owner,
      meleeXs,
      meleeYs,
      meleeHPs,
      meleeActions,
      7,
    );
    expect(meleeRound7.clear.incoming).to.deep.equal([5n, 5n, 2n, 2n, 2n, 2n]);
    expect(meleeRound7.clear.postHP).to.deep.equal([0n, 0n, 0n, 0n, 1n, 0n]);
    expect(meleeRound7.clear.outcome).to.equal(5n); // seat 4 sole survivor -> 4 + 1 = 5

    // Same melee on round 8: sudden death kills seat 4 (1 -> 0) and dead seats stay 0 -> draw (7)
    const meleeRound8 = await evaluateRoundAndDecrypt(
      harness,
      address,
      owner,
      meleeXs,
      meleeYs,
      meleeHPs,
      meleeActions,
      8,
    );
    expect(meleeRound8.clear.incoming).to.deep.equal([5n, 5n, 2n, 2n, 2n, 2n]);
    expect(meleeRound8.clear.postHP).to.deep.equal([0n, 0n, 0n, 0n, 0n, 0n]);
    expect(meleeRound8.clear.outcome).to.equal(7n);

    // 3. Mixed actions, dead adjacent seat, and diagonal dist-2 attacker do not deal damage
    const mixedRound = await evaluateRoundAndDecrypt(
      harness,
      address,
      owner,
      [3, 4, 2, 4, 3, 7],
      [3, 3, 3, 4, 2, 7],
      [3, 2, 0, 3, 3, 3],
      [ACTION_ATTACK, ACTION_WAIT, ACTION_ATTACK, ACTION_ATTACK, 255, ACTION_ATTACK],
      5,
    );
    // Only seat 0 attacks legally in range of living seats 1 (4,3) and 4 (3,2).
    // Seat 2 (2,3) is dead (HP 0) so neither deals nor takes hits; seat 3 (4,4) is diagonal dist 2 from seat 0,
    // dist 1 from seat 1 (4,3)! So seat 3 hits seat 1!
    // Seat 4 (3,2) has invalid action 255 so deals no hit; seat 5 (7,7) is far away.
    // Expected incoming:
    //   seat 0: 0 (seat 1 waits, seat 2 dead, seat 3 dist 2, seat 4 invalid, seat 5 far)
    //   seat 1: 2 (seat 0 dist 1 attacks, seat 3 dist 1 attacks)
    //   seat 2: 0 (dead target)
    //   seat 3: 0 (seat 0 dist 2, seat 1 waits)
    //   seat 4: 1 (seat 0 dist 1 attacks)
    //   seat 5: 0
    expect(mixedRound.clear.incoming).to.deep.equal([0n, 2n, 0n, 0n, 1n, 0n]);
    expect(mixedRound.clear.postHP).to.deep.equal([3n, 0n, 0n, 3n, 2n, 3n]);
    expect(mixedRound.clear.outcome).to.equal(0n); // seats 0, 3, 4, 5 alive
  });

  it("enforces owner-only derived-result ACL and never grants ACL on raw external inputs", async function () {
    const { harness, address, owner, unrelated, third } = await deployHarness();

    // 1. evaluateHit ACL
    const hitRes = await evaluateHitAndDecrypt(
      harness,
      address,
      owner,
      [3, 4],
      3,
      ACTION_ATTACK,
      [4, 4],
      3,
    );
    expect(hitRes.clear).to.equal(1n);
    for (let i = 0; i < 7; i++) {
      const rawHandle = ethers.hexlify(hitRes.encrypted.handles[i]);
      expect(hitRes.handle).to.not.equal(rawHandle);
      for (const actor of [owner, unrelated]) {
        await expectDecryptRejected(
          () => fhevm.userDecryptEuint(FhevmType.euint8, rawHandle, address, actor),
          `raw hit input[${i}] must not receive ACL`,
        );
      }
    }
    for (const intruder of [unrelated, third]) {
      await expectDecryptRejected(
        () => fhevm.userDecryptEuint(FhevmType.euint8, hitRes.handle, address, intruder),
        "unrelated signer cannot decrypt hit output",
      );
    }

    // 2. evaluateApplyDamage ACL (including incoming == 0 where value equals raw hp)
    const dmgRes = await evaluateDamageAndDecrypt(harness, address, owner, 3, 0, 7);
    expect(dmgRes.clear).to.equal(3n);
    for (let i = 0; i < 2; i++) {
      const rawHandle = ethers.hexlify(dmgRes.encrypted.handles[i]);
      expect(dmgRes.handle).to.not.equal(rawHandle);
      for (const actor of [owner, unrelated]) {
        await expectDecryptRejected(
          () => fhevm.userDecryptEuint(FhevmType.euint8, rawHandle, address, actor),
          `raw applyDamage input[${i}] must not receive ACL`,
        );
      }
    }
    for (const intruder of [unrelated, third]) {
      await expectDecryptRejected(
        () => fhevm.userDecryptEuint(FhevmType.euint8, dmgRes.handle, address, intruder),
        "unrelated signer cannot decrypt applyDamage output",
      );
    }

    // 3. evaluateOutcome ACL
    const outRes = await evaluateOutcomeAndDecrypt(harness, address, owner, [0, 0, 3, 0, 0, 0]);
    expect(outRes.clear).to.equal(3n);
    for (let i = 0; i < 6; i++) {
      const rawHandle = ethers.hexlify(outRes.encrypted.handles[i]);
      expect(outRes.handle).to.not.equal(rawHandle);
      for (const actor of [owner, unrelated]) {
        await expectDecryptRejected(
          () => fhevm.userDecryptEuint(FhevmType.euint8, rawHandle, address, actor),
          `raw outcome input[${i}] must not receive ACL`,
        );
      }
    }
    for (const intruder of [unrelated, third]) {
      await expectDecryptRejected(
        () => fhevm.userDecryptEuint(FhevmType.euint8, outRes.handle, address, intruder),
        "unrelated signer cannot decrypt outcome output",
      );
    }

    // 4. evaluatePairCombat ACL
    const pairRes = await evaluatePairCombatAndDecrypt(
      harness,
      address,
      owner,
      [3, 3],
      1,
      ACTION_ATTACK,
      [4, 3],
      1,
      ACTION_ATTACK,
      7,
    );
    expect(pairRes.clear.postHPA).to.equal(0n);
    expect(pairRes.clear.postHPB).to.equal(0n);
    for (let i = 0; i < 8; i++) {
      const rawHandle = ethers.hexlify(pairRes.encrypted.handles[i]);
      for (const actor of [owner, unrelated]) {
        await expectDecryptRejected(
          () => fhevm.userDecryptEuint(FhevmType.euint8, rawHandle, address, actor),
          `raw pair input[${i}] must not receive ACL`,
        );
      }
    }
    for (const intruder of [unrelated, third]) {
      await expectDecryptRejected(
        () => fhevm.userDecryptEuint(FhevmType.euint8, pairRes.handles.hitAtoB, address, intruder),
        "unrelated signer cannot decrypt pair hitAtoB",
      );
      await expectDecryptRejected(
        () => fhevm.userDecryptEuint(FhevmType.euint8, pairRes.handles.postHPA, address, intruder),
        "unrelated signer cannot decrypt pair postHPA",
      );
    }

    // 5. Staged 6-player round ACL (initRound -> resolveSeat -> finalizeRound)
    const roundRes = await evaluateRoundAndDecrypt(
      harness,
      address,
      owner,
      [3, 4, 0, 7, 0, 7],
      [3, 3, 0, 0, 7, 7],
      [3, 3, 0, 0, 0, 0],
      [ACTION_ATTACK, ACTION_WAIT, ACTION_WAIT, ACTION_WAIT, ACTION_WAIT, ACTION_WAIT],
      1,
    );
    expect(roundRes.clear.postHP).to.deep.equal([3n, 2n, 0n, 0n, 0n, 0n]);
    expect(roundRes.clear.outcome).to.equal(0n);

    // Check raw inputs (sampling across x, y, hp, action slots) never receive ACL
    for (const rawIndex of [0, 6, 12, 13, 18, 23]) {
      const rawHandle = ethers.hexlify(roundRes.encrypted.handles[rawIndex]);
      for (const actor of [owner, unrelated]) {
        await expectDecryptRejected(
          () => fhevm.userDecryptEuint(FhevmType.euint8, rawHandle, address, actor),
          `raw round input[${rawIndex}] must not receive ACL`,
        );
      }
    }
    for (const intruder of [unrelated, third]) {
      await expectDecryptRejected(
        () => fhevm.userDecryptEuint(FhevmType.euint8, roundRes.handles.incoming[1], address, intruder),
        "unrelated signer cannot decrypt round incoming handle",
      );
      await expectDecryptRejected(
        () => fhevm.userDecryptEuint(FhevmType.euint8, roundRes.handles.postHP[1], address, intruder),
        "unrelated signer cannot decrypt round postHP handle",
      );
      await expectDecryptRejected(
        () => fhevm.userDecryptEuint(FhevmType.euint8, roundRes.handles.outcome, address, intruder),
        "unrelated signer cannot decrypt round outcome handle",
      );
    }
  });

  it("enforces proof-bound bundled inputs against wrong-signer replay and malformed proofs", async function () {
    const { harness, address, owner, unrelated } = await deployHarness();

    // evaluateHit
    const hitEnc = await fhevm
      .createEncryptedInput(address, owner.address)
      .add8(3)
      .add8(4)
      .add8(3)
      .add8(ACTION_ATTACK)
      .add8(4)
      .add8(4)
      .add8(3)
      .encrypt();

    await expect(
      harness
        .connect(unrelated)
        .getFunction("evaluateHit")(
          hitEnc.handles[0],
          hitEnc.handles[1],
          hitEnc.handles[2],
          hitEnc.handles[3],
          hitEnc.handles[4],
          hitEnc.handles[5],
          hitEnc.handles[6],
          hitEnc.inputProof,
        ),
    ).to.be.reverted;

    await expect(
      harness
        .connect(owner)
        .getFunction("evaluateHit")(
          hitEnc.handles[0],
          hitEnc.handles[1],
          hitEnc.handles[2],
          hitEnc.handles[3],
          hitEnc.handles[4],
          hitEnc.handles[5],
          hitEnc.handles[6],
          "0x",
        ),
    ).to.be.reverted;

    // evaluateApplyDamage
    const dmgEnc = await fhevm
      .createEncryptedInput(address, owner.address)
      .add8(3)
      .add8(1)
      .encrypt();

    await expect(
      harness
        .connect(unrelated)
        .getFunction("evaluateApplyDamage")(dmgEnc.handles[0], dmgEnc.handles[1], 7, dmgEnc.inputProof),
    ).to.be.reverted;

    await expect(
      harness
        .connect(owner)
        .getFunction("evaluateApplyDamage")(dmgEnc.handles[0], dmgEnc.handles[1], 7, "0x"),
    ).to.be.reverted;

    // evaluateOutcome
    const outInput = fhevm.createEncryptedInput(address, owner.address);
    for (const v of [3, 0, 0, 0, 0, 0]) outInput.add8(v);
    const outEnc = await outInput.encrypt();

    await expect(
      harness
        .connect(unrelated)
        .getFunction("evaluateOutcome")(outEnc.handles.slice(0, 6), outEnc.inputProof),
    ).to.be.reverted;

    await expect(
      harness
        .connect(owner)
        .getFunction("evaluateOutcome")(outEnc.handles.slice(0, 6), "0x"),
    ).to.be.reverted;

    // evaluatePairCombat
    const pairInput = fhevm.createEncryptedInput(address, owner.address);
    for (let i = 0; i < 8; i++) pairInput.add8(1);
    const pairEnc = await pairInput.encrypt();

    await expect(
      harness
        .connect(unrelated)
        .getFunction("evaluatePairCombat")(pairEnc.handles.slice(0, 8), 1, pairEnc.inputProof),
    ).to.be.reverted;

    await expect(
      harness
        .connect(owner)
        .getFunction("evaluatePairCombat")(pairEnc.handles.slice(0, 8), 1, "0x"),
    ).to.be.reverted;

    // initRound
    const roundInput = fhevm.createEncryptedInput(address, owner.address);
    for (let i = 0; i < 24; i++) roundInput.add8(1);
    const roundEnc = await roundInput.encrypt();

    await expect(
      harness
        .connect(unrelated)
        .getFunction("initRound")(
          roundEnc.handles.slice(0, 6),
          roundEnc.handles.slice(6, 12),
          roundEnc.handles.slice(12, 18),
          roundEnc.handles.slice(18, 24),
          1,
          roundEnc.inputProof,
        ),
    ).to.be.reverted;

    await expect(
      harness
        .connect(owner)
        .getFunction("initRound")(
          roundEnc.handles.slice(0, 6),
          roundEnc.handles.slice(6, 12),
          roundEnc.handles.slice(12, 18),
          roundEnc.handles.slice(18, 24),
          1,
          "0x",
        ),
    ).to.be.reverted;
  });
});
