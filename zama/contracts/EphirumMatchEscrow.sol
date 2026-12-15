// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Local testnet ERC7984 match escrow for a six-player authoritative-server game.
/// @dev Confidential token balances and transfers are enforced on-chain; gameplay and match
/// outcomes are driven by the immutable trusted authority wallet, not FHE gameplay logic.
contract EphirumMatchEscrow is ZamaEthereumConfig, ReentrancyGuard {
    uint64 public constant ENTRY_AMOUNT = 10_000_000;
    uint64 public constant MAX_PAYOUT = 30_000_000;
    uint64 public constant TOPUP_AMOUNT = 100_000_000;
    uint256 public constant ENTRY_DEADLINE = 15 minutes;
    uint8 public constant MAX_PLAYERS = 6;

    IERC7984 public immutable token;
    address public immutable authority;

    uint256 public entryCount;
    uint256 public topUpCount;
    uint256 private _availableReserve;

    struct Entry {
        address player;
        euint64 receipt;
        ebool fundingSuccess;
        bool confirmed;
        bool funded;
        bool started;
        bool settled;
        uint256 deadline;
    }

    struct TopUp {
        address sponsor;
        euint64 receipt;
        ebool fundingSuccess;
        bool confirmed;
        bool funded;
        bool refunded;
    }

    mapping(uint256 => Entry) private _entries;
    mapping(uint256 => uint16) private _settledRanks;
    mapping(address => uint256) public activeEntry;
    mapping(uint256 => TopUp) private _topUps;

    error InvalidToken();
    error InvalidAuthority();
    error Unauthorized();
    error InvalidEntry();
    error InvalidTopUp();
    error ActiveEntryExists();
    error InsufficientReserve();
    error AlreadyConfirmed();
    error EntryAlreadySettled();
    error EntryAlreadyStarted();
    error EntryNotFunded();
    error EntryNotStarted();
    error EntryNotFailed();
    error EntryExpired();
    error EntryNotExpired();
    error InvalidRank();
    error TopUpNotFailed();
    error AlreadyRefunded();

    event EntryRequested(uint256 indexed id, address indexed player);
    event EntryConfirmed(uint256 indexed id, address indexed player, bool funded);
    event EntryStarted(uint256 indexed id, address indexed player);
    event MatchSettled(uint256 indexed id, address indexed player, uint8 first, uint8 last, uint64 amount);
    event EntryCancelled(uint256 indexed id, address indexed player);
    event FailedEntryRefunded(uint256 indexed id, address indexed player);
    event ExpiredEntryRefunded(uint256 indexed id, address indexed player);

    event TopUpRequested(uint256 indexed id, address indexed sponsor);
    event TopUpConfirmed(uint256 indexed id, address indexed sponsor, bool funded);
    event FailedTopUpRefunded(uint256 indexed id, address indexed sponsor);

    modifier onlyAuthority() {
        if (msg.sender != authority) revert Unauthorized();
        _;
    }

    constructor(address token_, address authority_) {
        if (token_ == address(0) || token_.code.length == 0) revert InvalidToken();
        if (authority_ == address(0)) revert InvalidAuthority();
        token = IERC7984(token_);
        authority = authority_;
    }

    /// @notice Available treasury liquidity not currently reserved for unsettled entries.
    function availableReserve() external view returns (uint256) {
        return _availableReserve;
    }

    /// @notice Calculates the payout in base units for a rank or tied rank span [first..last].
    /// @dev Tied ranks average consecutive place prizes rounded down in base units.
    function calculatePayout(uint8 first, uint8 last) public pure returns (uint64) {
        if (first == 0 || first > MAX_PLAYERS || last < first || last > MAX_PLAYERS) {
            revert InvalidRank();
        }
        uint64[6] memory prizes = [
            uint64(30_000_000),
            uint64(18_000_000),
            uint64(9_000_000),
            uint64(3_000_000),
            uint64(0),
            uint64(0)
        ];
        uint256 total;
        for (uint8 place = first; place <= last; ++place) {
            total += prizes[place - 1];
        }
        uint256 count = uint256(last - first) + 1;
        return uint64(total / count);
    }

    /// @notice Requests a match entry ticket by pulling ENTRY_AMOUNT via ERC7984 operator auth.
    /// @dev Reserves MAX_PAYOUT from availableReserve before accepting the ticket.
    function requestEntry() external nonReentrant returns (uint256 id) {
        if (activeEntry[msg.sender] != 0) revert ActiveEntryExists();
        if (_availableReserve < MAX_PAYOUT) revert InsufficientReserve();

        _availableReserve -= MAX_PAYOUT;
        id = ++entryCount;
        activeEntry[msg.sender] = id;

        Entry storage entry = _entries[id];
        entry.player = msg.sender;
        entry.deadline = block.timestamp + ENTRY_DEADLINE;

        euint64 requested = FHE.asEuint64(ENTRY_AMOUNT);
        FHE.allowTransient(requested, address(token));
        euint64 receipt = token.confidentialTransferFrom(msg.sender, address(this), requested);
        if (!FHE.isInitialized(receipt)) {
            receipt = FHE.asEuint64(0);
        }
        // Persist actual transferred receipt, never the requested constant.
        FHE.allowThis(receipt);
        entry.receipt = receipt;

        ebool fundingSuccess = FHE.eq(receipt, ENTRY_AMOUNT);
        FHE.allowThis(fundingSuccess);
        FHE.makePubliclyDecryptable(fundingSuccess);
        entry.fundingSuccess = fundingSuccess;

        emit EntryRequested(id, msg.sender);
    }

    /// @notice Returns the public-decryptable funding proof handle for an entry ticket.
    function getFundingHandle(uint256 id) external view returns (bytes32) {
        return ebool.unwrap(_entry(id).fundingSuccess);
    }

    /// @notice Verifies the public decryption proof for an entry's actual funding receipt.
    function confirmEntry(uint256 id, bool success, bytes calldata proof) external {
        Entry storage entry = _entry(id);
        if (entry.settled) revert EntryAlreadySettled();
        if (entry.confirmed) revert AlreadyConfirmed();
        if (block.timestamp >= entry.deadline) revert EntryExpired();

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = ebool.unwrap(entry.fundingSuccess);
        FHE.checkSignatures(handles, abi.encode(success), proof);

        entry.confirmed = true;
        entry.funded = success;
        emit EntryConfirmed(id, entry.player, success);
    }

    /// @notice Returns public lifecycle metadata for an entry ticket.
    function getEntry(uint256 id)
        external
        view
        returns (
            address player,
            bool confirmed,
            bool funded,
            bool started,
            bool settled,
            uint256 deadline
        )
    {
        Entry storage entry = _entry(id);
        return (entry.player, entry.confirmed, entry.funded, entry.started, entry.settled, entry.deadline);
    }

    /// @notice Marks a proven-funded, unexpired entry ticket as started in an authoritative match.
    function startEntry(uint256 id) external onlyAuthority {
        Entry storage entry = _entry(id);
        if (entry.settled) revert EntryAlreadySettled();
        if (entry.started) revert EntryAlreadyStarted();
        if (!entry.funded) revert EntryNotFunded();
        if (block.timestamp >= entry.deadline) revert EntryExpired();

        entry.started = true;
        emit EntryStarted(id, entry.player);
    }

    /// @notice Settles a started, funded, unexpired match ticket for rank span [first..last].
    function settle(uint256 id, uint8 first, uint8 last) external onlyAuthority nonReentrant {
        Entry storage entry = _entry(id);
        if (entry.settled) revert EntryAlreadySettled();
        if (!entry.funded) revert EntryNotFunded();
        if (!entry.started) revert EntryNotStarted();
        if (block.timestamp >= entry.deadline) revert EntryExpired();

        uint64 amount = calculatePayout(first, last);
        _settledRanks[id] = (uint16(first) << 8) | uint16(last);

        entry.settled = true;
        _clearActiveEntry(entry.player, id);
        // Release unused portion of MAX_PAYOUT reserve and recognize proven ENTRY_AMOUNT stake.
        _availableReserve += (uint256(MAX_PAYOUT) - uint256(amount)) + uint256(ENTRY_AMOUNT);

        if (amount > 0) {
            euint64 payout = FHE.asEuint64(amount);
            FHE.allowTransient(payout, address(token));
            token.confidentialTransfer(entry.player, payout);
        }

        emit MatchSettled(id, entry.player, first, last, amount);
    }

    /// @notice Distinguishes match payout settlement from cancellation/expiry refunds.
    function getSettlement(uint256 id) external view returns (uint8 first, uint8 last, uint64 amount) {
        _entry(id);
        uint16 ranks = _settledRanks[id];
        if (ranks == 0) return (0, 0, 0);
        first = uint8(ranks >> 8);
        last = uint8(ranks);
        amount = calculatePayout(first, last);
    }

    /// @notice Cancels a queued (not yet started) entry ticket and refunds its actual receipt.
    function cancelEntry(uint256 id) external onlyAuthority nonReentrant {
        Entry storage entry = _entry(id);
        if (entry.settled) revert EntryAlreadySettled();
        if (entry.started) revert EntryAlreadyStarted();

        entry.settled = true;
        _clearActiveEntry(entry.player, id);
        _availableReserve += MAX_PAYOUT;

        _refundReceipt(entry.player, entry.receipt);
        emit EntryCancelled(id, entry.player);
    }

    /// @notice Immediately refunds a confirmed-failed entry's actual receipt and releases its reserve.
    function refundFailedEntry(uint256 id) external nonReentrant {
        Entry storage entry = _entry(id);
        if (entry.settled) revert EntryAlreadySettled();
        if (!entry.confirmed || entry.funded) revert EntryNotFailed();

        entry.settled = true;
        _clearActiveEntry(entry.player, id);
        _availableReserve += MAX_PAYOUT;

        _refundReceipt(entry.player, entry.receipt);
        emit FailedEntryRefunded(id, entry.player);
    }

    /// @notice Refunds an unsettled entry's actual receipt to the original player after deadline.
    function refundExpired(uint256 id) external nonReentrant {
        Entry storage entry = _entry(id);
        if (entry.settled) revert EntryAlreadySettled();
        if (block.timestamp < entry.deadline) revert EntryNotExpired();

        entry.settled = true;
        _clearActiveEntry(entry.player, id);
        _availableReserve += MAX_PAYOUT;

        _refundReceipt(entry.player, entry.receipt);
        emit ExpiredEntryRefunded(id, entry.player);
    }

    /// @notice Sponsors treasury liquidity in 100-token chunks via ERC7984 operator auth.
    function requestTopUp() external nonReentrant returns (uint256 id) {
        id = ++topUpCount;
        TopUp storage topUp = _topUps[id];
        topUp.sponsor = msg.sender;

        euint64 requested = FHE.asEuint64(TOPUP_AMOUNT);
        FHE.allowTransient(requested, address(token));
        euint64 receipt = token.confidentialTransferFrom(msg.sender, address(this), requested);
        if (!FHE.isInitialized(receipt)) {
            receipt = FHE.asEuint64(0);
        }
        // Track actual receipt rather than requested amount.
        FHE.allowThis(receipt);
        topUp.receipt = receipt;

        ebool fundingSuccess = FHE.eq(receipt, TOPUP_AMOUNT);
        FHE.allowThis(fundingSuccess);
        FHE.makePubliclyDecryptable(fundingSuccess);
        topUp.fundingSuccess = fundingSuccess;

        emit TopUpRequested(id, msg.sender);
    }

    /// @notice Returns the public-decryptable proof handle for a treasury top-up chunk.
    function getTopUpHandle(uint256 id) external view returns (bytes32) {
        return ebool.unwrap(_topUp(id).fundingSuccess);
    }

    /// @notice Returns lifecycle status for a treasury top-up request.
    function getTopUp(uint256 id)
        external
        view
        returns (address sponsor, bool confirmed, bool funded, bool refunded)
    {
        TopUp storage topUp = _topUp(id);
        return (topUp.sponsor, topUp.confirmed, topUp.funded, topUp.refunded);
    }

    /// @notice Verifies a top-up chunk receipt proof; only proven 100-token receipts add reserve.
    function confirmTopUp(uint256 id, bool success, bytes calldata proof) external {
        TopUp storage topUp = _topUp(id);
        if (topUp.confirmed) revert AlreadyConfirmed();

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = ebool.unwrap(topUp.fundingSuccess);
        FHE.checkSignatures(handles, abi.encode(success), proof);

        topUp.confirmed = true;
        topUp.funded = success;
        if (success) {
            _availableReserve += TOPUP_AMOUNT;
        }

        emit TopUpConfirmed(id, topUp.sponsor, success);
    }

    /// @notice Refunds a confirmed-failed top-up's actual receipt back to its original sponsor once.
    function refundFailedTopUp(uint256 id) external nonReentrant {
        TopUp storage topUp = _topUp(id);
        if (!topUp.confirmed || topUp.funded) revert TopUpNotFailed();
        if (topUp.refunded) revert AlreadyRefunded();

        topUp.refunded = true;
        _refundReceipt(topUp.sponsor, topUp.receipt);
        emit FailedTopUpRefunded(id, topUp.sponsor);
    }

    function _entry(uint256 id) private view returns (Entry storage entry) {
        if (id == 0 || id > entryCount) revert InvalidEntry();
        return _entries[id];
    }

    function _topUp(uint256 id) private view returns (TopUp storage topUp) {
        if (id == 0 || id > topUpCount) revert InvalidTopUp();
        return _topUps[id];
    }

    function _clearActiveEntry(address player, uint256 id) private {
        if (activeEntry[player] == id) {
            activeEntry[player] = 0;
        }
    }

    function _refundReceipt(address to, euint64 receipt) private {
        if (!FHE.isInitialized(receipt)) return;
        FHE.allowTransient(receipt, address(token));
        token.confidentialTransfer(to, receipt);
    }
}
