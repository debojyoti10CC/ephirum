// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint8, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {EncryptedActions} from "../EncryptedActions.sol";

/// @notice Test-only harness for EncryptedActions; not a deployment target.
contract ActionsHarness is ZamaEthereumConfig {
    struct ActionResult {
        euint8 normalizedAction;
        euint8 nx;
        euint8 ny;
    }

    struct PairMoveResult {
        euint8 normalizedActionA;
        euint8 nxA;
        euint8 nyA;
        euint8 normalizedActionB;
        euint8 nxB;
        euint8 nyB;
    }

    mapping(address => ActionResult) private results;
    mapping(address => PairMoveResult) private pairResults;

    /// @notice Verifies bundled proof-bound coordinates and action, evaluates normalize + move,
    ///         and persists only the derived outputs with contract and caller-only ACL.
    function evaluateAction(
        externalEuint8 xInput,
        externalEuint8 yInput,
        externalEuint8 actionInput,
        bytes calldata inputProof
    ) external {
        euint8 x = FHE.fromExternal(xInput, inputProof);
        euint8 y = FHE.fromExternal(yInput, inputProof);
        euint8 action = FHE.fromExternal(actionInput, inputProof);

        euint8 normalizedAction = EncryptedActions.normalize(action);
        (euint8 nx, euint8 ny) = EncryptedActions.move(x, y, action);

        results[msg.sender] = ActionResult({
            normalizedAction: normalizedAction,
            nx: nx,
            ny: ny
        });

        _grantDerived(normalizedAction, msg.sender);
        _grantDerived(nx, msg.sender);
        _grantDerived(ny, msg.sender);
    }

    /// @notice Evaluates two players' actions simultaneously from the same proof-bound encrypted pre-state,
    ///         persisting only the derived outputs with contract and caller-only ACL.
    function evaluatePairMove(
        externalEuint8 xAInput,
        externalEuint8 yAInput,
        externalEuint8 actionAInput,
        externalEuint8 xBInput,
        externalEuint8 yBInput,
        externalEuint8 actionBInput,
        bytes calldata inputProof
    ) external {
        euint8 xA = FHE.fromExternal(xAInput, inputProof);
        euint8 yA = FHE.fromExternal(yAInput, inputProof);
        euint8 actionA = FHE.fromExternal(actionAInput, inputProof);
        euint8 xB = FHE.fromExternal(xBInput, inputProof);
        euint8 yB = FHE.fromExternal(yBInput, inputProof);
        euint8 actionB = FHE.fromExternal(actionBInput, inputProof);

        euint8 normalizedActionA = EncryptedActions.normalize(actionA);
        (euint8 nxA, euint8 nyA) = EncryptedActions.move(xA, yA, actionA);

        euint8 normalizedActionB = EncryptedActions.normalize(actionB);
        (euint8 nxB, euint8 nyB) = EncryptedActions.move(xB, yB, actionB);

        pairResults[msg.sender] = PairMoveResult({
            normalizedActionA: normalizedActionA,
            nxA: nxA,
            nyA: nyA,
            normalizedActionB: normalizedActionB,
            nxB: nxB,
            nyB: nyB
        });

        _grantDerived(normalizedActionA, msg.sender);
        _grantDerived(nxA, msg.sender);
        _grantDerived(nyA, msg.sender);
        _grantDerived(normalizedActionB, msg.sender);
        _grantDerived(nxB, msg.sender);
        _grantDerived(nyB, msg.sender);
    }

    /// @notice Returns the persisted encrypted normalized action and next coordinates for an owner.
    function getResult(
        address owner
    ) external view returns (euint8 normalizedAction, euint8 nx, euint8 ny) {
        ActionResult storage result = results[owner];
        return (result.normalizedAction, result.nx, result.ny);
    }

    /// @notice Returns the persisted simultaneous two-player movement outputs for an owner.
    function getPairResult(
        address owner
    )
        external
        view
        returns (
            euint8 normalizedActionA,
            euint8 nxA,
            euint8 nyA,
            euint8 normalizedActionB,
            euint8 nxB,
            euint8 nyB
        )
    {
        PairMoveResult storage result = pairResults[owner];
        return (
            result.normalizedActionA,
            result.nxA,
            result.nyA,
            result.normalizedActionB,
            result.nxB,
            result.nyB
        );
    }

    function _grantDerived(euint8 handle, address owner) private {
        FHE.allowThis(handle);
        FHE.allow(handle, owner);
    }
}
