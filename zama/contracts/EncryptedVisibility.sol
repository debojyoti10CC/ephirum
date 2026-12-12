// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, ebool, euint8} from "@fhevm/solidity/lib/FHE.sol";

/// @notice Pure encrypted Manhattan visibility masking helper for 0..7 coordinates.
/// @dev Leaves all ACL management on returned snapshot handles to the caller and never grants ACL on raw inputs.
library EncryptedVisibility {
    uint8 internal constant VISIBILITY_RANGE = 2;
    uint8 internal constant HIDDEN_COORD = 255;

    /// @notice Masks an enemy's coordinates to 255 unless Manhattan distance is <= 2.
    /// @dev Expects coordinates in 0..7 so dx + dy <= 14 fits within uint8 without overflow.
    function maskEnemy(
        euint8 ownX,
        euint8 ownY,
        euint8 enemyX,
        euint8 enemyY
    ) internal returns (ebool visible, euint8 xOr255, euint8 yOr255) {
        euint8 dx = _absDiff(ownX, enemyX);
        euint8 dy = _absDiff(ownY, enemyY);
        euint8 distance = FHE.add(dx, dy);

        visible = FHE.le(distance, VISIBILITY_RANGE);
        euint8 hidden = FHE.asEuint8(HIDDEN_COORD);
        xOr255 = FHE.select(visible, enemyX, hidden);
        yOr255 = FHE.select(visible, enemyY, hidden);
    }

    function _absDiff(euint8 a, euint8 b) private returns (euint8) {
        ebool aGeB = FHE.ge(a, b);
        euint8 high = FHE.select(aGeB, a, b);
        euint8 low = FHE.select(aGeB, b, a);
        return FHE.sub(high, low);
    }
}
