import "./ui/style.css";
import { arenaIdFromInvite, createArenaInvite, parseArenaId } from "./lib/zama/invite";
import { mountEscrowPanel } from "./ui/escrow-panel";
import { WalletSession, SEPOLIA_CHAIN_ID } from "./lib/zama/wallet-session";
import { readPublicConfig } from "./lib/zama/config";
import type { PublicConfig } from "./lib/zama/config";
import type { WalletProvider } from "./lib/zama/wallet-session";

document.body.classList.add("ephirum-client");
const root = document.querySelector<HTMLDivElement>("#app");
if (!root) throw new Error("Missing application root");
root.innerHTML = `
  <main style="max-width:48rem;margin:2rem auto;padding:1rem;color:#f4f1e8;font-family:system-ui">
    <h1>Ephirum</h1>
    <p>A simultaneous-turn fog-of-war arena built on Zama encrypted computation.</p>
    <p>Under development. Local confidential-token tests pass. Wallet connection is experimental;
      encrypted gameplay and Sepolia deployment are not available yet.</p>
    <section aria-label="Wallet connection">
      <button id="connect-wallet" type="button">Connect wallet</button>
      <button id="switch-chain" type="button" hidden>Switch to Sepolia</button>
      <p id="wallet-status" role="status" aria-live="polite">Wallet disconnected. No transactions are enabled.</p>
    </section>
    <section aria-label="Experimental authorized viewer">
      <h2>Authorized view — experimental</h2>
      <p>Read-only developer viewer. Only use independently trusted deployment configuration.
        This page does not verify source. Viewing may request a decryption signature, never a deposit.</p>
      <label>Arena ID <input id="arena-id" inputmode="numeric" pattern="[0-9]+" value="1" maxlength="78"></label>
      <button id="load-view" type="button" disabled>View my planning snapshot</button>
      <button id="clear-view" type="button">Clear private view</button>
      <button id="refresh-public" type="button" disabled>Refresh public arena</button>
      <button id="share-arena" type="button">Create arena invite link</button>
      <label>Public invite <input id="arena-invite" type="text" readonly aria-describedby="invite-status"></label>
      <p id="invite-status" role="status">Development invite only. It does not include deployment configuration or enable a live game.</p>
      <pre id="public-arena" style="white-space:pre-wrap;overflow-wrap:anywhere" aria-live="polite">No public arena loaded.</pre>
      <p id="view-status" role="status" aria-live="polite">No deployment configured.</p>
      <div id="arena-view" style="width:100%;height:24rem;max-height:60vh"></div>
    </section>
    <section id="escrow-panel" aria-label="Test-token transactions"></section>
    <details id="game-tutorial"><summary>How matches work — current limits and rules</summary>
      <p>This development build is not a live Sepolia game. Wallet transactions stay disabled until an independently reviewed deployment is configured.</p>
      <ol>
        <li>Connect an Ethereum wallet and verify Sepolia. Test tokens have no monetary value.</li>
        <li>After deployment is reviewed, mint test tokens, read the permanent-reveal disclosure and explicitly authorize entry spending. Request a seat with 10 test tokens, then verify that seat's funding proof. Revoke spending when no longer needed.</li>
        <li>Six distinct confirmed, funded wallets are required to start. Prepare all six authorized views before planning opens.</li>
        <li>Load only your authorized planning snapshot. Enemy health is never shown; hidden opponents have no displayed coordinates. Snapshots are historical, so refresh before choosing.</li>
        <li>Choose one hidden wait, one-tile move or melee attack. Boundary moves stay put; shared tiles and swaps are allowed. Melee hits every living opponent within Manhattan distance 1 after moves.</li>
        <li>After six submissions or the 90-second deadline, lock actions, resolve six moves then six damage stages and verify the outcome proof. Missing actions wait. Round 8 onward adds 1 damage to all living players.</li>
        <li>A verified sole survivor can claim the deposited prize; draws and cancellations allow actual-receipt refunds. Gameplay becomes permanently revealable after termination; token balances are excluded.</li>
      </ol>
      <p>Per-seat stages and funding-seat selection are still manual developer controls. No real-wallet onboarding or full match is validated yet.</p>
    </details>
    <h2>Planned rules</h2>
    <p>Six players. An 8×8 arena. Three health points. Choose a hidden move,
      wait or melee attack each round. Only your authorized view is decrypted.</p>
    <p>Test tokens have no monetary value. No live deposits are accepted by this page.</p>
  </main>`;

