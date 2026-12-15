#!/usr/bin/env node
/**
 * Sponsor treasury liquidity into EphirumMatchEscrow on Ethereum Sepolia (11155111).
 *
 * Each chunk performs a bounded 100-token (100_000_000 base units) funding cycle:
 *   1. token.faucet()                              (bounded 100 test tokens per chunk)
 *   2. token.setOperator(escrow, block.ts + 3600)  (once per run for 1h, only if needed)
 *   3. escrow.requestTopUp()                       (pull 100 tokens, emit TopUpRequested)
 *   4. sdk.decryption.decryptPublicValues([handle]) (Zama Node relayer public proof)
 *   5. escrow.confirmTopUp(id, success, proof)     (on-chain KMS signature verification)
 *   6. On-chain verification of getTopUp(id) + availableReserve()
 *
 * Fail-closed journal (mode 0600) records every intended action BEFORE broadcasting and
 * records tx hash / receipt block / status AFTER each step. Existing journals are refused
 * unless explicit --resume is passed; transactions with unknown broadcast status are never
 * automatically resubmitted.
 */

import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  AbiCoder,
  Contract,
  Interface,
  JsonRpcProvider,
  Wallet,
  ZeroAddress,
  ZeroHash,
  getAddress,
  isAddress,
} from "ethers";
import { MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { createConfig } from "@zama-fhe/sdk/ethers";
import { sepolia } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";

const SEPOLIA_CHAIN_ID = 11155111n;
const EXPECTED_TOPUP_AMOUNT = 100_000_000n;
const OPERATOR_WINDOW_SECONDS = 3600;
const OPERATOR_SAFETY_MARGIN_SECONDS = 120;
const MAX_UINT48 = (1n << 48n) - 1n;
const DEFAULT_CHUNKS = 3;
const MAX_CHUNKS = 100;
const DEFAULT_JOURNAL_PATH = path.join(
  os.homedir(),
  ".local",
  "share",
  "ephirum",
  "match-treasury-funding.json",
);
const TX_WAIT_TIMEOUT_MS = 180_000;
const RELAYER_TIMEOUT_MS = 120_000;
const PRIVATE_KEY_PATTERN = /^0x[0-9a-fA-F]{64}$/;
const BYTES32_HEX_PATTERN = /^0x[0-9a-fA-F]{64}$/;
const NON_EMPTY_HEX_BYTES_PATTERN = /^0x(?:[0-9a-fA-F]{2})+$/;

const ESCROW_ABI = [
  "function token() view returns (address)",
  "function authority() view returns (address)",
  "function TOPUP_AMOUNT() view returns (uint64)",
  "function topUpCount() view returns (uint256)",
  "function requestTopUp() returns (uint256 id)",
  "function getTopUpHandle(uint256 id) view returns (bytes32)",
  "function getTopUp(uint256 id) view returns (address sponsor, bool confirmed, bool funded, bool refunded)",
  "function confirmTopUp(uint256 id, bool success, bytes proof)",
  "function availableReserve() view returns (uint256)",
  "event TopUpRequested(uint256 indexed id, address indexed sponsor)",
  "event TopUpConfirmed(uint256 indexed id, address indexed sponsor, bool funded)",
];

const TOKEN_ABI = [
  "function faucet()",
  "function setOperator(address operator, uint48 until)",
  "function isOperator(address holder, address spender) view returns (bool)",
];

const ESCROW_INTERFACE = new Interface(ESCROW_ABI);
const ABI_CODER = AbiCoder.defaultAbiCoder();

function printUsage(stream = process.stdout) {
  stream.write(
    [
      "Usage:",
      "  node app/scripts/fund-match-treasury.mjs --confirm-testnet [options]",
      "",
      "Description:",
      "  Sponsors EphirumMatchEscrow treasury liquidity on Ethereum Sepolia (chainId 11155111)",
      "  in bounded 100 test-token (100_000_000 base unit) chunks using @zama-fhe/sdk Node relayer.",
      "",
      "Required CLI flag:",
      "  --confirm-testnet        Explicit confirmation required to run live Sepolia transactions",
      "",
      "Options:",
      `  --chunks <n>             Number of 100-token chunks to sponsor (default: ${DEFAULT_CHUNKS}, max: ${MAX_CHUNKS})`,
      `  --journal <path>         Journal JSON path (mode 0600, default: ${DEFAULT_JOURNAL_PATH})`,
      "  --resume                 Explicitly resume an existing journal after inspecting receipts/on-chain state",
      "  -h, --help               Show this help without reading environment variables or key files",
      "",
      "Required environment variables (read at runtime only):",
      "  SEPOLIA_RPC_URL          Sepolia HTTP(S) JSON-RPC URL (never printed; errors sanitized)",
      "  MATCH_ESCROW_ADDRESS     Deployed EphirumMatchEscrow contract address on Sepolia",
      "  MATCH_TOKEN_ADDRESS      Deployed EphirumTestToken address bound by escrow.token()",
      "  MATCH_SPONSOR_KEY_FILE   Path to mode-0600 JSON file {\"address\":\"0x...\",\"privateKey\":\"0x...\"}",
      "",
      "Journal & safety semantics:",
      "  - Without --resume, an existing journal file fails closed (no overwrite, no transactions).",
      "  - Each tx is persisted as 'planned' (with nonce) BEFORE broadcast, 'submitted' (with txHash)",
      "    immediately after send, and 'confirmed'/'reverted' after receipt verification.",
      "  - With --resume, already-confirmed faucet/top-up steps are never duplicated, submitted hashes",
      "    are reconciled against receipts, and mined TopUpRequested chunks can finish public decryption",
      "    + confirmTopUp. Any 'planned' action without a txHash or any reverted tx fails closed.",
      "  - Funds are only marked available after confirmTopUp succeeds on-chain, getTopUp(id) confirms",
      "    funded=true, and availableReserve() is read back from the contract.",
      "",
    ].join("\n"),
  );
}

function parseCliArgs(argv) {
  let help = false;
  let confirmTestnet = false;
  let resume = false;
  let chunks = DEFAULT_CHUNKS;
  let journalPath = DEFAULT_JOURNAL_PATH;

  const parseChunkCount = (raw) => {
    if (!/^\d+$/.test(raw)) {
      throw new Error(`Invalid --chunks value '${raw}': expected integer between 1 and ${MAX_CHUNKS}`);
    }
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_CHUNKS) {
      throw new Error(`Invalid --chunks value '${raw}': expected integer between 1 and ${MAX_CHUNKS}`);
    }
    return parsed;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--confirm-testnet") {
      confirmTestnet = true;
    } else if (arg === "--resume") {
      resume = true;
    } else if (arg === "--chunks") {
      if (i + 1 >= argv.length) throw new Error("Missing value for --chunks");
      chunks = parseChunkCount(argv[++i]);
    } else if (arg.startsWith("--chunks=")) {
      chunks = parseChunkCount(arg.slice("--chunks=".length));
    } else if (/^--chunks\d+$/.test(arg)) {
      chunks = parseChunkCount(arg.slice("--chunks".length));
    } else if (arg === "--journal") {
      if (i + 1 >= argv.length) throw new Error("Missing value for --journal");
      journalPath = argv[++i];
    } else if (arg.startsWith("--journal=")) {
      journalPath = arg.slice("--journal=".length);
    } else {
      throw new Error(`Unknown CLI option: ${arg}`);
    }
  }

  if (!journalPath || typeof journalPath !== "string" || !journalPath.trim()) {
    throw new Error("Invalid --journal path");
  }

  return {
    help,
    confirmTestnet,
    resume,
    chunks,
    journalPath: path.resolve(journalPath),
  };
}

