import type { Arena, Broadcast, MatchClock, OfflineArenaEngine, Vision } from "../src/game/practice-rules.ts";
import type { MatchState } from "../src/lib/match/remote-engine.ts";
import type { EscrowAdapter, EscrowEntry, EscrowIdentity } from "../server/escrow.ts";

export type { Arena, Broadcast, MatchClock, Vision, MatchState, EscrowAdapter, EscrowEntry, EscrowIdentity };

export type RevealedWorld = ReturnType<OfflineArenaEngine["revealWorld"]>;

export interface AppwriteRequest {
  readonly method?: string;
  readonly path?: string;
  readonly url?: string;
  readonly headers?: Record<string, string | string[] | undefined>;
  readonly bodyText?: string;
  readonly bodyRaw?: string;
  readonly body?: unknown;
  readonly bodyJson?: unknown;
}

export interface AppwriteResponse {
  json(data: unknown, statusCode?: number, headers?: Record<string, string>): unknown;
  text(body: string, statusCode?: number, headers?: Record<string, string>): unknown;
  empty?(): unknown;
}

export interface AppwriteContext {
  readonly req: AppwriteRequest;
  readonly res: AppwriteResponse;
  readonly log?: (message: string) => void;
  readonly error?: (message: string) => void;
}

export interface AppwriteEnvConfig {
  readonly appwriteEndpoint: string;
  readonly appwriteProjectId: string;
  readonly databaseId: string;
  readonly workerFunctionId: string;
  readonly rpcUrl: string;
  readonly escrowAddress: string;
  readonly tokenAddress: string;
  readonly authorityPrivateKey: string;
  readonly allowedOrigin: string;
  readonly sessionSecret: string;
}

export type CollectionName =
  | "auth_challenges"
  | "entries"
  | "rooms"
  | "snapshots"
  | "actions"
  | "locks";

export type EntryLifecycleStatus =
  | "queued"
  | "starting"
  | "started"
  | "finished"
  | "cancelling"
  | "cancelled"
  | "recovery";

export type SettlementStatus = "none" | "pending" | "confirmed" | "failed";

export type RoomPhase = "waiting" | "starting" | "playing" | "finished" | "recovery" | "closed";

export interface PersistedSettlementResult {
  first: number;
  last: number;
  amount: number;
  settlement: "pending" | "confirmed" | "failed";
  txHash?: string;
  attempts: number;
  nextRetryAt?: number;
  lastError?: string;
}

export interface RoomHuman {
  readonly wallet: string;
  readonly checksumAddress: string;
  readonly entryId: string;
  readonly name: string;
  readonly skin: number;
  readonly joinedAt: number;
  readonly deadline: number;
  slot: number;
}

export interface RoomSeat {
  readonly slot: number;
  readonly name: string;
  readonly skin: number;
  readonly bot: boolean;
  readonly wallet?: string;
  readonly entryId?: string;
}

export interface AppwriteDocumentBase {
  $id: string;
  $createdAt?: string;
  $updatedAt?: string;
}

export interface ChallengeDoc extends AppwriteDocumentBase {
  kind: "challenge" | "used";
  wallet: string;
  checksumAddress: string;
  nonce: string;
  messageHash: string;
  expiresAt: number;
  createdAt: number;
}

