import { bindPlanningShortcuts } from "./planning-shortcuts";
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
    <label>Seat for funding/view/resolution (0–5) <input id="funding-seat" type="number" min="0" max="5" value="0"></label>
    <label><input id="keyboard-planning" type="checkbox"> Enable planning shortcuts outside form controls: WASD/arrows move, Space waits, F attacks. Each choice may request a wallet transaction.</label>
    <label>Expected round <input id="action-round" type="number" min="1" value="1"></label>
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
      <p>Recovery permanently ends the arena and permits postgame gameplay reveal. The contract enforces expiry/inactivity deadlines; each player must claim their own entitled refund afterward.</p>
      <button type="button" data-action="cancel">Cancel expired lobby</button>
      <button type="button" data-action="recover">Recover inactive arena</button>
      <button type="button" data-action="reconcile">Check pending transaction</button>
      <p>Hidden action — one choice per planning round. Bounds stay in place; melee hits all adjacent living opponents after moves.</p>
      <button type="button" data-action="wait">Wait</button>
      <button type="button" data-action="north">North</button>
      <button type="button" data-action="east">East</button>
      <button type="button" data-action="south">South</button>
      <button type="button" data-action="west">West</button>
      <button type="button" data-action="attack">Melee attack</button>
      <p>Permissionless stages: prepare all six views, lock actions, resolve all six moves then all six damage stages, and verify outcome.</p>
      <button type="button" data-action="view">Prepare selected seat view</button>
      <button type="button" data-action="lock">Lock round actions</button>
      <button type="button" data-action="move">Resolve selected seat move</button>
      <button type="button" data-action="damage">Resolve selected seat damage</button>
      <button type="button" data-action="outcome">Verify round outcome</button>
      <p>Replay collection requires a terminal arena whose gameplay transcripts are already fully revealed. Proof checks execute against the configured contract; RPC trust still applies. No reveal transactions are sent automatically.</p>
      <button type="button" data-action="replay">Verify and collect revealed replay</button>
    </fieldset><p id="escrow-status" role="status" aria-live="polite"></p>
    <label>Verified replay JSON (select and copy) <textarea id="verified-replay" readonly rows="8"></textarea></label>`;
  const controls=container.querySelector<HTMLFieldSetElement>("#escrow-controls")!;
  const status=container.querySelector<HTMLParagraphElement>("#escrow-status")!;
  let client:Client|undefined, busy=false, generation=0, disposed=false;
  const refreshState=()=>{
    controls.disabled=disposed || busy || !config || !reviewedDeployment || session.snapshot().chainId!=="0xaa36a7";
    if (!reviewedDeployment) status.textContent="Transactions disabled: no independently source-reviewed deployment is configured.";
    else if (!config) status.textContent="Transactions disabled: public Sepolia configuration is missing.";
  };
  const invalidate=()=>{container.querySelector<HTMLTextAreaElement>("#verified-replay")!.value="";generation++;client?.dispose();client=undefined;container.querySelector<HTMLInputElement>("#entry-consent")!.checked=false;container.querySelector<HTMLInputElement>("#keyboard-planning")!.checked=false;refreshState();};
  ethereum.on("accountsChanged",invalidate);ethereum.on("chainChanged",invalidate);ethereum.on("disconnect",invalidate);
  const round=()=>{
    const value=container.querySelector<HTMLInputElement>("#action-round")!.value;
    if(!/^[1-9][0-9]{0,77}$/.test(value) || BigInt(value)>=(1n<<256n))throw Error("Invalid round");
    return BigInt(value);
  };
  const seat=()=>{
    const value=container.querySelector<HTMLInputElement>("#funding-seat")!.value;
    if(!/^[0-5]$/.test(value))throw Error("Invalid seat");
    return Number(value);
  };
  const operations:Record<string,(client:Client,id:bigint)=>Promise<unknown>>={
    mint:c=>c.actions.mint(),authorize:c=>c.actions.authorizeEntry(),revoke:c=>c.actions.revokeEntryAuthorization(),
    create:c=>c.actions.create(),join:(c,id)=>c.actions.join(id),start:(c,id)=>c.actions.start(id),
    prize:(c,id)=>c.actions.claimPrize(id),refund:(c,id)=>c.actions.claimRefund(id),reconcile:c=>c.reconcile(),
    cancel:(c,id)=>c.actions.cancelExpiredLobby(id),recover:(c,id)=>c.actions.recoverInactive(id),
    confirm:(c,id)=>c.actions.confirmFunding(id,seat()),
    wait:(c,id)=>c.submitChosenAction(id,round(),0),north:(c,id)=>c.submitChosenAction(id,round(),1),
    east:(c,id)=>c.submitChosenAction(id,round(),2),south:(c,id)=>c.submitChosenAction(id,round(),3),
    west:(c,id)=>c.submitChosenAction(id,round(),4),attack:(c,id)=>c.submitChosenAction(id,round(),5),
    view:(c,id)=>c.actions.prepareView(id,seat()),lock:(c,id)=>c.actions.resolveRound(id,round()),
    move:(c,id)=>c.actions.resolveMove(id,round(),seat()),damage:(c,id)=>c.actions.resolveDamage(id,round(),seat()),
    outcome:(c,id)=>c.actions.finalizeRound(id,round()),replay:(c,id)=>c.readReplay(id),
  };
  for(const button of container.querySelectorAll<HTMLButtonElement>("[data-action]")) {
    button.addEventListener("click",async()=>{
      if(busy || !config || !reviewedDeployment || controls.disabled)return;
      const action=button.dataset.action!;
      if((action==="authorize" || action==="join" || action==="cancel" || action==="recover") && !container.querySelector<HTMLInputElement>("#entry-consent")!.checked) {
        status.textContent="Read and accept the entry/reveal disclosure before authorizing, depositing or ending an arena.";return;
      }
      container.querySelector<HTMLTextAreaElement>("#verified-replay")!.value="";
      busy=true;const current=generation;refreshState();
      let activeClient: Client | undefined;
      try {
        const id=getArenaId();
        status.textContent="Check the wallet request. Do not repeat a transaction while inclusion is uncertain.";
        if(!client){const {openGameClient}=await import("../lib/zama/game-client");client=await openGameClient(config,ethereum,session);}
        if(current!==generation){client.dispose();client=undefined;throw Error("Identity changed");}
        activeClient=client;
        const result = await operations[action](activeClient,id);
        if(current===generation && action==="replay") {
          container.querySelector<HTMLTextAreaElement>("#verified-replay")!.value=JSON.stringify(result,(_key,value)=>typeof value==="bigint"?value.toString():value,2);
          status.textContent=`Arena ${id} replay proofs and rules verified against the configured RPC. Copy the report below. This is not an independent RPC/source audit.`;
        }
        else if(current===generation)status.textContent=action==="create"
          ? typeof result === "bigint" ? `Arena ${result} created. Enter this Arena ID above, then refresh public state or create an invite.`
            : "Creation confirmed, but the arena ID could not be read from its receipt. Inspect the confirmed transaction; do not create again blindly."
          : "Request confirmed. Refresh public arena state before the next step.";
      } catch {
        const pending=activeClient?.tracker.snapshot() ?? client?.tracker.snapshot();
        if (!disposed) status.textContent=pending ? `Inclusion unresolved (${pending.hash ?? "hash unavailable"}). Check pending state; never resubmit blindly.`
          : "Request failed or was rejected. Check network, arena phase and wallet; no automatic retry was sent.";
      } finally {busy=false;refreshState();}
    });
  }
  const unbindShortcuts=bindPlanningShortcuts(container);
  refreshState();
  return {refreshState,reset:invalidate,dispose(){disposed=true;unbindShortcuts();invalidate();ethereum.removeListener("accountsChanged",invalidate);ethereum.removeListener("chainChanged",invalidate);ethereum.removeListener("disconnect",invalidate);}};
}