const connect = root.querySelector<HTMLButtonElement>("#connect-wallet")!;
const switchChain = root.querySelector<HTMLButtonElement>("#switch-chain")!;
const status = root.querySelector<HTMLParagraphElement>("#wallet-status")!;
const loadView = root.querySelector<HTMLButtonElement>("#load-view")!;
const clearView = root.querySelector<HTMLButtonElement>("#clear-view")!;
const arenaId = root.querySelector<HTMLInputElement>("#arena-id")!;
const viewStatus = root.querySelector<HTMLParagraphElement>("#view-status")!;
const arenaContainer = root.querySelector<HTMLDivElement>("#arena-view")!;
let config: Readonly<PublicConfig> | undefined;
try { config = readPublicConfig(import.meta.env); viewStatus.textContent = "Configuration present, not source-verified. Connect on Sepolia to request your view."; }
catch { /* Missing configuration must keep the viewer disabled, never fabricate a match. */ }
const inviteInput = root.querySelector<HTMLInputElement>("#arena-invite")!;
const inviteStatus = root.querySelector<HTMLParagraphElement>("#invite-status")!;
root.querySelector<HTMLButtonElement>("#share-arena")!.addEventListener("click", () => {
  try {
    inviteInput.value = createArenaInvite(window.location.href, arenaId.value);
    inviteInput.select();
    inviteStatus.textContent = "Select and copy this public arena-only link. Both players need the same independently trusted deployment; no live game is promised.";
  } catch { inviteInput.value = ""; inviteStatus.textContent = "Enter a valid arena ID before creating an invite."; }
});
let publicVersion = 0;
const clearPublic = () => {
  publicVersion++;
  root.querySelector<HTMLPreElement>("#public-arena")!.textContent = "No public arena loaded.";
};
const applyInvite = () => {
  clearPublic();
  clearView.click();
  try { const invited = arenaIdFromInvite(window.location.hash); if (invited !== null) arenaId.value = invited.toString(); }
  catch { inviteStatus.textContent = "Invalid invite. Only one public arena ID is accepted; RPC, contract and credential fields are rejected."; }
};
window.addEventListener("hashchange", applyInvite);
applyInvite();
arenaId.addEventListener("input", () => { clearPublic(); clearView.click(); inviteInput.value = ""; });
const refreshPublic = root.querySelector<HTMLButtonElement>("#refresh-public")!;
const publicState = root.querySelector<HTMLPreElement>("#public-arena")!;
refreshPublic.disabled = !config;
refreshPublic.addEventListener("click", async () => {
  if (!config || refreshPublic.disabled) return;
  refreshPublic.disabled = true;
  const version = ++publicVersion;
  const selection = arenaId.value;
  publicState.textContent = "Loading public arena…";
  try {
    const id = parseArenaId(arenaId.value);
    const {loadPublicArena,PHASE_NAMES,describePublicResult} = await import("./lib/zama/public-arena");
    const state = await loadPublicArena(config,id);
    if (version !== publicVersion || selection !== arenaId.value) return;
    publicState.textContent = [`Arena ${id} — ${PHASE_NAMES[state.phase]} — round ${state.round} — block ${state.block}`,
      `Seats ${state.players.length}/6; lobby expiry ${state.lobbyDeadline}; planning deadline ${state.planningDeadline} (Unix seconds)`,
      `RPC-reported result (not replay-verified): ${describePublicResult(state)}`,
      ...state.players.map(player => `Seat ${player.seat}: ${player.address} | funded ${player.funded} | confirmed ${player.confirmed} | submitted ${player.submitted} | refunded ${player.refunded}`)].join("\n");
  } catch { if (version === publicVersion && selection === arenaId.value) publicState.textContent = "Public arena unavailable. Check configuration, arena ID and RPC; no private fallback is shown."; }
  finally {refreshPublic.disabled = !config;}
});
const injected = (window as Window & { ethereum?: WalletProvider }).ethereum;
if (!injected || typeof injected.request !== "function" || typeof injected.on !== "function" || typeof injected.removeListener !== "function") {
  connect.disabled = true;
  status.textContent = "No compatible wallet found. Install an Ethereum wallet to connect. No transactions are enabled.";
} else {
  let viewer: { refresh(id: bigint): Promise<bigint>; dispose(): void } | undefined;
  let viewerVersion = 0;
  let escrow: ReturnType<typeof mountEscrowPanel> | undefined;
  const session = new WalletSession(injected, () => {
    viewerVersion++;
    escrow?.reset();
    viewer?.dispose(); viewer = undefined;
    loadView.disabled = true;
    viewStatus.textContent = config ? "Identity cleared. Reconnect before loading a view." : "No deployment configured.";
    status.textContent = "Wallet identity cleared. Reconnect to continue. No transactions are enabled.";
    switchChain.hidden = true;
  });
  escrow = mountEscrowPanel(root.querySelector<HTMLElement>("#escrow-panel")!, config,
    injected as Parameters<typeof mountEscrowPanel>[2], session, () => {
      return parseArenaId(arenaId.value);
    });
  let busy = false;
  const perform = async (operation: () => Promise<void>) => {
    if (busy) return;
    busy = true;
    connect.disabled = switchChain.disabled = true;
    try { await operation(); }
    catch {
      // Do not render arbitrary wallet/RPC errors that might contain sensitive payloads.
      status.textContent = "Wallet request failed, was rejected, or identity changed. Retry connecting. No transactions are enabled.";
    } finally {
      busy = false;
      connect.disabled = switchChain.disabled = false;
    }
  };
  connect.addEventListener("click", () => void perform(async () => {
    const identity = await session.connect();
    switchChain.hidden = identity.chainId === SEPOLIA_CHAIN_ID;
    loadView.disabled = !config || identity.chainId !== SEPOLIA_CHAIN_ID;
    escrow?.refreshState();
    status.textContent = identity.chainId === SEPOLIA_CHAIN_ID
      ? `Connected ${identity.account} on Sepolia. Gameplay and transactions are not enabled.`
      : "Wrong network. Switch to Ethereum Sepolia, then reconnect. No transactions are enabled.";
  }));
  switchChain.addEventListener("click", () => void perform(async () => {
    await session.switchToSepolia();
    status.textContent = "Network switch requested. Reconnect to verify Sepolia. No transactions are enabled.";
  }));
  loadView.addEventListener("click", () => void perform(async () => {
    if (!config) return;
    loadView.disabled = true;
    const requestedVersion = ++viewerVersion;
    try {
      const requestedArenaId = parseArenaId(arenaId.value);
      viewStatus.textContent = "Checking deployment and requesting your authorized snapshot…";
      if (!viewer) {
        const { openAuthorizedViewer } = await import("./lib/zama/authorized-viewer");
        viewer = await openAuthorizedViewer(arenaContainer, config,
          injected as Parameters<typeof openAuthorizedViewer>[2], session);
        if (requestedVersion !== viewerVersion) throw new Error("View cancelled");
      }
      const round = await viewer.refresh(requestedArenaId);
      viewStatus.textContent = `Historical authorized snapshot: round ${round}. Refresh to check current planning state. No transactions enabled.`;
    } catch {
      viewer?.dispose(); viewer = undefined;
      viewStatus.textContent = "View unavailable: check configuration, membership, planning phase and wallet authorization. No private fallback is shown.";
    } finally {
      loadView.disabled = !config || session.snapshot().chainId !== SEPOLIA_CHAIN_ID;
    }
  }));
  clearView.addEventListener("click", () => { viewerVersion++; viewer?.dispose(); viewer = undefined; viewStatus.textContent = "Private view cleared."; });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { viewerVersion++; viewer?.dispose(); viewer = undefined; } });
  window.addEventListener("pagehide", (event) => { viewerVersion++; viewer?.dispose(); viewer = undefined; if (!event.persisted) { escrow?.dispose(); session.dispose(); } });
}
