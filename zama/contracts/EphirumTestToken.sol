// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @notice Freely available TEST tokens. No monetary value or production use.
contract EphirumTestToken is ERC7984, ZamaEthereumConfig {
    uint64 public constant FAUCET_AMOUNT = 100_000_000;

    constructor() ERC7984("Ephirum Test Token", "NIGHT-TEST", "") {}

    /// @notice Bounded per call, intentionally repeatable for test onboarding.
    function faucet() external {
        _mint(msg.sender, FHE.asEuint64(FAUCET_AMOUNT));
    }
}
