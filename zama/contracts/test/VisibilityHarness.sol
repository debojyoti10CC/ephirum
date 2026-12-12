// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, ebool, euint8, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {EncryptedVisibility} from "../EncryptedVisibility.sol";

/// @notice Test-only harness for EncryptedVisibility; not a deployment target.
contract VisibilityHarness is ZamaEthereumConfig {
    struct Snapshot {
        ebool visible;
        euint8 xOr255;
        euint8 yOr255;
    }

    mapping(address => Snapshot) private snapshots;

    /// @notice Verifies bundled proof-bound coordinates, masks the enemy position, and persists only the snapshot.
    function evaluateSnapshot(
        externalEuint8 ownXInput,
        externalEuint8 ownYInput,
        externalEuint8 enemyXInput,
        externalEuint8 enemyYInput,
        bytes calldata inputProof
    ) external {
        euint8 ownX = FHE.fromExternal(ownXInput, inputProof);
        euint8 ownY = FHE.fromExternal(ownYInput, inputProof);
        euint8 enemyX = FHE.fromExternal(enemyXInput, inputProof);
        euint8 enemyY = FHE.fromExternal(enemyYInput, inputProof);

        (ebool visible, euint8 xOr255, euint8 yOr255) = EncryptedVisibility.maskEnemy(
            ownX,
            ownY,
            enemyX,
            enemyY
        );

        snapshots[msg.sender] = Snapshot({
            visible: visible,
            xOr255: xOr255,
            yOr255: yOr255
        });

        FHE.allowThis(visible);
        FHE.allowThis(xOr255);
        FHE.allowThis(yOr255);
        FHE.allow(visible, msg.sender);
        FHE.allow(xOr255, msg.sender);
        FHE.allow(yOr255, msg.sender);
    }

    /// @notice Returns the persisted encrypted visibility snapshot handles for an owner.
    function getSnapshot(
        address owner
    ) external view returns (ebool visible, euint8 xOr255, euint8 yOr255) {
        Snapshot storage snapshot = snapshots[owner];
        return (snapshot.visible, snapshot.xOr255, snapshot.yOr255);
    }
}
