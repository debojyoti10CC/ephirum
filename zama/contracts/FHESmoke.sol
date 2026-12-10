// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.28;

import {FHE, euint8, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @notice Toolchain test only; not the game or a deployment target.
contract FHESmoke is ZamaEthereumConfig {
    mapping(address => euint8) public results;

    function addOne(externalEuint8 input, bytes calldata proof) external {
        euint8 result = FHE.add(FHE.fromExternal(input, proof), 1);
        results[msg.sender] = result;
        FHE.allowThis(result);
        FHE.allow(result, msg.sender);
    }
}
