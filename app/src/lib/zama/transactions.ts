export interface SubmittedTransaction {
  hash: string;
  wait(): Promise<{ status: number | null } | null>;
}
export interface PendingTransaction { readonly hash: string | null; readonly label: string }

/** One wallet write at a time. Never automatically resubmit after ambiguous inclusion. */
export class TransactionTracker {
  private busy = false;
  private pending: PendingTransaction | null = null;

  snapshot(): Readonly<PendingTransaction> | null { return this.pending ? { ...this.pending } : null; }

  async send(label: string, submit: () => Promise<SubmittedTransaction>): Promise<void> {
    if (this.busy || this.pending) throw new Error("A wallet transaction is already pending; reconcile it first");
    this.busy = true;
    this.pending = Object.freeze({ hash: null, label });
    try {
      let transaction: SubmittedTransaction;
      try { transaction = await submit(); }
      catch (error) {
        // Only an explicit wallet rejection proves there was no broadcast.
        if (typeof error === "object" && error !== null && "code" in error && error.code === 4001) this.pending = null;
        throw error;
      }
      if (!/^0x[0-9a-fA-F]{64}$/.test(transaction.hash)) throw new Error("Wallet returned an invalid transaction hash");
      this.pending = Object.freeze({ hash: transaction.hash, label });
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
    this.pending = null;
    if (receipt.status === 0) throw new Error("Transaction reverted");
  }
}
