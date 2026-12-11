import "./ui/style.css";

const root = document.querySelector<HTMLDivElement>("#app");
if (!root) throw new Error("Missing application root");
root.innerHTML = `
  <main style="max-width:48rem;margin:10vh auto;padding:2rem;color:#f4f1e8;font-family:system-ui">
    <h1>Ephirum</h1>
    <p>A simultaneous-turn fog-of-war arena powered by Zama encrypted computation.</p>
    <p>Under development. Local confidential-token tests pass; wallet integration,
      encrypted gameplay and Sepolia deployment are not available yet.</p>
    <h2>Planned rules</h2>
    <p>Four players. An 8×8 arena. Three health points. Choose a hidden move,
      wait or melee attack each round. Only your authorized view is decrypted.</p>
    <p>Test tokens have no monetary value. No live deposits are accepted by this page.</p>
  </main>`;
