// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint8, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {EphirumArena} from "../EphirumArena.sol";

/// @notice TEST ONLY. Never deploy or export as the production arena.
/// @dev Injects proof-bound encrypted deterministic fixtures, never plaintext game state.
contract ArenaEngineHarness is EphirumArena {
    constructor(address token_) EphirumArena(token_) {}

    /// @dev Exposes ciphertext references for negative decryption tests; grants no access.
    function getTestWorld(uint256 id, uint8 seat) external view returns (euint8 x, euint8 y, euint8 hp) {
        Arena storage arena = arenas[id];
        return (arena.x[seat], arena.y[seat], arena.hp[seat]);
    }

    function getTestAction(uint256 id, uint8 seat) external view returns (euint8) {
        return arenas[id].actions[seat];
    }

    function seedTestState(uint256 id, externalEuint8[18] calldata values, bytes calldata proof) external {
        Arena storage arena = arenas[id];
        require(arena.phase == Phase.PreparingViews && arena.preparedCount == 0 && arena.round == 0);
        for (uint8 i; i < PLAYER_COUNT; ++i) {
            arena.x[i] = FHE.fromExternal(values[i * 3], proof);
            arena.y[i] = FHE.fromExternal(values[i * 3 + 1], proof);
            arena.hp[i] = FHE.fromExternal(values[i * 3 + 2], proof);
            FHE.allowThis(arena.x[i]);
            FHE.allowThis(arena.y[i]);
            FHE.allowThis(arena.hp[i]);
        }
    }
}
