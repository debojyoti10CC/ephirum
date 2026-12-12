// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint8, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {EncryptedCombat} from "../EncryptedCombat.sol";

/// @notice Test-only harness for EncryptedCombat; not a deployment target.
contract CombatHarness is ZamaEthereumConfig {
    struct PairCombatResult {
        euint8 hitAtoB;
        euint8 hitBtoA;
        euint8 postHPA;
        euint8 postHPB;
    }

    struct RoundState {
        euint8[6] xs;
        euint8[6] ys;
        euint8[6] preHP;
        euint8[6] actions;
        uint256 round;
        euint8[6] incoming;
        euint8[6] postHP;
        euint8 outcome;
        bool[6] resolved;
        uint8 resolvedCount;
        bool initialized;
    }

    error InvalidSeat();
    error NotInitialized();
    error AlreadyResolved();
    error NotAllResolved();

    mapping(address => euint8) private hitResults;
    mapping(address => euint8) private damageResults;
    mapping(address => euint8) private outcomeResults;
    mapping(address => PairCombatResult) private pairResults;
    mapping(address => RoundState) private roundStates;

    /// @notice Verifies proof-bound attacker/target inputs, evaluates EncryptedCombat.hit,
    ///         and persists only the derived result with contract and caller-only ACL.
    function evaluateHit(
        externalEuint8 axInput,
        externalEuint8 ayInput,
        externalEuint8 attackerHPInput,
        externalEuint8 actionInput,
        externalEuint8 txInput,
        externalEuint8 tyInput,
        externalEuint8 targetHPInput,
        bytes calldata inputProof
    ) external {
        euint8 dealt = EncryptedCombat.hit(
            FHE.fromExternal(axInput, inputProof),
            FHE.fromExternal(ayInput, inputProof),
            FHE.fromExternal(attackerHPInput, inputProof),
            FHE.fromExternal(actionInput, inputProof),
            FHE.fromExternal(txInput, inputProof),
            FHE.fromExternal(tyInput, inputProof),
            FHE.fromExternal(targetHPInput, inputProof)
        );

        hitResults[msg.sender] = dealt;
        _grantDerived(dealt, msg.sender);
    }

    /// @notice Verifies proof-bound HP and incoming damage, evaluates EncryptedCombat.applyDamage,
    ///         and persists only the derived post-damage HP with contract and caller-only ACL.
    function evaluateApplyDamage(
        externalEuint8 hpInput,
        externalEuint8 incomingInput,
        uint256 round,
        bytes calldata inputProof
    ) external {
        euint8 nextHP = EncryptedCombat.applyDamage(
            FHE.fromExternal(hpInput, inputProof),
            FHE.fromExternal(incomingInput, inputProof),
            round
        );

        damageResults[msg.sender] = nextHP;
        _grantDerived(nextHP, msg.sender);
    }

    /// @notice Verifies six proof-bound HP inputs, evaluates EncryptedCombat.outcome,
    ///         and persists only the derived outcome code with contract and caller-only ACL.
    function evaluateOutcome(
        externalEuint8[6] calldata hpInputs,
        bytes calldata inputProof
    ) external {
        euint8[6] memory hp = _decodeSix(hpInputs, inputProof);
        euint8 code = EncryptedCombat.outcome(hp);

        outcomeResults[msg.sender] = code;
        _grantDerived(code, msg.sender);
    }

    /// @notice Resolves a simultaneous two-player exchange in one transaction using frozen pre-damage HP.
    ///         Inputs are passed as [ax, ay, ahp, aAction, bx, by, bhp, bAction] with one shared proof.
    function evaluatePairCombat(
        externalEuint8[8] calldata inputs,
        uint256 round,
        bytes calldata inputProof
    ) external {
        euint8[4] memory a = _decodeFour(inputs[0], inputs[1], inputs[2], inputs[3], inputProof);
        euint8[4] memory b = _decodeFour(inputs[4], inputs[5], inputs[6], inputs[7], inputProof);

        euint8 hitAtoB = EncryptedCombat.hit(a[0], a[1], a[2], a[3], b[0], b[1], b[2]);
        euint8 hitBtoA = EncryptedCombat.hit(b[0], b[1], b[2], b[3], a[0], a[1], a[2]);
        euint8 postHPA = EncryptedCombat.applyDamage(a[2], hitBtoA, round);
        euint8 postHPB = EncryptedCombat.applyDamage(b[2], hitAtoB, round);

        pairResults[msg.sender] = PairCombatResult({
            hitAtoB: hitAtoB,
            hitBtoA: hitBtoA,
            postHPA: postHPA,
            postHPB: postHPB
        });

        _grantDerived(hitAtoB, msg.sender);
        _grantDerived(hitBtoA, msg.sender);
        _grantDerived(postHPA, msg.sender);
        _grantDerived(postHPB, msg.sender);
    }

    /// @notice Stores frozen proof-bound six-player pre-round state for staged per-seat combat resolution.
    ///         Grants contract-only allowThis on frozen inputs; never grants user ACL on raw inputs.
    function initRound(
        externalEuint8[6] calldata xInputs,
        externalEuint8[6] calldata yInputs,
        externalEuint8[6] calldata hpInputs,
        externalEuint8[6] calldata actionInputs,
        uint256 round,
        bytes calldata inputProof
    ) external {
        RoundState storage state = roundStates[msg.sender];
        _storeFrozenSix(state.xs, xInputs, inputProof);
        _storeFrozenSix(state.ys, yInputs, inputProof);
        _storeFrozenSix(state.preHP, hpInputs, inputProof);
        _storeFrozenSix(state.actions, actionInputs, inputProof);
        state.round = round;
        state.resolvedCount = 0;
        state.initialized = true;
        for (uint8 i; i < EncryptedCombat.PLAYER_COUNT; ++i) {
            state.resolved[i] = false;
        }
    }

    /// @notice Resolves incoming hits from all five opponents and post-damage HP for one seat
    ///         using the frozen pre-damage HP stored by initRound.
    function resolveSeat(uint8 target) external {
        if (target >= EncryptedCombat.PLAYER_COUNT) revert InvalidSeat();
        RoundState storage state = roundStates[msg.sender];
        if (!state.initialized) revert NotInitialized();
        if (state.resolved[target]) revert AlreadyResolved();

        euint8 incoming = _incomingForTarget(state, target);
        euint8 postHP = EncryptedCombat.applyDamage(state.preHP[target], incoming, state.round);

        state.incoming[target] = incoming;
        state.postHP[target] = postHP;
        state.resolved[target] = true;
        ++state.resolvedCount;

        _grantDerived(incoming, msg.sender);
        _grantDerived(postHP, msg.sender);
    }

    /// @notice Finalizes a staged six-player round by computing EncryptedCombat.outcome over all six post-damage HPs.
    function finalizeRound() external {
        RoundState storage state = roundStates[msg.sender];
        if (!state.initialized) revert NotInitialized();
        if (state.resolvedCount != EncryptedCombat.PLAYER_COUNT) revert NotAllResolved();

        euint8[6] memory postHP;
        for (uint8 i; i < EncryptedCombat.PLAYER_COUNT; ++i) {
            postHP[i] = state.postHP[i];
        }

        euint8 roundOutcome = EncryptedCombat.outcome(postHP);
        state.outcome = roundOutcome;
        _grantDerived(roundOutcome, msg.sender);
    }

    /// @notice Returns the persisted encrypted hit output for an owner.
    function getHitResult(address owner) external view returns (euint8) {
        return hitResults[owner];
    }

    /// @notice Returns the persisted encrypted applyDamage output for an owner.
    function getDamageResult(address owner) external view returns (euint8) {
        return damageResults[owner];
    }

    /// @notice Returns the persisted encrypted outcome output for an owner.
    function getOutcomeResult(address owner) external view returns (euint8) {
        return outcomeResults[owner];
    }

    /// @notice Returns the persisted simultaneous two-player combat outputs for an owner.
    function getPairCombatResult(
        address owner
    ) external view returns (euint8 hitAtoB, euint8 hitBtoA, euint8 postHPA, euint8 postHPB) {
        PairCombatResult storage result = pairResults[owner];
        return (result.hitAtoB, result.hitBtoA, result.postHPA, result.postHPB);
    }

    /// @notice Returns the persisted staged six-player round outputs for an owner.
    function getRoundResult(
        address owner
    ) external view returns (euint8[6] memory incoming, euint8[6] memory postHP, euint8 outcome) {
        RoundState storage state = roundStates[owner];
        return (state.incoming, state.postHP, state.outcome);
    }

    function _decodeFour(
        externalEuint8 a,
        externalEuint8 b,
        externalEuint8 c,
        externalEuint8 d,
        bytes calldata inputProof
    ) private returns (euint8[4] memory out) {
        out[0] = FHE.fromExternal(a, inputProof);
        out[1] = FHE.fromExternal(b, inputProof);
        out[2] = FHE.fromExternal(c, inputProof);
        out[3] = FHE.fromExternal(d, inputProof);
    }

    function _decodeSix(
        externalEuint8[6] calldata inputs,
        bytes calldata inputProof
    ) private returns (euint8[6] memory out) {
        for (uint8 i; i < EncryptedCombat.PLAYER_COUNT; ++i) {
            out[i] = FHE.fromExternal(inputs[i], inputProof);
        }
    }

    function _storeFrozenSix(
        euint8[6] storage dest,
        externalEuint8[6] calldata inputs,
        bytes calldata inputProof
    ) private {
        for (uint8 i; i < EncryptedCombat.PLAYER_COUNT; ++i) {
            euint8 value = FHE.fromExternal(inputs[i], inputProof);
            dest[i] = value;
            FHE.allowThis(value);
        }
    }

    function _incomingForTarget(
        RoundState storage state,
        uint8 target
    ) private returns (euint8 incoming) {
        incoming = FHE.asEuint8(0);
        for (uint8 attacker; attacker < EncryptedCombat.PLAYER_COUNT; ++attacker) {
            if (attacker == target) continue; // Public seat identity, not a secret predicate.
            euint8 dealt = EncryptedCombat.hit(
                state.xs[attacker],
                state.ys[attacker],
                state.preHP[attacker],
                state.actions[attacker],
                state.xs[target],
                state.ys[target],
                state.preHP[target]
            );
            incoming = FHE.add(incoming, dealt);
        }
    }

    function _grantDerived(euint8 handle, address owner) private {
        FHE.allowThis(handle);
        FHE.allow(handle, owner);
    }
}
