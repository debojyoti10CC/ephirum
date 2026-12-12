import "./ui/style.css";
import { WalletSession, SEPOLIA_CHAIN_ID } from "./lib/zama/wallet-session";
import type { WalletProvider } from "./lib/zama/wallet-session";

const root = document.querySelector<HTMLDivElement>("#app");
if (!root) throw new Error("Missing application root");
root.innerHTML = `
  <main style="max-width:48rem;margin:10vh auto;padding:2rem;color:#f4f1e8;font-family:system-ui">
    <h1>Ephirum</h1>
    <p>A simultaneous-turn fog-of-war arena built on Zama encrypted computation.</p>
    <p>Under development. Local confidential-token tests pass. Wallet connection is experimental;
      encrypted gameplay and Sepolia deployment are not available yet.</p>
    <section aria-label="Wallet connection">
      <button id="connect-wallet" type="button">Connect wallet</button>
      <button id="switch-chain" type="button" hidden>Switch to Sepolia</button>
      <p id="wallet-status" role="status" aria-live="polite">Wallet disconnected. No transactions are enabled.</p>
    </section>
    <h2>Planned rules</h2>
    <p>Six players. An 8×8 arena. Three health points. Choose a hidden move,
      wait or melee attack each round. Only your authorized view is decrypted.</p>
    <p>Test tokens have no monetary value. No live deposits are accepted by this page.</p>
  </main>`;

const connect = root.querySelector<HTMLButtonElement>("#connect-wallet")!;
const switchChain = root.querySelector<HTMLButtonElement>("#switch-chain")!;
const status = root.querySelector<HTMLParagraphElement>("#wallet-status")!;
const injected = (window as Window & { ethereum?: WalletProvider }).ethereum;
if (!injected || typeof injected.request !== "function" || typeof injected.on !== "function" || typeof injected.removeListener !== "function") {
  connect.disabled = true;
  status.textContent = "No compatible wallet found. Install an Ethereum wallet to connect. No transactions are enabled.";
} else {
  const session = new WalletSession(injected, () => {
    status.textContent = "Wallet identity cleared. Reconnect to continue. No transactions are enabled.";
    switchChain.hidden = true;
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
    status.textContent = identity.chainId === SEPOLIA_CHAIN_ID
      ? `Connected ${identity.account} on Sepolia. Gameplay and transactions are not enabled.`
      : "Wrong network. Switch to Ethereum Sepolia, then reconnect. No transactions are enabled.";
  }));
  switchChain.addEventListener("click", () => void perform(async () => {
    await session.switchToSepolia();
    status.textContent = "Network switch requested. Reconnect to verify Sepolia. No transactions are enabled.";
  }));
  window.addEventListener("pagehide", (event) => { if (!event.persisted) session.dispose(); });
}