function createErrorSanitizer(secretValues = []) {
  const secrets = secretValues.filter((value) => typeof value === "string" && value.length >= 8);
  return function sanitizeError(err) {
    if (!err) return "Unknown error";
    const obj = typeof err === "object" ? err : null;
    const code = typeof obj?.code === "string" ? obj.code : "";
    const reason = typeof obj?.reason === "string" ? obj.reason : "";
    const shortMessage = typeof obj?.shortMessage === "string" ? obj.shortMessage : "";
    const rawMessage = err instanceof Error ? err.message : String(err);

    let text = reason || shortMessage || rawMessage;
    for (const secret of secrets) {
      if (text.includes(secret)) {
        text = text.split(secret).join("[redacted]");
      }
      const noPrefix = secret.startsWith("0x") ? secret.slice(2) : null;
      if (noPrefix && noPrefix.length >= 16 && text.includes(noPrefix)) {
        text = text.split(noPrefix).join("[redacted]");
      }
    }

    text = text
      .replace(/https?:\/\/\S+/gi, "[redacted-url]")
      .replace(/wss?:\/\/\S+/gi, "[redacted-url]")
      .replace(/0x[0-9a-fA-F]{44,}/g, "[redacted-hex]")
      .replace(/\b[0-9a-fA-F]{64}\b/g, "[redacted-key]")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 220);

    if (code && !text.includes(code)) {
      return `${code}: ${text || "Operation failed"}`.slice(0, 240);
    }
    return text || "Operation failed";
  };
}

function parseAddressEnv(name) {
  const raw = process.env[name]?.trim();
  if (!raw || !isAddress(raw)) {
    throw new Error(`Missing or invalid ${name} (expected non-zero EVM address)`);
  }
  const checksummed = getAddress(raw);
  if (checksummed === ZeroAddress) {
    throw new Error(`${name} must not be the zero address`);
  }
  return checksummed;
}

function readRuntimeEnvironment() {
  const rpcUrl = process.env.SEPOLIA_RPC_URL?.trim();
  if (!rpcUrl) {
    throw new Error("Missing required environment variable SEPOLIA_RPC_URL");
  }
  let parsedRpc;
  try {
    parsedRpc = new URL(rpcUrl);
  } catch {
    throw new Error("Invalid SEPOLIA_RPC_URL format (expected HTTP(S) URL)");
  }
  if (parsedRpc.protocol !== "https:" && parsedRpc.protocol !== "http:") {
    throw new Error("SEPOLIA_RPC_URL must use http:// or https://");
  }

  const escrowAddress = parseAddressEnv("MATCH_ESCROW_ADDRESS");
  const tokenAddress = parseAddressEnv("MATCH_TOKEN_ADDRESS");
  if (escrowAddress === tokenAddress) {
    throw new Error("MATCH_ESCROW_ADDRESS and MATCH_TOKEN_ADDRESS must differ");
  }

  const keyFilePath = process.env.MATCH_SPONSOR_KEY_FILE?.trim();
  if (!keyFilePath) {
    throw new Error("Missing required environment variable MATCH_SPONSOR_KEY_FILE");
  }

  return {
    rpcUrl,
    escrowAddress,
    tokenAddress,
    keyFilePath: path.resolve(keyFilePath),
  };
}

