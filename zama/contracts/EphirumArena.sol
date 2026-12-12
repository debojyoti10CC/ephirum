// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint8, euint64, ebool, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EncryptedVisibility} from "./EncryptedVisibility.sol";
import {EncryptedActions} from "./EncryptedActions.sol";

/// @notice Development escrow and confidential spawn spine. Combat/payout are not implemented.
contract EphirumArena is ZamaEthereumConfig, ReentrancyGuard {
    uint8 public constant PLAYER_COUNT = 6;
    uint64 public constant ENTRY_AMOUNT = 10_000_000;
    uint256 public constant LOBBY_WINDOW = 15 minutes;
    uint256 public constant INACTIVITY_WINDOW = 24 hours;
    uint256 public constant PLANNING_WINDOW = 90 seconds;
    IERC7984 public immutable token;
    uint256 public arenaCount;

    enum Phase { Lobby, Cancelled, Planning, PreparingViews }
    struct View {
        euint8 ownX;
        euint8 ownY;
        euint8 ownHP;
        ebool[5] enemyVisible;
        euint8[5] enemyXOr255;
        euint8[5] enemyYOr255;
    }
    struct Seat {
        address player;
        euint64 receipt;
        ebool fundingSuccess;
        bool funded;
        bool confirmed;
        bool refunded;
    }
    struct Arena {
        uint256 deadline;
        uint256 lastTransition;
        uint256 planningDeadline;
        uint256 round;
        euint8[6] actions;
        bool[6] submitted;
        euint8[6] x;
        euint8[6] y;
        euint8[6] hp;
        View[6] views;
        bool[6] viewPrepared;
        uint8 preparedCount;
        Phase phase;
        uint8 seats;
        Seat[6] players;
    }
    mapping(uint256 => Arena) private arenas;

    error WrongRound();
    error AlreadySubmitted();
    error AlreadyPrepared();
    error NotFunded();
    error InvalidToken();
    error InvalidArena();
    error InvalidPhase();
    error Deadline();
    error InvalidSeat();
    error AlreadyJoined();
    error AlreadyConfirmed();
    error NotEntitled();
    event ActionSubmitted(uint256 indexed arenaId, uint256 indexed round, uint8 indexed seat);
    event SpawnsGenerated(uint256 indexed arenaId);
    event ViewPrepared(uint256 indexed arenaId, uint8 indexed viewer);
    event PlanningOpened(uint256 indexed arenaId, uint256 planningDeadline);
    event ArenaCreated(uint256 indexed arenaId, uint256 deadline);
    event JoinRequested(uint256 indexed arenaId, uint8 indexed seat, address indexed player);
    event JoinConfirmed(uint256 indexed arenaId, uint8 indexed seat, bool funded);
    event ArenaCancelled(uint256 indexed arenaId);
    event RefundClaimed(uint256 indexed arenaId, uint8 indexed seat);

    constructor(address token_) {
        if (token_ == address(0) || token_.code.length == 0) revert InvalidToken();
        token = IERC7984(token_);
    }

    function createArena() external returns (uint256 id) {
        id = ++arenaCount;
        arenas[id].deadline = block.timestamp + LOBBY_WINDOW;
        arenas[id].lastTransition = block.timestamp;
        emit ArenaCreated(id, arenas[id].deadline);
    }

    function requestJoin(uint256 id) external nonReentrant {
        Arena storage arena = _arena(id);
        if (arena.phase != Phase.Lobby) revert InvalidPhase();
        if (block.timestamp >= arena.deadline) revert Deadline();
        for (uint8 i; i < arena.seats; ++i) {
            if (arena.players[i].player == msg.sender) revert AlreadyJoined();
        }
        if (arena.seats == PLAYER_COUNT) revert InvalidSeat();
        uint8 index = arena.seats++;
        Seat storage seat = arena.players[index];
        seat.player = msg.sender;
        euint64 requested = FHE.asEuint64(ENTRY_AMOUNT);
        FHE.allowTransient(requested, address(token));
        seat.receipt = token.confidentialTransferFrom(msg.sender, address(this), requested);
        // Persist actual receipt, never the requested amount; token grants transient access.
        FHE.allowThis(seat.receipt);
        seat.fundingSuccess = FHE.eq(seat.receipt, ENTRY_AMOUNT);
        FHE.allowThis(seat.fundingSuccess);
        FHE.makePubliclyDecryptable(seat.fundingSuccess);
        emit JoinRequested(id, index, msg.sender);
    }

    function confirmJoin(uint256 id, uint8 index, bool success, bytes calldata proof) external {
        Arena storage arena = _arena(id);
        if (arena.phase != Phase.Lobby) revert InvalidPhase();
        if (block.timestamp >= arena.deadline) revert Deadline();
        if (index >= arena.seats) revert InvalidSeat();
        Seat storage seat = arena.players[index];
        if (seat.confirmed) revert AlreadyConfirmed();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = ebool.unwrap(seat.fundingSuccess);
        FHE.checkSignatures(handles, abi.encode(success), proof);
        // A failed receipt remains reserved and refundable, but never funded.
        seat.confirmed = true;
        seat.funded = success;
        emit JoinConfirmed(id, index, success);
    }

    function startArena(uint256 id) external {
        Arena storage arena = _arena(id);
        if (arena.phase != Phase.Lobby) revert InvalidPhase();
        if (block.timestamp >= arena.deadline) revert Deadline();
        if (arena.seats != PLAYER_COUNT) revert NotFunded();
        for (uint8 i; i < PLAYER_COUNT; ++i) {
            if (!arena.players[i].funded) revert NotFunded();
        }
        arena.phase = Phase.PreparingViews;
        arena.lastTransition = block.timestamp;
        for (uint8 i; i < PLAYER_COUNT; ++i) {
            uint8 column = i % 3;
            uint8 width = column == 2 ? 4 : 2;
            arena.x[i] = FHE.add(FHE.randEuint8(width), column * 2);
            arena.y[i] = FHE.add(FHE.randEuint8(4), i < 3 ? uint8(0) : uint8(4));
            // Keep per-seat HP handles distinct; never share ACL-granted trivial constants.
            arena.hp[i] = FHE.add(FHE.sub(arena.x[i], arena.x[i]), 3);
            FHE.allowThis(arena.x[i]);
            FHE.allowThis(arena.y[i]);
            FHE.allowThis(arena.hp[i]);
        }
        emit SpawnsGenerated(id);
    }

    /// @notice Fixed work per call; no hidden predicate affects slot count or ACL structure.
    function prepareView(uint256 id, uint8 index) external {
        Arena storage arena = _arena(id);
        if (arena.phase != Phase.PreparingViews) revert InvalidPhase();
        if (index >= PLAYER_COUNT) revert InvalidSeat();
        if (arena.viewPrepared[index]) revert AlreadyPrepared();
        View storage snapshot = arena.views[index];
        address player = arena.players[index].player;
        snapshot.ownX = FHE.add(arena.x[index], 0);
        snapshot.ownY = FHE.add(arena.y[index], 0);
        snapshot.ownHP = FHE.add(arena.hp[index], 0);
        _grant(snapshot.ownX, player);
        _grant(snapshot.ownY, player);
        _grant(snapshot.ownHP, player);
        uint8 slot;
        for (uint8 enemy; enemy < PLAYER_COUNT; ++enemy) {
            if (enemy == index) continue; // Public seat identity, not a secret predicate.
            (ebool visible, euint8 x, euint8 y) = EncryptedVisibility.maskEnemy(
                arena.x[index], arena.y[index], arena.x[enemy], arena.y[enemy]
            );
            snapshot.enemyVisible[slot] = visible;
            snapshot.enemyXOr255[slot] = x;
            snapshot.enemyYOr255[slot] = y;
            FHE.allowThis(visible);
            FHE.allow(visible, player);
            _grant(x, player);
            _grant(y, player);
            ++slot;
        }
        arena.viewPrepared[index] = true;
        ++arena.preparedCount;
        emit ViewPrepared(id, index);
        if (arena.preparedCount == PLAYER_COUNT) {
            arena.phase = Phase.Planning;
            arena.round = 1;
            arena.planningDeadline = block.timestamp + PLANNING_WINDOW;
            arena.lastTransition = block.timestamp;
            emit PlanningOpened(id, arena.planningDeadline);
        }
    }

    function submitAction(uint256 id, uint256 expectedRound, externalEuint8 action, bytes calldata inputProof) external {
        Arena storage arena = _arena(id);
        if (arena.phase != Phase.Planning) revert InvalidPhase();
        if (block.timestamp >= arena.planningDeadline) revert Deadline();
        if (expectedRound != arena.round) revert WrongRound();
        for (uint8 i; i < PLAYER_COUNT; ++i) {
            if (arena.players[i].player != msg.sender) continue;
            if (arena.submitted[i]) revert AlreadySubmitted();
            euint8 raw = FHE.fromExternal(action, inputProof);
            arena.actions[i] = EncryptedActions.normalize(raw);
            FHE.allowThis(arena.actions[i]);
            arena.submitted[i] = true;
            emit ActionSubmitted(id, arena.round, i);
            return;
        }
        revert NotEntitled();
    }

    function getPlanningState(uint256 id) external view returns (uint256 round, uint256 deadline, bool[6] memory submitted) {
        Arena storage arena = _arena(id);
        return (arena.round, arena.planningDeadline, arena.submitted);
    }

    function _grant(euint8 handle, address player) private {
        FHE.allowThis(handle);
        FHE.allow(handle, player);
    }

    function getView(uint256 id) external view returns (View memory snapshot, uint256 round) {
        Arena storage arena = _arena(id);
        if (arena.planningDeadline == 0) revert InvalidPhase();
        for (uint8 i; i < arena.seats; ++i) {
            if (arena.players[i].player == msg.sender) return (arena.views[i], arena.round);
        }
        revert NotEntitled();
    }

    function getViewPreparation(uint256 id) external view returns (uint8 preparedCount, bool[6] memory prepared) {
        Arena storage arena = _arena(id);
        return (arena.preparedCount, arena.viewPrepared);
    }

    /// @notice Compatibility getter for the own portion of the initial masked snapshot.
    function getSpawnView(uint256 id) external view returns (euint8 x, euint8 y, euint8 hp) {
        Arena storage arena = _arena(id);
        if (arena.planningDeadline == 0) revert InvalidPhase();
        for (uint8 i; i < arena.seats; ++i) {
            if (arena.players[i].player == msg.sender) {
                View storage snapshot = arena.views[i];
                return (snapshot.ownX, snapshot.ownY, snapshot.ownHP);
            }
        }
        revert NotEntitled();
    }

    function getMatchTiming(uint256 id) external view returns (uint256 planningDeadline, uint256 recoveryDeadline) {
        Arena storage arena = _arena(id);
        return (arena.planningDeadline, arena.lastTransition + INACTIVITY_WINDOW);
    }

    function recoverInactiveArena(uint256 id) external {
        Arena storage arena = _arena(id);
        if (arena.phase != Phase.Lobby && arena.phase != Phase.Planning && arena.phase != Phase.PreparingViews) revert InvalidPhase();
        if (block.timestamp < arena.lastTransition + INACTIVITY_WINDOW) revert Deadline();
        arena.phase = Phase.Cancelled;
        emit ArenaCancelled(id);
    }

    function cancelExpiredLobby(uint256 id) external {
        Arena storage arena = _arena(id);
        if (arena.phase != Phase.Lobby) revert InvalidPhase();
        if (block.timestamp < arena.deadline) revert Deadline();
        arena.phase = Phase.Cancelled;
        emit ArenaCancelled(id);
    }

    function claimRefund(uint256 id) external nonReentrant {
        Arena storage arena = _arena(id);
        if (arena.phase != Phase.Cancelled) revert InvalidPhase();
        for (uint8 i; i < arena.seats; ++i) {
            Seat storage seat = arena.players[i];
            if (seat.player != msg.sender) continue;
            if (seat.refunded) revert NotEntitled();
            seat.refunded = true;
            FHE.allowTransient(seat.receipt, address(token));
            token.confidentialTransfer(msg.sender, seat.receipt);
            emit RefundClaimed(id, i);
            return;
        }
        revert NotEntitled();
    }

    function getArena(uint256 id) external view returns (
        Phase phase, uint256 deadline, uint8 seats, address[6] memory players,
        bool[6] memory funded, bool[6] memory confirmed, bool[6] memory refunded
    ) {
        Arena storage arena = _arena(id);
        for (uint8 i; i < PLAYER_COUNT; ++i) {
            players[i] = arena.players[i].player;
            funded[i] = arena.players[i].funded;
            confirmed[i] = arena.players[i].confirmed;
            refunded[i] = arena.players[i].refunded;
        }
        return (arena.phase, arena.deadline, arena.seats, players, funded, confirmed, refunded);
    }

    function getFundingHandle(uint256 id, uint8 index) external view returns (ebool) {
        Arena storage arena = _arena(id);
        if (index >= arena.seats) revert InvalidSeat();
        return arena.players[index].fundingSuccess;
    }

    function _arena(uint256 id) private view returns (Arena storage arena) {
        if (id == 0 || id > arenaCount) revert InvalidArena();
        return arenas[id];
    }
}