export interface EntryDoc extends AppwriteDocumentBase {
  entryId: string;
  wallet: string;
  roomId: string;
  mode: "play" | "friends";
  mapId: number;
  status: EntryLifecycleStatus;
  slot: number;
  deadline: number;
  startTxHash?: string | null;
  cancelTxHash?: string | null;
  recoveryReason?: string | null;
  resultJson?: string | null;
  settlementStatus: SettlementStatus;
  nextRetryAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface RoomDoc extends AppwriteDocumentBase {
  mode: "play" | "friends";
  code?: string | null;
  mapId: number;
  phase: RoomPhase;
  hostWallet?: string | null;
  fillBots: boolean;
  humanCount: number;
  humansJson: string;
  seatsJson: string;
  worldJson?: string | null;
  workerOwner?: string | null;
  workerHeartbeatAt: number;
  createdAt: number;
  expiresAt: number;
  startedAt: number;
  finishedAt: number;
  updatedAt: number;
  error?: string | null;
}

export interface SnapshotDoc extends AppwriteDocumentBase {
  roomId: string;
  wallet: string;
  entryId: string;
  slot: number;
  phase: "playing" | "finished" | "recovery";
  tickSeq: number;
  serverNow: number;
  arenaJson: string;
  visionJson: string;
  broadcastJson?: string | null;
  worldJson?: string | null;
  updatedAt: number;
}

export interface ActionDoc extends AppwriteDocumentBase {
  roomId: string;
  wallet: string;
  slot: number;
  action: number;
  dir: number;
  seq: number;
  processed: boolean;
  createdAt: number;
}

export interface LockDoc extends AppwriteDocumentBase {
  owner: string;
  purpose: string;
  expiresAt: number;
  fencingToken: number;
  heartbeatAt: number;
}

export type CollectionDocMap = {
  auth_challenges: ChallengeDoc;
  entries: EntryDoc;
  rooms: RoomDoc;
  snapshots: SnapshotDoc;
  actions: ActionDoc;
  locks: LockDoc;
};

export interface QuerySpec {
  readonly method: "equal" | "notEqual" | "lessThan" | "lessThanEqual" | "greaterThan" | "greaterThanEqual" | "orderAsc" | "orderDesc" | "limit";
  readonly attribute?: string;
  readonly values?: readonly (string | number | boolean)[];
}

export type AtomicCreateOperation<C extends CollectionName = CollectionName> = {
  [K in C]: {
    readonly action: "create";
    readonly collection: K;
    readonly documentId: string;
    readonly data: Omit<CollectionDocMap[K], "$id" | "$createdAt" | "$updatedAt">;
  };
}[C];

export type AtomicUpdateOperation<C extends CollectionName = CollectionName> = {
  [K in C]: {
    readonly action: "update";
    readonly collection: K;
    readonly documentId: string;
    readonly data: Partial<Omit<CollectionDocMap[K], "$id" | "$createdAt" | "$updatedAt">>;
  };
}[C];

export type AtomicDeleteOperation<C extends CollectionName = CollectionName> = {
  [K in C]: {
    readonly action: "delete";
    readonly collection: K;
    readonly documentId: string;
  };
}[C];

export type AtomicOperation =
  | AtomicCreateOperation
  | AtomicUpdateOperation
  | AtomicDeleteOperation;

export interface AtomicTransactionOptions {
  readonly ttlSeconds?: number;
}

export interface AppwriteStore {
  createDocument<C extends CollectionName>(
    collection: C,
    documentId: string,
    data: Omit<CollectionDocMap[C], "$id" | "$createdAt" | "$updatedAt">,
  ): Promise<CollectionDocMap[C]>;
  getDocument<C extends CollectionName>(
    collection: C,
    documentId: string,
  ): Promise<CollectionDocMap[C] | null>;
  updateDocument<C extends CollectionName>(
    collection: C,
    documentId: string,
    data: Partial<Omit<CollectionDocMap[C], "$id" | "$createdAt" | "$updatedAt">>,
  ): Promise<CollectionDocMap[C]>;
  upsertDocument<C extends CollectionName>(
    collection: C,
    documentId: string,
    data: Omit<CollectionDocMap[C], "$id" | "$createdAt" | "$updatedAt">,
  ): Promise<CollectionDocMap[C]>;
  deleteDocument(collection: CollectionName, documentId: string): Promise<boolean>;
  listDocuments<C extends CollectionName>(
    collection: C,
    queries?: readonly QuerySpec[],
  ): Promise<CollectionDocMap[C][]>;
  atomic(
    operations: readonly AtomicOperation[],
    options?: AtomicTransactionOptions,
  ): Promise<void>;
}

export type WorkerPayload =
  | { readonly action: "run_room"; readonly roomId: string }
  | { readonly action: "retry_settlements"; readonly roomId?: string };

export interface WorkerDispatcher {
  dispatch(payload: WorkerPayload): Promise<{ executionId?: string }>;
}

export interface AuthSession {
  readonly sid: string;
  readonly wallet: string;
  readonly checksumAddress: string;
  readonly issuedAt: number;
  readonly expiresAt: number;
}

export interface MatchConfigResponse {
  chainId: number;
  escrowAddress: string;
  tokenAddress: string;
  authorityAddress: string;
  availableReserve: string;
  queueWaitMs: number;
}

export interface RuntimeDependencies {
  readonly store: AppwriteStore;
  readonly escrow: EscrowAdapter;
  readonly dispatcher?: WorkerDispatcher;
  readonly env: AppwriteEnvConfig;
  readonly clock?: MatchClock;
  readonly randomBytesFn?: (size: number) => Uint8Array;
  readonly sleepFn?: (ms: number) => Promise<void>;
  readonly queueWaitMs?: number;
  readonly maxMatchDurationMs?: number;
  readonly minEntryDeadlineBufferMs?: number;
  readonly startEntryMinDeadlineMs?: number;
  readonly sessionTtlMs?: number;
  readonly challengeTtlMs?: number;
  readonly reserveCacheMs?: number;
  readonly workerLeaseTtlMs?: number;
  readonly workerDeadThresholdMs?: number;
  readonly workerTickMs?: number;
  readonly workerWaitPollMs?: number;
  readonly txLockTtlMs?: number;
  readonly txLockWaitTimeoutMs?: number;
}

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

export class AppwriteHttpError extends Error {
  readonly status: number;
  readonly appwriteType?: string;
  constructor(status: number, message: string, appwriteType?: string) {
    super(message);
    this.name = "AppwriteHttpError";
    this.status = status;
    this.appwriteType = appwriteType;
  }
}
