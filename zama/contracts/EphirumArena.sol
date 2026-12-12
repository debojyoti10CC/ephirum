// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint8, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Development escrow and confidential spawn spine. Combat/payout are not implemented.
contract EphirumArena is ZamaEthereumConfig, ReentrancyGuard {
    uint8 public constant PLAYER_COUNT = 6;
    uint64 public constant ENTRY_AMOUNT = 10_000_000;
    uint256 public constant LOBBY_WINDOW = 15 minutes;
    uint256 public constant INACTIVITY_WINDOW = 24 hours;
    uint256 public constant PLANNING_WINDOW = 90 seconds;
    IERC7984 public immutable token;
    uint256 public arenaCount;

    enum Phase { Lobby, Cancelled, Planning }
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
        euint8[6] x;
        euint8[6] y;
        euint8[6] hp;
        Phase phase;
        uint8 seats;
        Seat[6] players;
    }
    mapping(uint256 => Arena) private arenas;

    error NotFunded();
    error InvalidToken();
    error InvalidArena();
    error InvalidPhase();
    error Deadline();
    error InvalidSeat();
    error AlreadyJoined();
    error AlreadyConfirmed();
    error NotEntitled();
    event ArenaStarted(uint256 indexed arenaId, uint256 planningDeadline);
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
        arena.phase = Phase.Planning;
        arena.lastTransition = block.timestamp;
        arena.planningDeadline = block.timestamp + PLANNING_WINDOW;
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
            address player = arena.players[i].player;
            FHE.allow(arena.x[i], player);
            FHE.allow(arena.y[i], player);
            FHE.allow(arena.hp[i], player);
        }
        emit ArenaStarted(id, arena.planningDeadline);
    }

    /// @notice Own initial state only; not the completed masked enemy-view interface.
    function getSpawnView(uint256 id) external view returns (euint8 x, euint8 y, euint8 hp) {
        Arena storage arena = _arena(id);
        if (arena.planningDeadline == 0) revert InvalidPhase();
        for (uint8 i; i < arena.seats; ++i) {
            if (arena.players[i].player == msg.sender) return (arena.x[i], arena.y[i], arena.hp[i]);
        }
        revert NotEntitled();
    }

    function getMatchTiming(uint256 id) external view returns (uint256 planningDeadline, uint256 recoveryDeadline) {
        Arena storage arena = _arena(id);
        return (arena.planningDeadline, arena.lastTransition + INACTIVITY_WINDOW);
    }

    function recoverInactiveArena(uint256 id) external {
        Arena storage arena = _arena(id);
        if (arena.phase != Phase.Lobby && arena.phase != Phase.Planning) revert InvalidPhase();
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