function loadSponsorKeyFile(keyFilePath) {
  let stat;
  try {
    stat = lstatSync(keyFilePath);
  } catch {
    throw new Error("MATCH_SPONSOR_KEY_FILE does not exist or cannot be inspected");
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error("MATCH_SPONSOR_KEY_FILE must be a regular non-symlink file");
  }
  const mode = stat.mode & 0o777;
  if (mode !== 0o600) {
    throw new Error(
      `MATCH_SPONSOR_KEY_FILE must have permissions 0600 (found 0${mode.toString(8).padStart(3, "0")})`,
    );
  }
  if (typeof process.getuid === "function" && stat.uid !== process.getuid()) {
    throw new Error("MATCH_SPONSOR_KEY_FILE must be owned by the current user");
  }

  let parsed;
  try {
    parsed = JSON.parse(readFileSync(keyFilePath, "utf8"));
  } catch {
    throw new Error("MATCH_SPONSOR_KEY_FILE could not be parsed as JSON");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("MATCH_SPONSOR_KEY_FILE must contain a JSON object { address, privateKey }");
  }
  const { address, privateKey } = parsed;
  if (typeof address !== "string" || !isAddress(address)) {
    throw new Error("MATCH_SPONSOR_KEY_FILE contains an invalid address");
  }
  const expectedAddress = getAddress(address);
  if (expectedAddress === ZeroAddress) {
    throw new Error("MATCH_SPONSOR_KEY_FILE address must be non-zero");
  }
  if (typeof privateKey !== "string" || !PRIVATE_KEY_PATTERN.test(privateKey)) {
    throw new Error("MATCH_SPONSOR_KEY_FILE contains an invalid privateKey format");
  }

  const probeWallet = new Wallet(privateKey);
  if (getAddress(probeWallet.address) !== expectedAddress) {
    throw new Error("MATCH_SPONSOR_KEY_FILE address does not match privateKey");
  }

  return {
    address: expectedAddress,
    privateKey,
  };
}

function persistJournalAtomic(journalPath, state) {
  state.updatedAt = new Date().toISOString();
  const dir = path.dirname(journalPath);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const payload = `${JSON.stringify(state, null, 2)}\n`;
  const tempPath = `${journalPath}.${process.pid}.${Date.now()}.tmp`;
  try {
    writeFileSync(tempPath, payload, { flag: "wx", mode: 0o600 });
    renameSync(tempPath, journalPath);
    chmodSync(journalPath, 0o600);
  } catch (err) {
    try {
      if (existsSync(tempPath)) unlinkSync(tempPath);
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
}

function createInitialJournal(journalPath, params) {
  if (existsSync(journalPath)) {
    throw new Error(
      `Journal already exists at ${journalPath}. Refusing to run without --resume; inspect the journal first, pass --resume to continue safely, or provide a new --journal path.`,
    );
  }
  const dir = path.dirname(journalPath);
  mkdirSync(dir, { recursive: true, mode: 0o700 });

  const now = new Date().toISOString();
  const journal = {
    version: 1,
    chainId: Number(SEPOLIA_CHAIN_ID),
    escrowAddress: params.escrowAddress,
    tokenAddress: params.tokenAddress,
    authorityAddress: params.authorityAddress,
    sponsorAddress: params.sponsorAddress,
    topUpAmountBaseUnits: params.topUpAmount.toString(),
    chunks: params.chunks,
    status: "in_progress",
    createdAt: now,
    updatedAt: now,
    initialAvailableReserve: params.initialAvailableReserve.toString(),
    finalAvailableReserve: null,
    operatorGrant: null,
    chunkStates: Array.from({ length: params.chunks }, (_, idx) => ({
      index: idx + 1,
      faucet: null,
      requestTopUp: null,
      topUpId: null,
      handle: null,
      publicProof: null,
      confirmTopUp: null,
      onChainTopUp: null,
      availableReserveAfter: null,
      fundsAvailableConfirmed: false,
    })),
  };

  writeFileSync(journalPath, `${JSON.stringify(journal, null, 2)}\n`, {
    flag: "wx",
    mode: 0o600,
  });
  chmodSync(journalPath, 0o600);
  return journal;
}

function loadJournalForResume(journalPath, expected) {
  let stat;
  try {
    stat = lstatSync(journalPath);
  } catch {
    throw new Error(`--resume requested, but journal file does not exist at ${journalPath}`);
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error(`Journal path ${journalPath} must be a regular non-symlink file`);
  }

  let journal;
  try {
    journal = JSON.parse(readFileSync(journalPath, "utf8"));
  } catch {
    throw new Error(`Journal file at ${journalPath} is not valid JSON`);
  }

  if (!journal || typeof journal !== "object" || journal.version !== 1) {
    throw new Error("Unsupported or malformed journal schema");
  }
  if (Number(journal.chainId) !== Number(SEPOLIA_CHAIN_ID)) {
    throw new Error(`Journal chainId mismatch (expected ${SEPOLIA_CHAIN_ID})`);
  }
  if (
    !isAddress(journal.escrowAddress) ||
    getAddress(journal.escrowAddress) !== expected.escrowAddress
  ) {
    throw new Error("Journal escrowAddress does not match configured MATCH_ESCROW_ADDRESS");
  }
  if (
    !isAddress(journal.tokenAddress) ||
    getAddress(journal.tokenAddress) !== expected.tokenAddress
  ) {
    throw new Error("Journal tokenAddress does not match configured MATCH_TOKEN_ADDRESS");
  }
  if (
    !isAddress(journal.sponsorAddress) ||
    getAddress(journal.sponsorAddress) !== expected.sponsorAddress
  ) {
    throw new Error("Journal sponsorAddress does not match MATCH_SPONSOR_KEY_FILE");
  }
  if (
    !Number.isSafeInteger(journal.chunks) ||
    journal.chunks !== expected.chunks ||
    !Array.isArray(journal.chunkStates) ||
    journal.chunkStates.length !== expected.chunks
  ) {
    throw new Error(
      `Journal chunks (${String(journal.chunks)}) does not match CLI --chunks (${expected.chunks})`,
    );
  }
  if (journal.status === "failed") {
    throw new Error(
      `Journal at ${journalPath} is marked 'failed'. Inspect on-chain state before starting a fresh --journal.`,
    );
  }

  return journal;
}

function extractTopUpIdFromReceipt(receipt, escrowAddress, sponsorAddress) {
  const matches = [];
  for (const log of receipt.logs ?? []) {
    if (!log?.address || !isAddress(log.address)) continue;
    if (getAddress(log.address) !== escrowAddress) continue;
    let parsed;
    try {
      parsed = ESCROW_INTERFACE.parseLog({ topics: log.topics, data: log.data });
    } catch {
      continue;
    }
    if (!parsed || parsed.name !== "TopUpRequested") continue;
    const eventSponsor = getAddress(parsed.args.sponsor);
    if (eventSponsor !== sponsorAddress) continue;
    matches.push(BigInt(parsed.args.id));
  }

  if (matches.length !== 1) {
    throw new Error(
      `Expected exactly 1 escrow-bound TopUpRequested event for sponsor in receipt, found ${matches.length}`,
    );
  }
  if (matches[0] <= 0n) {
    throw new Error(`Derived invalid topUpId ${matches[0].toString()} from TopUpRequested event`);
  }
  return matches[0];
}

function extractTopUpConfirmedFromReceipt(receipt, escrowAddress, sponsorAddress, expectedId) {
  for (const log of receipt.logs ?? []) {
    if (!log?.address || !isAddress(log.address)) continue;
    if (getAddress(log.address) !== escrowAddress) continue;
    let parsed;
    try {
      parsed = ESCROW_INTERFACE.parseLog({ topics: log.topics, data: log.data });
    } catch {
      continue;
    }
    if (!parsed || parsed.name !== "TopUpConfirmed") continue;
    if (
      BigInt(parsed.args.id) === expectedId &&
      getAddress(parsed.args.sponsor) === sponsorAddress
    ) {
      return { id: expectedId.toString(), funded: Boolean(parsed.args.funded) };
    }
  }
  return null;
}

async function retryRead(fn, label, sanitizeError, { maxAttempts = 4, delaysMs = [1500, 3000, 5000] } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts) break;
      const waitMs = delaysMs[Math.min(attempt - 1, delaysMs.length - 1)];
      console.error(
        `[retry] ${label} attempt ${attempt}/${maxAttempts} failed (${sanitizeError(err)}); retrying in ${waitMs}ms...`,
      );
      await delay(waitMs);
    }
  }
  throw new Error(`${label} failed after ${maxAttempts} attempts: ${sanitizeError(lastError)}`);
}

