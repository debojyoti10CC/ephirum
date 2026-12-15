import { MatchWallet, readMatchConfig, type MatchConfig, type EntryState } from "../lib/match/wallet";
import type { WalletProvider } from "../lib/zama/wallet-session";
import type { MatchState } from "../lib/match/remote-engine";
import { PAYOUTS } from "../lib/match/rules";

type Mode = "play" | "friends";
export function mountMatchLobby(options: {
  root: HTMLElement;
  selection: () => { mapId: number; name: string; skin: number };
  onMatch: (state: MatchState, action: (action: number, dir: number) => Promise<void>) => void;
  onState: (state: MatchState) => void;
  onIdentityChange: () => void;
  onConnectionChange?: (connected: boolean) => void;
}) {
  const overlay = document.createElement("div");
  overlay.className = "ep-overlay match-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `<section class="ep-dialog match-dialog" role="dialog" aria-modal="true" aria-labelledby="match-title">
    <div class="ep-dialog-head"><h2 id="match-title">Play</h2><button type="button" class="ep-icon-btn" data-close aria-label="Close match lobby">×</button></div>
    <p>Six players. Last survivor wins. Entry: <strong>10 test tokens</strong>.</p>
    <div class="match-payouts" aria-label="Position payouts">${PAYOUTS.map((n, i) => `<span><small>#${i + 1}</small><strong>${n}</strong><small>tokens</small></span>`).join("")}</div>
    <p class="match-note">Tied eliminations split the rewards for their places. Bots use the same vision rules. Test tokens have no monetary value.</p>
    <div data-friends hidden><label>Friend invite code<input data-code maxlength="32" autocomplete="off" spellcheck="false" placeholder="Enter a friend's code"></label><div class="match-buttons"><button class="ep-btn ep-btn-secondary" data-create>Create room · 10 tokens</button><button class="ep-btn ep-btn-secondary" data-join>Join room · 10 tokens</button></div></div>
    <div class="match-buttons"><button class="ep-btn ep-btn-primary" data-connect>Connect wallet</button><button class="ep-btn ep-btn-secondary" data-mint hidden>Get test tokens</button><button class="ep-btn ep-btn-primary" data-play hidden>Enter Play · 10 tokens</button></div>
    <p class="match-note">Connect on Ethereum Sepolia, then sign a login message. Connection and sign-in do not transfer tokens or approve spending. Entry transactions are requested separately. Review every wallet prompt; do not bypass security warnings.</p>
    <p data-wallet class="match-note"></p>
    <p data-status role="status" aria-live="polite">Connect your wallet to play.</p>
    <ol data-players class="match-players" aria-label="Match seats"></ol>
    <div data-invite hidden><label>Invite code<input data-invite-code readonly aria-label="Your room invite code"></label><button class="ep-btn ep-btn-secondary" data-copy>Copy invite link</button></div>
    <div data-host hidden><label class="match-check"><input type="checkbox" data-fill checked> Fill empty seats with bots</label><button class="ep-btn ep-btn-primary" data-start>Start match</button><p class="match-note">Switch bot filling off to wait for six friends.</p></div>
    <div class="match-buttons"><button class="ep-btn ep-btn-secondary" data-leave hidden>Leave queue &amp; refund</button><button class="ep-btn ep-btn-secondary" data-refund hidden>Recover expired entry</button><button class="ep-btn ep-btn-primary" data-resume hidden>Return to match</button></div>
    <p class="match-note">Entry and payouts use Zama confidential tokens on Sepolia. The match server verifies gameplay. Closing the browser does not cancel a running match.</p>
  </section>`;
  options.root.append(overlay);
  const el = <T extends HTMLElement = HTMLElement>(selector: string) => overlay.querySelector<T>(selector)!;
  const button = (name: string) => el<HTMLButtonElement>(`[data-${name}]`);
  const message = (text: string) => { el("[data-status]").textContent = text; };
  let mode: Mode = "play", config: MatchConfig | undefined, wallet: MatchWallet | undefined;
  let bearer: string | undefined, address: string | undefined, entry: EntryState | null = null;
  let state: MatchState = { phase: "idle" }, busy = false, polling = false, mountedEntry: string | undefined;
  let generation = 0, lastFocus: HTMLElement | null = null;
  try { config = readMatchConfig(import.meta.env); } catch (error) { message((error as Error).message); }

  const api = async <T>(path: string, body?: unknown): Promise<T> => {
    if (!config) throw new Error("Paid matches are awaiting contract deployment and service configuration.");
    const current = generation;
    const response = await fetch(`${config.api}/api/match${path}`, {
      method: body === undefined ? "GET" : "POST", cache: "no-store", signal: AbortSignal.timeout(["/queue", "/friends/start", "/leave"].includes(path) ? 120_000 : 15_000),
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await response.json();
    if (current !== generation) throw new Error("Wallet changed; reconnect to continue");
    if (!response.ok) {
      if (response.status === 401) {
        generation++; bearer = undefined; address = undefined; entry = null; mountedEntry = undefined;
        state = { phase: "idle" }; options.onIdentityChange();
        overlay.hidden = false; render();
        el("[data-wallet]").textContent = "Your match session ended. Reconnect this wallet to recover or resume.";
      }
      throw new Error(typeof data.error === "string" ? data.error : "Match service unavailable");
    }
    return data as T;
  };
  const render = () => {
    const waiting = state.phase === "waiting", running = state.phase === "playing";
    const occupied = waiting || running;
    el("[data-friends]").hidden = mode !== "friends" || occupied || !bearer;
    button("connect").hidden = !!bearer;
    button("connect").textContent = !config ? "Paid matches · setup pending" : busy ? (address ? "Verifying & signing in…" : "Connecting · select Sepolia…") : address ? "Finish wallet sign-in" : "Connect wallet";
    button("connect").disabled = busy || !config;
    button("mint").hidden = !bearer || occupied;
    button("play").hidden = !bearer || mode !== "play" || occupied;
    button("leave").hidden = !waiting;
    button("resume").hidden = !running;
    button("refund").hidden = !entry || entry.settled || (!(entry.confirmed && !entry.funded) && Date.now() / 1000 < entry.deadline);
    button("refund").textContent = entry?.confirmed && !entry.funded ? "Refund failed entry" : "Recover expired entry";
    button("close").disabled = waiting || busy;
    el("[data-host]").hidden = !waiting || mode !== "friends" || !state.host;
    el("[data-invite]").hidden = !waiting || mode !== "friends" || !state.code;
    el<HTMLInputElement>("[data-invite-code]").value = state.code ?? "";
    const seats = state.players ?? [];
    el("[data-players]").replaceChildren(...Array.from({ length: 6 }, (_, i) => {
      const row = document.createElement("li");
      row.textContent = seats[i] ? `${seats[i].name}${seats[i].bot ? " · Bot" : " · Player"}` : "Open seat";
      return row;
    }));
    for (const control of overlay.querySelectorAll<HTMLButtonElement>("button")) {
      if (!control.matches("[data-close],[data-connect]")) control.disabled = busy;
    }
    if (waiting) message(mode === "play" ? `Finding players · ${seats.length}/6 · bots fill empty seats in ${Math.ceil(Math.max(0, state.remainingMs ?? 0) / 1000)}s.` : `${seats.length}/6 friends joined. ${state.host ? "Start when ready, or wait for more friends." : "Waiting for the host to start."}`);
    else if (running) message("Match in progress. Reconnect with this wallet to resume.");
    else if (state.phase === "finished" && state.result) {
      const r = state.result;
      message(`Finished #${r.first}${r.last !== r.first ? `–${r.last} (tied)` : ""} · ${r.amount / 1_000_000} tokens · ${r.settlement === "confirmed" ? "Payout confirmed" : r.settlement === "failed" ? "Settlement retry pending" : "Settlement pending"}.`);
    } else if (state.phase === "recovery") message(state.error ?? "Match recovery required. Your entry can be refunded after its on-chain deadline.");
  };
  const hide = () => { overlay.hidden = true; lastFocus?.focus(); };
  const receive = (next: MatchState) => {
    state = next;
    if (next.result?.settlement === "confirmed" && entry?.id.toString() === next.entryId) entry = null;
    if (next.mode && (next.phase === "waiting" || next.phase === "playing")) mode = next.mode;
    render();
    options.onState(next);
    if ((next.phase === "playing" || next.phase === "finished") && next.arena && next.vision && next.entryId && mountedEntry !== next.entryId) {
      mountedEntry = next.entryId;
      hide();
      options.onMatch(next, async (action, dir) => { await api("/action", { action, dir }); });
    }
  };
  const perform = async (operation: () => Promise<void>) => {
    if (busy) return;
    busy = true; render();
    let failure: string | undefined;
    try { await operation(); } catch (error) {
      const code = (error as { code?: unknown })?.code;
      failure = code === 4001 || code === "ACTION_REJECTED" ? "Wallet request cancelled. Review wallet activity before retrying." : error instanceof Error ? error.message : "Action failed. Reconnect before retrying.";
    }
    finally { busy = false; render(); if (failure) message(failure); }
  };
  const fundedEntry = async () => {
    if (!wallet || !bearer) throw new Error("Connect your wallet first");
    message("Confirm the wallet transactions for your 10-token entry…");
    entry = await wallet.enter();
    if (entry.confirmed && !entry.funded && !entry.settled) {
      await wallet.refundFailed(entry.id); entry = null;
      throw new Error("Failed entry refunded. Get test tokens, then enter again.");
    }
    if (entry.started) throw new Error("This entry already started. Reconnect to resume your match or recover after expiry.");
    if (!entry.confirmed) {
      message("Verifying your confidential entry receipt…");
      if (!await wallet.confirm(entry.id)) {
        await wallet.refundFailed(entry.id); entry = null;
        throw new Error("Entry was not funded. Get test tokens before trying again; the receipt was refunded.");
      }
      entry = await wallet.entry();
    }
    if (!entry?.funded) throw new Error("Entry is not funded");
    return entry.id.toString();
  };
  button("connect").addEventListener("click", () => void perform(async () => {
    if (!config) throw new Error("Paid matches are awaiting deployment");
    const injected = (window as Window & { ethereum?: WalletProvider }).ethereum;
    if (!injected?.request || !injected.on || !injected.removeListener) throw new Error("Install an Ethereum wallet to play on Zama's Sepolia testnet.");
    wallet?.dispose();
    wallet = new MatchWallet(injected, config, () => {
      generation++; bearer = undefined; address = undefined; entry = null; mountedEntry = undefined;
      state = { phase: "idle" }; options.onIdentityChange();
      el("[data-wallet]").textContent = "Wallet changed. Reconnect to continue."; render();
    });
    message("Connect your wallet and select Sepolia…");
    address = await wallet.connect((connectedAddress) => {
      address = connectedAddress;
      el("[data-wallet]").textContent = `Wallet connected: ${address.slice(0, 6)}…${address.slice(-4)} · Sepolia · sign-in pending`;
      render();
      message("Verifying the configured test-token and match contracts…");
    });
    const remote = await api<{ chainId: number; escrowAddress: string; tokenAddress: string; authorityAddress: string }>("/config");
    if (remote.chainId !== 11155111 || remote.escrowAddress.toLowerCase() !== config.escrow.toLowerCase() || remote.tokenAddress.toLowerCase() !== config.token.toLowerCase() || remote.authorityAddress.toLowerCase() !== config.authority.toLowerCase()) throw new Error("Match service does not match the configured deployment");
    const challenge = await api<{ message: string }>("/challenge", { address });
    message("Sign the Ephirum login message in your wallet. Signing in does not transfer tokens or grant token approval.");
    const signature = await wallet.sign(challenge.message);
    const auth = await api<{ session: string }>("/authenticate", { address, message: challenge.message, signature });
    bearer = auth.session;
    el("[data-wallet]").textContent = `Connected: ${address.slice(0, 6)}…${address.slice(-4)} · Zama / Sepolia`;
    entry = await wallet.entry();
    receive(await api<MatchState>("/state"));
    if (state.phase === "idle") message(entry?.confirmed && !entry.funded ? "Your previous entry was not funded. Refund it now before trying again." : entry?.funded && !entry.started && !entry.settled && Date.now() / 1000 < entry.deadline ? "Your existing entry is ready. Join a match without paying again." : "Wallet connected. Get test tokens, then enter a match.");
  }));
  button("mint").addEventListener("click", () => void perform(async () => { message("Confirm the test-token faucet transaction…"); await wallet!.mint(); message("Test tokens received. You can enter a match."); }));
  const join = (path: string, extra: () => Record<string, unknown> = () => ({})) => void perform(async () => {
    const extras = extra();
    const entryId = await fundedEntry();
    receive(await api<MatchState>(path, { ...options.selection(), ...extras, entryId }));
  });
  button("play").addEventListener("click", () => join("/queue"));
  button("create").addEventListener("click", () => join("/friends/create"));
  button("join").addEventListener("click", () => join("/friends/join", () => {
    const code = el<HTMLInputElement>("[data-code]").value.trim().toUpperCase();
    if (!/^[A-Z0-9]{8,32}$/.test(code)) throw new Error("Enter a valid friend invite code before paying entry");
    return { code };
  }));
  button("start").addEventListener("click", () => void perform(async () => { receive(await api<MatchState>("/friends/start", { fillBots: el<HTMLInputElement>("[data-fill]").checked })); }));
  button("leave").addEventListener("click", () => void perform(async () => { receive(await api<MatchState>("/leave", {})); entry = await wallet!.entry(); message(state.phase === "idle" ? "You left the room. Your entry refund was confirmed." : "You left the queue. Your entry refund is being confirmed on-chain."); }));
  button("refund").addEventListener("click", () => void perform(async () => { if (entry) { if (entry.confirmed && !entry.funded) await wallet!.refundFailed(entry.id); else await wallet!.refundExpired(entry.id); } entry = await wallet!.entry(); message("Expired entry refunded."); }));
  button("copy").addEventListener("click", () => void perform(async () => {
    const url = new URL(window.location.origin + window.location.pathname); url.searchParams.set("friends", state.code!);
    await navigator.clipboard.writeText(url.toString()); message("Friend invite link copied.");
  }));
  button("resume").addEventListener("click", () => { if (state.arena) { mountedEntry = undefined; receive(state); } });
  button("close").addEventListener("click", hide);
  overlay.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !button("close").disabled) { event.stopPropagation(); hide(); }
    if (event.key === "Tab") {
      const focusable = [...overlay.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled)")].filter(n => n.getClientRects().length);
      const first = focusable[0], last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  });
  const timer = window.setInterval(async () => {
    if (!bearer || polling || busy) return;
    polling = true;
    try { receive(await api<MatchState>("/state")); options.onConnectionChange?.(true); }
    catch { options.onConnectionChange?.(false); if (!overlay.hidden) message("Connection interrupted. Your running match continues; reconnect with the same wallet."); }
    finally { polling = false; }
  }, 150);
  render();
  return {
    open(nextMode: Mode) {
      mode = state.phase === "waiting" || state.phase === "playing" ? state.mode ?? nextMode : nextMode;
      lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      el("#match-title").textContent = mode === "play" ? "Play" : "Play with Friends";
      const code = new URLSearchParams(window.location.search).get("friends");
      if (code) el<HTMLInputElement>("[data-code]").value = code;
      overlay.hidden = false; render();
      if (!config) message("Paid matches are being set up. Wallet entry opens once the reward contract and match server are deployed.");
      button("close").focus();
    },
    dispose() { clearInterval(timer); wallet?.dispose(); overlay.remove(); },
  };
}
