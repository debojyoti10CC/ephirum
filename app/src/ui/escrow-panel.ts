import { reviewedDeployment } from "../lib/zama/trusted-deployment";
import type { PublicConfig } from "../lib/zama/config";
import type { WalletSession } from "../lib/zama/wallet-session";
import type { openGameClient } from "../lib/zama/game-client";

type Client = Awaited<ReturnType<typeof openGameClient>>;
export function mountEscrowPanel(container: HTMLElement, config: Readonly<PublicConfig> | undefined,
  ethereum: Parameters<typeof openGameClient>[1], session: WalletSession, getArenaId: () => bigint) {
  container.innerHTML = `<h2>Test-token lobby and settlement</h2>
    <p>10 test tokens per entry. No monetary value. Authorizing the arena permits spending for one hour; revoke it when no longer needed.</p>
    <label><input id="entry-consent" type="checkbox"> I understand the entry and permanent postgame gameplay reveal, including cancellation.</label>
    <label>Funding seat (0–5) <input id="funding-seat" type="number" min="0" max="5" value="0"></label>
    <fieldset id="escrow-controls" disabled><legend>Wallet transactions</legend>
      <button type="button" data-action="mint">Mint test tokens</button>
      <button type="button" data-action="authorize">Authorize entry spending for 1 hour</button>
      <button type="button" data-action="revoke">Revoke entry spending</button>
      <button type="button" data-action="create">Create arena</button>
      <button type="button" data-action="join">Deposit and request seat</button>
      <button type="button" data-action="confirm">Verify funding proof</button>
      <button type="button" data-action="start">Start funded arena</button>
      <button type="button" data-action="prize">Claim verified prize</button>
      <button type="button" data-action="refund">Claim entitled refund</button>
      <button type="button" data-action="reconcile">Check pending transaction</button>
    </fieldset><p id="escrow-status" role="status" aria-live="polite"></p>`;
  const controls=container.querySelector<HTMLFieldSetElement>("#escrow-controls")!;
  const status=container.querySelector<HTMLParagraphElement>("#escrow-status")!;
  let client:Client|undefined, busy=false, generation=0, disposed=false;
  const refreshState=()=>{
    controls.disabled=disposed || busy || !config || !reviewedDeployment || session.snapshot().chainId!=="0xaa36a7";
    if (!reviewedDeployment) status.textContent="Transactions disabled: no independently source-reviewed deployment is configured.";
  };
  const invalidate=()=>{generation++;client?.dispose();client=undefined;container.querySelector<HTMLInputElement>("#entry-consent")!.checked=false;refreshState();};
  ethereum.on("accountsChanged",invalidate);ethereum.on("chainChanged",invalidate);ethereum.on("disconnect",invalidate);
  const operations:Record<string,(client:Client,id:bigint)=>Promise<void>>={
    mint:c=>c.actions.mint(),authorize:c=>c.actions.authorizeEntry(),revoke:c=>c.actions.revokeEntryAuthorization(),
    create:c=>c.actions.create(),join:(c,id)=>c.actions.join(id),start:(c,id)=>c.actions.start(id),
    prize:(c,id)=>c.actions.claimPrize(id),refund:(c,id)=>c.actions.claimRefund(id),reconcile:c=>c.reconcile(),
    confirm:(c,id)=>c.actions.confirmFunding(id,Number(container.querySelector<HTMLInputElement>("#funding-seat")!.value)),
  };
  for(const button of container.querySelectorAll<HTMLButtonElement>("[data-action]")) {
    button.addEventListener("click",async()=>{
      if(busy || !config || !reviewedDeployment || controls.disabled)return;
      const action=button.dataset.action!;
      if((action==="authorize" || action==="join") && !container.querySelector<HTMLInputElement>("#entry-consent")!.checked) {
        status.textContent="Read and accept the entry/reveal disclosure before authorizing or depositing.";return;
      }
      busy=true;const current=generation;refreshState();
      let activeClient: Client | undefined;
      try {
        const id=getArenaId();
        status.textContent="Check the wallet request. Do not repeat a transaction while inclusion is uncertain.";
        if(!client){const {openGameClient}=await import("../lib/zama/game-client");client=await openGameClient(config,ethereum,session);}
        if(current!==generation){client.dispose();client=undefined;throw Error("Identity changed");}
        activeClient=client;
        await operations[action](activeClient,id);
        if(current===generation)status.textContent="Request confirmed. Refresh public arena state before the next step.";
      } catch {
        const pending=activeClient?.tracker.snapshot() ?? client?.tracker.snapshot();
        if (!disposed) status.textContent=pending ? `Inclusion unresolved (${pending.hash ?? "hash unavailable"}). Check pending state; never resubmit blindly.`
          : "Request failed or was rejected. Check network, arena phase and wallet; no automatic retry was sent.";
      } finally {busy=false;refreshState();}
    });
  }
  refreshState();
  return {refreshState,reset:invalidate,dispose(){disposed=true;invalidate();ethereum.removeListener("accountsChanged",invalidate);ethereum.removeListener("chainChanged",invalidate);ethereum.removeListener("disconnect",invalidate);}};
}