async function retryPublicDecrypt(sdk, handle, sanitizeError) {
  const delaysMs = [3000, 5000, 8000, 12000, 15000];
  const maxAttempts = delaysMs.length + 1;
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await sdk.decryption.decryptPublicValues([handle], {
        timeout: RELAYER_TIMEOUT_MS,
      });
      return result;
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts) break;
      const waitMs = delaysMs[attempt - 1];
      console.error(
        `[retry] public decrypt for handle ${handle} attempt ${attempt}/${maxAttempts} failed (${sanitizeError(err)}); retrying in ${waitMs}ms...`,
      );
      await delay(waitMs);
    }
  }
  throw new Error(
    `Public decryption proof failed after ${maxAttempts} attempts: ${sanitizeError(lastError)}`,
  );
}

function parsePublicDecryptBoolean(result, handle) {
  if (!result || typeof result !== "object") {
    throw new Error("Public decryption returned an empty result");
  }
  const clearValues = result.clearValues;
  if (!clearValues || typeof clearValues !== "object") {
    throw new Error("Public decryption result missing clearValues");
  }

  let rawValue;
  if (Object.prototype.hasOwnProperty.call(clearValues, handle)) {
    rawValue = clearValues[handle];
  } else {
    const lowerTarget = handle.toLowerCase();
    const matchingEntries = Object.entries(clearValues).filter(
      ([key]) => key.toLowerCase() === lowerTarget,
    );
    if (matchingEntries.length !== 1) {
      throw new Error("Public decryption result did not return a clear value for the requested handle");
    }
    rawValue = matchingEntries[0][1];
  }

  if (typeof rawValue !== "boolean") {
    throw new Error(`Expected boolean clear value for top-up handle, got ${typeof rawValue}`);
  }

  const decryptionProof = result.decryptionProof;
  if (typeof decryptionProof !== "string" || !NON_EMPTY_HEX_BYTES_PATTERN.test(decryptionProof)) {
    throw new Error("Public decryption result missing valid decryptionProof bytes");
  }

  if (typeof result.abiEncodedClearValues === "string" && result.abiEncodedClearValues !== "0x") {
    const expectedEncoded = ABI_CODER.encode(["bool"], [rawValue]).toLowerCase();
    if (result.abiEncodedClearValues.toLowerCase() !== expectedEncoded) {
      throw new Error("Public decryption abiEncodedClearValues does not match decoded boolean");
    }
  }

  return {
    success: rawValue,
    decryptionProof,
  };
}

