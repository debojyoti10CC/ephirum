export interface SubmittedTransaction {
  hash: string;
  wait(): Promise<{ status: number | null } | null>;
}
export interface PendingTransaction { readonly hash: string | null; readonly label: string }

interface PendingStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
interface TransactionScope { chainId: bigint; account: string; arena: string }

/** One wallet write at a time. Never automatically resubmit after ambiguous inclusion. */
export class TransactionTracker {
  private busy = false;
  private pending: PendingTransaction | null = null;
  private readonly persistence?: { storage: PendingStorage; key: string };

  constructor(persistence?: { storage: PendingStorage; scope: TransactionScope }) {
    if (!persistence) return;
    const { scope, storage } = persistence;
    if (scope.chainId !== 11155111n || [scope.account, scope.arena].some(address => !/^0x[0-9a-fA-F]{40}$/.test(address) || /^0x0{40}$/i.test(address))) {
      throw new Error("Invalid pending transaction scope");
    }
    const key = `ephirum:pending:${scope.chainId}:${scope.account.toLowerCase()}:${scope.arena.toLowerCase()}`;
    this.persistence = { storage, key };
    const stored = storage.getItem(key);
    if (stored === null) return;
    let parsed: unknown;
    try { parsed = JSON.parse(stored); } catch { throw new Error("Corrupt pending transaction; investigate before submitting"); }
    if (typeof parsed !== "object" || parsed === null || !("hash" in parsed) || !("label" in parsed) ||
      (parsed.hash !== null && (typeof parsed.hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(parsed.hash))) ||
      typeof parsed.label !== "string" || parsed.label.length > 80) throw new Error("Corrupt pending transaction; investigate before submitting");
    this.pending = Object.freeze({ hash: parsed.hash, label: parsed.label });
  }

  private setPending(pending: PendingTransaction | null): void {
    // Persist before changing memory: storage failures cannot release an uncertain write.
    if (this.persistence) {
      if (pending) this.persistence.storage.setItem(this.persistence.key, JSON.stringify(pending));
      else this.persistence.storage.removeItem(this.persistence.key);
    }
    this.pending = pending;
  }

  snapshot(): Readonly<PendingTransaction> | null { return this.pending ? { ...this.pending } : null; }

  async send(label: string, submit: () => Promise<SubmittedTransaction>): Promise<void> {
    if (this.busy || this.pending) throw new Error("A wallet transaction is already pending; reconcile it first");
    this.busy = true;
    if (label.length > 80) { this.busy = false; throw new Error("Transaction label too long"); }
    try {
      this.setPending(Object.freeze({ hash: null, label }));
      let transaction: SubmittedTransaction;
      try { transaction = await submit(); }
      catch (error) {
        // Only an explicit wallet rejection proves there was no broadcast.
        if (typeof error === "object" && error !== null && "code" in error &&
          (error.code === 4001 || error.code === "ACTION_REJECTED")) this.setPending(null);
        throw error;
      }
      if (!/^0x[0-9a-fA-F]{64}$/.test(transaction.hash)) throw new Error("Wallet returned an invalid transaction hash");
      this.setPending(Object.freeze({ hash: transaction.hash, label }));
      // On timeout/RPC failure/replacement ambiguity retain the hash, blocking retries.
      const receipt = await transaction.wait();
      this.acceptReceipt(receipt);
    } finally { this.busy = false; }
  }

  async reconcile(readReceipt: (hash: string | null) => Promise<{ status: number | null } | null>): Promise<void> {
    if (this.busy) throw new Error("A wallet transaction is still being processed");
    if (!this.pending) return;
    this.busy = true;
    try { this.acceptReceipt(await readReceipt(this.pending.hash)); }
    finally { this.busy = false; }
  }

  private acceptReceipt(receipt: { status: number | null } | null): void {
    if (!receipt || (receipt.status !== 0 && receipt.status !== 1)) throw new Error("Transaction inclusion unknown; reconcile before retrying");
    this.setPending(null);
    if (receipt.status === 0) throw new Error("Transaction reverted");
  }
}
