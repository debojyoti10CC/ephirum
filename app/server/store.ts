import { randomBytes } from "node:crypto";
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import { dirname, resolve } from "node:path";

export type EntryLifecycleStatus =
  | "queued"
  | "starting"
  | "started"
  | "cancelling"
  | "cancelled"
  | "finished"
  | "recovery";

export type SettlementStatus = "pending" | "confirmed" | "failed";

export interface PersistedSettlementResult {
  first: number;
  last: number;
  amount: number;
  settlement: SettlementStatus;
  txHash?: string;
  attempts: number;
  lastError?: string;
  nextRetryAt?: number;
}

export interface PersistedEntryRecord {
  entryId: string;
  /** Canonical lowercased EVM address. */
  wallet: string;
  roomId: string;
  mode: "play" | "friends";
  mapId: number;
  slot?: number;
  status: EntryLifecycleStatus;
  createdAt: number;
  updatedAt: number;
  startTxHash?: string;
  cancelTxHash?: string;
  result?: PersistedSettlementResult;
  recoveryReason?: string;
}

interface PersistedStateFile {
  version: 1;
  entries: Record<string, PersistedEntryRecord>;
}

const ACTIVE_STATUSES = new Set<EntryLifecycleStatus>(["queued", "starting", "started", "cancelling"]);

function cloneRecord(record: PersistedEntryRecord): PersistedEntryRecord {
  return {
    ...record,
    ...(record.result ? { result: { ...record.result } } : {}),
  };
}

function validatePersistedFile(raw: unknown): PersistedStateFile {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("Persisted match store is not a valid JSON object");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) {
    throw new Error(`Unsupported match store schema version: ${String(obj.version)}`);
  }
  if (typeof obj.entries !== "object" || obj.entries === null || Array.isArray(obj.entries)) {
    throw new Error("Persisted match store has invalid entries map");
  }
  const entries: Record<string, PersistedEntryRecord> = {};
  for (const [key, value] of Object.entries(obj.entries as Record<string, unknown>)) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error(`Corrupted entry record for ${key}`);
    }
    const rec = value as Partial<PersistedEntryRecord>;
    if (
      typeof rec.entryId !== "string" ||
      typeof rec.wallet !== "string" ||
      typeof rec.roomId !== "string" ||
      (rec.mode !== "play" && rec.mode !== "friends") ||
      typeof rec.mapId !== "number" ||
      typeof rec.status !== "string" ||
      typeof rec.createdAt !== "number" ||
      typeof rec.updatedAt !== "number"
    ) {
      throw new Error(`Incomplete entry record for ${key}`);
    }
    entries[key] = cloneRecord(rec as PersistedEntryRecord);
  }
  return { version: 1, entries };
}

/**
 * Atomic, fsynced JSON store for admitted entries, match lifecycles, and settlement retries.
 * Verifies writable storage on boot and fails closed if persistence is unavailable.
 */
export class PersistentMatchStore {
  readonly filePath: string;
  private state!: PersistedStateFile;
  private closed = false;
  private readonly lockPath: string;
  private readonly lockToken = `${process.pid}:${randomBytes(16).toString("hex")}`;
  private lockFd: number | null = null;

  constructor(filePath: string) {
    if (!filePath || !filePath.trim()) {
      throw new Error("MATCH_DATABASE_PATH is required for durable match persistence");
    }
    this.filePath = resolve(filePath.trim());
    const dir = dirname(this.filePath);
    mkdirSync(dir, { recursive: true });
    this.lockPath = `${this.filePath}.lock`;
    try {
      this.lockFd = openSync(this.lockPath, "wx", 0o600);
      writeSync(this.lockFd, this.lockToken);
      fsyncSync(this.lockFd);
    } catch (error) {
      if (this.lockFd !== null) this.close();
      throw new Error("Match database is locked or unwritable. Run one service; remove a stale .lock only after verifying the previous process has stopped.");
    }
    try {
    if (existsSync(this.filePath)) {
      const stats = statSync(this.filePath);
      if (stats.isDirectory()) {
        throw new Error("Match database path points to a directory, expected a file");
      }
      const text = readFileSync(this.filePath, "utf8");
      const parsed: unknown = JSON.parse(text);
      this.state = validatePersistedFile(parsed);
    } else {
      this.state = { version: 1, entries: {} };
    }

    // Prove storage is writable before the service accepts any traffic.
    this.flush();
    } catch (error) { this.close(); throw error; }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.lockFd !== null) {
      closeSync(this.lockFd);
      this.lockFd = null;
      if (existsSync(this.lockPath) && readFileSync(this.lockPath, "utf8") === this.lockToken) unlinkSync(this.lockPath);
    }
  }

  private flush(): void {
    if (this.closed) throw new Error("Match database has been closed");
    const tmpPath = `${this.filePath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
    const payload = JSON.stringify(this.state, null, 2);
    let fd: number | null = null;
    try {
      fd = openSync(tmpPath, "w", 0o600);
      writeSync(fd, payload, 0, "utf8");
      fsyncSync(fd);
      closeSync(fd);
      fd = null;
      renameSync(tmpPath, this.filePath);
      const dirFd = openSync(dirname(this.filePath), "r");
      try { fsyncSync(dirFd); } finally { closeSync(dirFd); }
    } catch (err) {
      if (fd !== null) {
        try {
          closeSync(fd);
        } catch {
          /* ignore close error during cleanup */
        }
      }
      try {
        if (existsSync(tmpPath)) unlinkSync(tmpPath);
      } catch {
        /* ignore cleanup error */
      }
      throw new Error(`Failed to persist match state atomically: ${err instanceof Error ? err.message : "disk error"}`);
    }
  }

  hasEntry(entryId: string): boolean {
    return Object.prototype.hasOwnProperty.call(this.state.entries, entryId);
  }

  getEntry(entryId: string): PersistedEntryRecord | undefined {
    const rec = this.state.entries[entryId];
    return rec ? cloneRecord(rec) : undefined;
  }

  allEntries(): PersistedEntryRecord[] {
    return Object.values(this.state.entries).map(cloneRecord);
  }

  activeEntryForWallet(wallet: string): PersistedEntryRecord | undefined {
    const lower = wallet.toLowerCase();
    for (const rec of Object.values(this.state.entries)) {
      if (rec.wallet === lower && ACTIVE_STATUSES.has(rec.status)) {
        return cloneRecord(rec);
      }
    }
    return undefined;
  }

  latestEntryForWallet(wallet: string): PersistedEntryRecord | undefined {
    const lower = wallet.toLowerCase();
    let best: PersistedEntryRecord | undefined;
    for (const rec of Object.values(this.state.entries)) {
      if (rec.wallet !== lower) continue;
      if (!best || rec.updatedAt > best.updatedAt || (rec.updatedAt === best.updatedAt && rec.createdAt > best.createdAt)) {
        best = rec;
      }
    }
    return best ? cloneRecord(best) : undefined;
  }

  upsertEntry(record: PersistedEntryRecord): void {
    this.state.entries[record.entryId] = cloneRecord({
      ...record,
      wallet: record.wallet.toLowerCase(),
    });
    this.flush();
  }

  mutateEntry(entryId: string, mutator: (record: PersistedEntryRecord) => void): PersistedEntryRecord {
    const existing = this.state.entries[entryId];
    if (!existing) {
      throw new Error(`Unknown persisted entry ${entryId}`);
    }
    const copy = cloneRecord(existing);
    mutator(copy);
    copy.wallet = copy.wallet.toLowerCase();
    this.state.entries[entryId] = copy;
    this.flush();
    return cloneRecord(copy);
  }
}