async function reconcileTxRecord(record, label, provider, persist, sanitizeError) {
  if (!record) return null;

  if (record.status === "confirmed") {
    return null;
  }

  if (record.status === "planned") {
    throw new Error(
      `Fail-closed on incomplete '${label}' (status='planned', nonce=${String(record.nonce)}, no txHash). Inspect sponsor nonce/history on Sepolia before starting a fresh --journal; never blindly resubmit.`,
    );
  }

  if (record.status === "reverted") {
    throw new Error(
      `Fail-closed on reverted '${label}' (txHash=${String(record.txHash)}, block=${String(record.blockNumber)}). Investigate before starting a fresh --journal.`,
    );
  }

  if (record.status !== "submitted" || typeof record.txHash !== "string" || !BYTES32_HEX_PATTERN.test(record.txHash)) {
    throw new Error(`Fail-closed on unrecognized '${label}' journal state`);
  }

  let receipt = await retryRead(
    () => provider.getTransactionReceipt(record.txHash),
    `getTransactionReceipt(${label})`,
    sanitizeError,
  );

  if (!receipt) {
    const pendingTx = await retryRead(
      () => provider.getTransaction(record.txHash),
      `getTransaction(${label})`,
      sanitizeError,
    );
    if (!pendingTx) {
      throw new Error(
        `Fail-closed: stored txHash ${record.txHash} for '${label}' has no receipt and is not visible in mempool. Verify on-chain before any retry.`,
      );
    }
    console.log(`[resume] Waiting for pending ${label} tx ${record.txHash}...`);
    receipt = await provider.waitForTransaction(record.txHash, 1, TX_WAIT_TIMEOUT_MS);
    if (!receipt) {
      throw new Error(
        `Fail-closed: timed out waiting for ${label} tx ${record.txHash}. Re-run with --resume once mined.`,
      );
    }
  }

  record.blockNumber = receipt.blockNumber;
  record.receiptStatus = receipt.status;
  record.updatedAt = new Date().toISOString();

  if (receipt.status !== 1) {
    record.status = "reverted";
    persist();
    throw new Error(
      `Fail-closed: ${label} tx ${record.txHash} reverted in block ${receipt.blockNumber}`,
    );
  }

  record.status = "confirmed";
  record.confirmedAt = record.updatedAt;
  persist();
  console.log(
    `[resume] Confirmed ${label}: txHash=${record.txHash} block=${receipt.blockNumber} status=${receipt.status}`,
  );
  return receipt;
}

async function sendTrackedTransaction({
  label,
  action,
  extraFields = {},
  setRecord,
  persist,
  wallet,
  sendFn,
  sanitizeError,
}) {
  const nonce = await retryRead(
    () => wallet.getNonce("pending"),
    `getNonce(${label})`,
    sanitizeError,
  );

  const now = new Date().toISOString();
  const record = {
    action,
    status: "planned",
    nonce,
    ...extraFields,
    txHash: null,
    blockNumber: null,
    receiptStatus: null,
    plannedAt: now,
    submittedAt: null,
    confirmedAt: null,
    updatedAt: now,
  };
  setRecord(record);
  persist();

  let tx;
  try {
    tx = await sendFn(nonce);
  } catch (err) {
    throw new Error(`${label} sendTransaction failed (journal kept fail-closed at nonce ${nonce}): ${sanitizeError(err)}`);
  }

  record.txHash = tx.hash;
  record.status = "submitted";
  record.submittedAt = new Date().toISOString();
  record.updatedAt = record.submittedAt;
  persist();
  console.log(`[tx] Submitted ${label}: txHash=${tx.hash} nonce=${nonce}`);

  let receipt;
  try {
    receipt = await tx.wait(1, TX_WAIT_TIMEOUT_MS);
  } catch (err) {
    throw new Error(
      `${label} wait failed for txHash=${tx.hash} (re-run with --resume once mined): ${sanitizeError(err)}`,
    );
  }

  if (!receipt) {
    throw new Error(
      `${label} receipt unavailable for txHash=${tx.hash} (re-run with --resume once mined)`,
    );
  }

  record.blockNumber = receipt.blockNumber;
  record.receiptStatus = receipt.status;
  record.updatedAt = new Date().toISOString();

  if (receipt.status !== 1) {
    record.status = "reverted";
    persist();
    throw new Error(`${label} reverted in block ${receipt.blockNumber} (txHash=${tx.hash})`);
  }

  record.status = "confirmed";
  record.confirmedAt = record.updatedAt;
  persist();
  console.log(
    `[tx] Confirmed ${label}: txHash=${tx.hash} block=${receipt.blockNumber} status=${receipt.status}`,
  );
  return { record, receipt };
}

