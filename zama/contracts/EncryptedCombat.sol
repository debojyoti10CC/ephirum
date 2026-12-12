// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, ebool, euint8} from "@fhevm/solidity/lib/FHE.sol";

/// @notice Pure encrypted six-player combat, saturating damage, and outcome circuits.
/// @dev Leaves all ACL management on returned handles to the caller and never grants ACL on inputs or outputs.
library EncryptedCombat {
    uint8 internal constant PLAYER_COUNT = 6;
    uint8 internal constant ACTION_ATTACK = 5;
    uint8 internal constant ATTACK_RANGE = 1;
    uint8 internal constant MAX_INCOMING_DAMAGE = 5;
    uint256 internal constant SUDDEN_DEATH_ROUND = 8;
    uint8 internal constant SUDDEN_DEATH_DAMAGE = 1;
    uint8 internal constant OUTCOME_ONGOING = 0;
    uint8 internal constant OUTCOME_DRAW = 7;

    /// @notice Returns encrypted 1 iff attacker and target are both alive, action == 5,
    ///         and Manhattan distance |ax - targetX| + |ay - targetY| <= 1; otherwise returns encrypted 0.
    /// @dev Evaluates purely against the supplied inputs; callers must pass frozen pre-damage HP
    ///      to preserve simultaneous combat resolution across all adjacent living opponents.
    function hit(
        euint8 ax,
        euint8 ay,
        euint8 attackerHP,
        euint8 action,
        euint8 targetX,
        euint8 targetY,
        euint8 targetHP
    ) internal returns (euint8) {
        ebool inRange = _inAttackRange(ax, ay, targetX, targetY);
        ebool eligible = _canAttack(attackerHP, action, targetHP);
        return FHE.select(FHE.and(eligible, inRange), FHE.asEuint8(1), FHE.asEuint8(0));
    }

    /// @notice Applies saturating incoming combat damage (capped at 5) followed by an extra
    ///         saturating 1 HP sudden-death drain when public round >= 8.
    function applyDamage(
        euint8 hp,
        euint8 incoming,
        uint256 round
    ) internal returns (euint8) {
        euint8 cappedIncoming = _capIncoming(incoming);
        euint8 afterCombat = _saturatingSub(hp, cappedIncoming);
        if (round >= SUDDEN_DEATH_ROUND) {
            return _saturatingSub(afterCombat, FHE.asEuint8(SUDDEN_DEATH_DAMAGE));
        }
        return afterCombat;
    }

    /// @notice Computes encrypted match outcome over six seats:
    ///         0 if >1 alive, 1..6 for sole surviving seat+1, 7 if all dead.
    function outcome(euint8[6] memory hp) internal returns (euint8) {
        euint8 zero = FHE.asEuint8(0);
        euint8 one = FHE.asEuint8(1);
        euint8 aliveCount = zero;
        euint8 survivor = zero;

        for (uint8 i; i < PLAYER_COUNT; ++i) {
            ebool alive = FHE.gt(hp[i], 0);
            aliveCount = FHE.add(aliveCount, FHE.select(alive, one, zero));
            survivor = FHE.select(alive, FHE.asEuint8(i + 1), survivor);
        }

        ebool allDead = FHE.eq(aliveCount, 0);
        ebool soleSurvivor = FHE.eq(aliveCount, 1);
        euint8 winnerOrOngoing = FHE.select(soleSurvivor, survivor, FHE.asEuint8(OUTCOME_ONGOING));
        return FHE.select(allDead, FHE.asEuint8(OUTCOME_DRAW), winnerOrOngoing);
    }

    function _canAttack(
        euint8 attackerHP,
        euint8 action,
        euint8 targetHP
    ) private returns (ebool) {
        ebool bothAlive = FHE.and(FHE.gt(attackerHP, 0), FHE.gt(targetHP, 0));
        ebool isAttack = FHE.eq(action, ACTION_ATTACK);
        return FHE.and(bothAlive, isAttack);
    }

    function _inAttackRange(
        euint8 ax,
        euint8 ay,
        euint8 targetX,
        euint8 targetY
    ) private returns (ebool) {
        euint8 dx = _absDiff(ax, targetX);
        euint8 dy = _absDiff(ay, targetY);
        ebool axesBounded = FHE.and(FHE.le(dx, ATTACK_RANGE), FHE.le(dy, ATTACK_RANGE));
        return FHE.and(axesBounded, FHE.le(FHE.add(dx, dy), ATTACK_RANGE));
    }

    function _absDiff(euint8 a, euint8 b) private returns (euint8) {
        ebool aGeB = FHE.ge(a, b);
        euint8 high = FHE.select(aGeB, a, b);
        euint8 low = FHE.select(aGeB, b, a);
        return FHE.sub(high, low);
    }

    function _capIncoming(euint8 incoming) private returns (euint8) {
        ebool withinCap = FHE.le(incoming, MAX_INCOMING_DAMAGE);
        return FHE.select(withinCap, incoming, FHE.asEuint8(MAX_INCOMING_DAMAGE));
    }

    function _saturatingSub(euint8 a, euint8 b) private returns (euint8) {
        ebool aGeB = FHE.ge(a, b);
        euint8 bounded = FHE.select(aGeB, b, a);
        return FHE.sub(a, bounded);
    }
}