async function run() {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.help) {
    printUsage(process.stdout);
    return;
  }

  if (!cli.confirmTestnet) {
    printUsage(process.stderr);
    throw new Error("Missing required --confirm-testnet flag. Refusing to perform testnet operations.");
  }

  const env = readRuntimeEnvironment();
  const sponsorKey = loadSponsorKeyFile(env.keyFilePath);
  const sanitizeError = createErrorSanitizer([env.rpcUrl, sponsorKey.privateKey]);

  const provider = new JsonRpcProvider(env.rpcUrl, undefined, { staticNetwork: false });
  let sdk = null;

  try {
    const network = await retryRead(
      () => provider.getNetwork(),
      "provider.getNetwork",
      sanitizeError,
    );
    if (network.chainId !== SEPOLIA_CHAIN_ID) {
      throw new Error(
        `Refusing non-Sepolia RPC (chainId=${network.chainId.toString()}, expected ${SEPOLIA_CHAIN_ID.toString()})`,
      );
    }

    const [escrowCode, tokenCode] = await retryRead(
      () => Promise.all([provider.getCode(env.escrowAddress), provider.getCode(env.tokenAddress)]),
      "provider.getCode",
      sanitizeError,
    );
    if (!escrowCode || escrowCode === "0x") {
      throw new Error(`MATCH_ESCROW_ADDRESS (${env.escrowAddress}) has no deployed contract code`);
    }
    if (!tokenCode || tokenCode === "0x") {
      throw new Error(`MATCH_TOKEN_ADDRESS (${env.tokenAddress}) has no deployed contract code`);
    }

    const wallet = new Wallet(sponsorKey.privateKey, provider);
    const sponsorAddress = getAddress(wallet.address);
    if (sponsorAddress !== sponsorKey.address) {
      throw new Error("Sponsor wallet address verification failed");
    }

    const escrowRead = new Contract(env.escrowAddress, ESCROW_ABI, provider);
    const escrowWrite = new Contract(env.escrowAddress, ESCROW_ABI, wallet);
    const tokenRead = new Contract(env.tokenAddress, TOKEN_ABI, provider);
    const tokenWrite = new Contract(env.tokenAddress, TOKEN_ABI, wallet);

    const [rawToken, rawAuthority, topUpAmount, initialTopUpCount, initialAvailableReserve, ethBalance] =
      await retryRead(
        () =>
          Promise.all([
            escrowRead.token(),
            escrowRead.authority(),
            escrowRead.TOPUP_AMOUNT(),
            escrowRead.topUpCount(),
            escrowRead.availableReserve(),
            provider.getBalance(sponsorAddress),
          ]),
        "preflight contract reads",
        sanitizeError,
      );

    const boundToken = getAddress(rawToken);
    if (boundToken !== env.tokenAddress) {
      throw new Error(
        `Escrow immutable token() (${boundToken}) does not match configured MATCH_TOKEN_ADDRESS (${env.tokenAddress})`,
      );
    }
    const authorityAddress = getAddress(rawAuthority);
    if (authorityAddress === ZeroAddress) {
      throw new Error("Escrow authority() is the zero address");
    }
    if (BigInt(topUpAmount) !== EXPECTED_TOPUP_AMOUNT) {
      throw new Error(
        `Unexpected escrow TOPUP_AMOUNT (${BigInt(topUpAmount).toString()}, expected ${EXPECTED_TOPUP_AMOUNT.toString()})`,
      );
    }

    const journal = cli.resume
      ? loadJournalForResume(cli.journalPath, {
          escrowAddress: env.escrowAddress,
          tokenAddress: env.tokenAddress,
          sponsorAddress,
          chunks: cli.chunks,
        })
      : createInitialJournal(cli.journalPath, {
          escrowAddress: env.escrowAddress,
          tokenAddress: env.tokenAddress,
          authorityAddress,
          sponsorAddress,
          topUpAmount: BigInt(topUpAmount),
          chunks: cli.chunks,
          initialAvailableReserve: BigInt(initialAvailableReserve),
        });

    const persist = () => persistJournalAtomic(cli.journalPath, journal);

    if (journal.status === "completed") {
      const currentReserve = await retryRead(
        () => escrowRead.availableReserve(),
        "availableReserve",
        sanitizeError,
      );
      console.log(
        JSON.stringify(
          {
            status: "already_completed",
            chainId: Number(SEPOLIA_CHAIN_ID),
            escrowAddress: env.escrowAddress,
            tokenAddress: env.tokenAddress,
            sponsorAddress,
            chunks: journal.chunks,
            availableReserve: BigInt(currentReserve).toString(),
            journalPath: cli.journalPath,
          },
          null,
          2,
        ),
      );
      return;
    }

    if (BigInt(ethBalance) === 0n) {
      throw new Error(`Sponsor account ${sponsorAddress} has 0 Sepolia ETH for gas`);
    }

    if (cli.resume) {
      // Reconcile any in-flight transactions in strict order before sending anything new.
      await reconcileTxRecord(journal.operatorGrant, "setOperator", provider, persist, sanitizeError);

      for (const chunk of journal.chunkStates) {
        await reconcileTxRecord(
          chunk.faucet,
          `chunk ${chunk.index} faucet`,
          provider,
          persist,
          sanitizeError,
        );

        const reqReceipt = await reconcileTxRecord(
          chunk.requestTopUp,
          `chunk ${chunk.index} requestTopUp`,
          provider,
          persist,
          sanitizeError,
        );

        if (chunk.requestTopUp?.status === "confirmed" && !chunk.topUpId) {
          const receiptForId =
            reqReceipt ??
            (await retryRead(
              () => provider.getTransactionReceipt(chunk.requestTopUp.txHash),
              `getTransactionReceipt(chunk ${chunk.index} requestTopUp)`,
              sanitizeError,
            ));
          if (!receiptForId || receiptForId.status !== 1) {
            throw new Error(
              `Fail-closed: cannot recover TopUpRequested receipt for chunk ${chunk.index} (${chunk.requestTopUp.txHash})`,
            );
          }
          const derivedId = extractTopUpIdFromReceipt(
            receiptForId,
            env.escrowAddress,
            sponsorAddress,
          );
          const onChainCheck = await retryRead(
            () => escrowRead.getTopUp(derivedId),
            `getTopUp(${derivedId.toString()})`,
            sanitizeError,
          );
          if (getAddress(onChainCheck.sponsor) !== sponsorAddress) {
            throw new Error(
              `On-chain sponsor mismatch for recovered topUpId ${derivedId.toString()}`,
            );
          }
          chunk.topUpId = derivedId.toString();
          persist();
        }

        await reconcileTxRecord(
          chunk.confirmTopUp,
          `chunk ${chunk.index} confirmTopUp`,
          provider,
          persist,
          sanitizeError,
        );
      }
    }

    const sepoliaChain = Object.freeze({
      ...sepolia,
      network: env.rpcUrl,
    });
    const silentLogger = {
      error() {},
      warn() {},
      info() {},
      debug() {},
    };
    sdk = new ZamaSDK(
      createConfig({
        signer: wallet,
        chains: [sepoliaChain],
        relayers: {
          [sepolia.id]: node({ timeout: RELAYER_TIMEOUT_MS }),
        },
        storage: new MemoryStorage(),
        permitStorage: new MemoryStorage(),
        clearCredentialsOnWalletChange: true,
        telemetry: "off",
        logger: silentLogger,
      }),
    );

    console.log(
      `[init] Sepolia (${SEPOLIA_CHAIN_ID.toString()}) escrow=${env.escrowAddress} token=${env.tokenAddress} authority=${authorityAddress} sponsor=${sponsorAddress} chunks=${cli.chunks} initialTopUpCount=${BigInt(initialTopUpCount).toString()} initialAvailableReserve=${BigInt(initialAvailableReserve).toString()}`,
    );

    const ensureOperatorGrantedOnce = async () => {
      if (journal.operatorGrant?.status === "confirmed") {
        const isStillOperator = await retryRead(
          () => tokenRead.isOperator(sponsorAddress, env.escrowAddress),
          "token.isOperator",
          sanitizeError,
        );
        if (isStillOperator) {
          const latestBlock = await retryRead(
            () => provider.getBlock("latest"),
            "provider.getBlock(latest)",
            sanitizeError,
          );
          const remaining =
            latestBlock && typeof journal.operatorGrant.until === "number"
              ? journal.operatorGrant.until - Number(latestBlock.timestamp)
              : 0;
          if (remaining > OPERATOR_SAFETY_MARGIN_SECONDS) {
            return;
          }
        }
        throw new Error(
          "Previously recorded 1h operator grant is expired or no longer active on-chain. Start a fresh --journal for remaining chunks.",
        );
      }

      const latestBlock = await retryRead(
        () => provider.getBlock("latest"),
        "provider.getBlock(latest)",
        sanitizeError,
      );
      if (!latestBlock) {
        throw new Error("Unable to fetch latest Sepolia block timestamp for setOperator");
      }
      const untilBigInt = BigInt(latestBlock.timestamp) + BigInt(OPERATOR_WINDOW_SECONDS);
      if (untilBigInt > MAX_UINT48) {
        throw new Error("Computed setOperator expiry exceeds uint48");
      }
      const until = Number(untilBigInt);

      await sendTrackedTransaction({
        label: "token.setOperator(1h)",
        action: "setOperator",
        extraFields: { operator: env.escrowAddress, until },
        setRecord: (rec) => {
          journal.operatorGrant = rec;
        },
        persist,
        wallet,
        sendFn: (nonce) => tokenWrite.setOperator(env.escrowAddress, until, { nonce }),
        sanitizeError,
      });
    };

    for (const chunk of journal.chunkStates) {
      if (chunk.fundsAvailableConfirmed) {
        console.log(
          `[chunk ${chunk.index}/${cli.chunks}] Already confirmed funded on-chain (topUpId=${chunk.topUpId}); skipping.`,
        );
        continue;
      }

      // Step 1: Bounded 100-token faucet call (skip if already confirmed on resume).
      if (!chunk.faucet || chunk.faucet.status !== "confirmed") {
        await sendTrackedTransaction({
          label: `chunk ${chunk.index} token.faucet`,
          action: "faucet",
          extraFields: { chunkIndex: chunk.index, amountBaseUnits: EXPECTED_TOPUP_AMOUNT.toString() },
          setRecord: (rec) => {
            chunk.faucet = rec;
          },
          persist,
          wallet,
          sendFn: (nonce) => tokenWrite.faucet({ nonce }),
          sanitizeError,
        });
      }

      // Step 2: Grant operator once (1h) before the first pending requestTopUp.
      if (!chunk.requestTopUp || chunk.requestTopUp.status !== "confirmed") {
        await ensureOperatorGrantedOnce();

        // Step 3: Request 100-token top-up from sponsor to escrow.
        const { receipt } = await sendTrackedTransaction({
          label: `chunk ${chunk.index} escrow.requestTopUp`,
          action: "requestTopUp",
          extraFields: { chunkIndex: chunk.index, amountBaseUnits: EXPECTED_TOPUP_AMOUNT.toString() },
          setRecord: (rec) => {
            chunk.requestTopUp = rec;
          },
          persist,
          wallet,
          sendFn: (nonce) => escrowWrite.requestTopUp({ nonce }),
          sanitizeError,
        });

        const topUpId = extractTopUpIdFromReceipt(receipt, env.escrowAddress, sponsorAddress);
        chunk.topUpId = topUpId.toString();
        persist();
        console.log(
          `[chunk ${chunk.index}/${cli.chunks}] Derived topUpId=${chunk.topUpId} from escrow TopUpRequested event.`,
        );
      }

      if (!chunk.topUpId) {
        throw new Error(`Missing topUpId for chunk ${chunk.index}`);
      }
      const topUpIdBigInt = BigInt(chunk.topUpId);

      // Step 4: Inspect on-chain top-up state before requesting proof or sending confirmTopUp.
      const beforeConfirm = await retryRead(
        () => escrowRead.getTopUp(topUpIdBigInt),
        `getTopUp(${chunk.topUpId})`,
        sanitizeError,
      );
      if (getAddress(beforeConfirm.sponsor) !== sponsorAddress) {
        throw new Error(`On-chain sponsor mismatch for topUpId ${chunk.topUpId}`);
      }

      if (!beforeConfirm.confirmed) {
        const handle = await retryRead(
          () => escrowRead.getTopUpHandle(topUpIdBigInt),
          `getTopUpHandle(${chunk.topUpId})`,
          sanitizeError,
        );
        if (typeof handle !== "string" || !BYTES32_HEX_PATTERN.test(handle) || handle === ZeroHash) {
          throw new Error(`Invalid fundingSuccess handle returned for topUpId ${chunk.topUpId}`);
        }
        chunk.handle = handle;
        persist();

        console.log(
          `[chunk ${chunk.index}/${cli.chunks}] Fetching public decryption proof for topUpId=${chunk.topUpId} handle=${handle}...`,
        );
        const decryptResult = await retryPublicDecrypt(sdk, handle, sanitizeError);
        const { success, decryptionProof } = parsePublicDecryptBoolean(decryptResult, handle);
        chunk.publicProof = {
          handle,
          success,
          proofBytes: (decryptionProof.length - 2) / 2,
          fetchedAt: new Date().toISOString(),
        };
        persist();

        // Step 5: Submit on-chain confirmation with KMS proof.
        const { receipt: confirmReceipt } = await sendTrackedTransaction({
          label: `chunk ${chunk.index} escrow.confirmTopUp(${chunk.topUpId})`,
          action: "confirmTopUp",
          extraFields: { chunkIndex: chunk.index, topUpId: chunk.topUpId, provedSuccess: success },
          setRecord: (rec) => {
            chunk.confirmTopUp = rec;
          },
          persist,
          wallet,
          sendFn: (nonce) =>
            escrowWrite.confirmTopUp(topUpIdBigInt, success, decryptionProof, { nonce }),
          sanitizeError,
        });

        const confirmedEvent = extractTopUpConfirmedFromReceipt(
          confirmReceipt,
          env.escrowAddress,
          sponsorAddress,
          topUpIdBigInt,
        );
        if (confirmedEvent) {
          chunk.confirmTopUp.eventFunded = confirmedEvent.funded;
          persist();
        }
      }

      // Step 6: Validate actual on-chain confirmation & read availableReserve before marking funded.
      const afterConfirm = await retryRead(
        () => escrowRead.getTopUp(topUpIdBigInt),
        `post-confirm getTopUp(${chunk.topUpId})`,
        sanitizeError,
      );
      const reserveAfter = await retryRead(
        () => escrowRead.availableReserve(),
        `post-confirm availableReserve(chunk ${chunk.index})`,
        sanitizeError,
      );

      chunk.onChainTopUp = {
        sponsor: getAddress(afterConfirm.sponsor),
        confirmed: Boolean(afterConfirm.confirmed),
        funded: Boolean(afterConfirm.funded),
        refunded: Boolean(afterConfirm.refunded),
      };
      chunk.availableReserveAfter = BigInt(reserveAfter).toString();

      if (chunk.onChainTopUp.sponsor !== sponsorAddress || !chunk.onChainTopUp.confirmed) {
        journal.status = "failed";
        persist();
        throw new Error(
          `Top-up ${chunk.topUpId} is not confirmed on-chain after confirmTopUp; funds NOT marked available.`,
        );
      }

      if (!chunk.onChainTopUp.funded) {
        chunk.fundsAvailableConfirmed = false;
        journal.status = "failed";
        persist();
        throw new Error(
          `Top-up ${chunk.topUpId} confirmed on-chain with funded=false (actual receipt < TOPUP_AMOUNT). Funds NOT marked available; inspect balance/operator and consider refundFailedTopUp(${chunk.topUpId}).`,
        );
      }

      chunk.fundsAvailableConfirmed = true;
      persist();
      console.log(
        `[chunk ${chunk.index}/${cli.chunks}] Confirmed funded on-chain: topUpId=${chunk.topUpId} availableReserve=${chunk.availableReserveAfter}`,
      );
    }

    const [finalAvailableReserve, finalTopUpCount] = await retryRead(
      () => Promise.all([escrowRead.availableReserve(), escrowRead.topUpCount()]),
      "final contract reads",
      sanitizeError,
    );
    journal.finalAvailableReserve = BigInt(finalAvailableReserve).toString();
    journal.status = "completed";
    persist();

    const summary = {
      status: "completed",
      chainId: Number(SEPOLIA_CHAIN_ID),
      escrowAddress: env.escrowAddress,
      tokenAddress: env.tokenAddress,
      authorityAddress,
      sponsorAddress,
      chunksCompleted: journal.chunkStates.filter((c) => c.fundsAvailableConfirmed).length,
      totalChunks: journal.chunks,
      topUpAmountBaseUnits: EXPECTED_TOPUP_AMOUNT.toString(),
      initialAvailableReserve: journal.initialAvailableReserve,
      finalAvailableReserve: journal.finalAvailableReserve,
      finalTopUpCount: BigInt(finalTopUpCount).toString(),
      operatorGrant: journal.operatorGrant
        ? {
            txHash: journal.operatorGrant.txHash,
            blockNumber: journal.operatorGrant.blockNumber,
            receiptStatus: journal.operatorGrant.receiptStatus,
            until: journal.operatorGrant.until,
          }
        : null,
      chunks: journal.chunkStates.map((c) => ({
        index: c.index,
        topUpId: c.topUpId,
        handle: c.handle,
        faucetTx: c.faucet
          ? {
              txHash: c.faucet.txHash,
              blockNumber: c.faucet.blockNumber,
              receiptStatus: c.faucet.receiptStatus,
            }
          : null,
        requestTopUpTx: c.requestTopUp
          ? {
              txHash: c.requestTopUp.txHash,
              blockNumber: c.requestTopUp.blockNumber,
              receiptStatus: c.requestTopUp.receiptStatus,
            }
          : null,
        confirmTopUpTx: c.confirmTopUp
          ? {
              txHash: c.confirmTopUp.txHash,
              blockNumber: c.confirmTopUp.blockNumber,
              receiptStatus: c.confirmTopUp.receiptStatus,
            }
          : null,
        funded: Boolean(c.onChainTopUp?.funded),
        fundsAvailableConfirmed: c.fundsAvailableConfirmed,
        availableReserveAfter: c.availableReserveAfter,
      })),
      journalPath: cli.journalPath,
    };

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    if (sdk) {
      try {
        sdk.dispose();
      } catch {
        // ignore disposal failure
      }
    }
    try {
      provider.destroy();
    } catch {
      // ignore provider destroy failure
    }
  }
}

run().catch((err) => {
  const sanitize = createErrorSanitizer([process.env.SEPOLIA_RPC_URL ?? ""]);
  console.error(`Error: ${sanitize(err)}`);
  process.exitCode = 1;
});
