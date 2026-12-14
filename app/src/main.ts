import "./ui/style.css";
import { arenaIdFromInvite, createArenaInvite, parseArenaId } from "./lib/zama/invite";
import { mountEscrowPanel } from "./ui/escrow-panel";
import { WalletSession, SEPOLIA_CHAIN_ID } from "./lib/zama/wallet-session";
import { readPublicConfig } from "./lib/zama/config";
import type { PublicConfig } from "./lib/zama/config";
import type { WalletProvider } from "./lib/zama/wallet-session";
import {
  ARENA_MAPS,
  DEFAULT_MAP_ID,
  getArenaMap,
  mapIdForArenaId,
  mapIdFromSearch,
  type ArenaMapId,
} from "./game/maps";
import { ArenaView, type ArenaRendererHandle } from "./game/arena-view";
import { createArenaRenderer } from "./game/fallback-board";
import { PracticeMatch, type TacticalAction } from "./game/practice-match";
import { SKINS } from "./game/character";
import { sfx } from "./game/sfx";
import { planningShortcut } from "./ui/planning-shortcuts";

type AppScreen = "title" | "practice" | "multiplayer";

document.body.classList.add("ephirum-shell");
const root = document.querySelector<HTMLDivElement>("#app");
if (!root) throw new Error("Missing application root");

// Initial map selection from ?map=<id> (public allowlist only) or default Ember Quarry.
let selectedMapId: ArenaMapId = mapIdFromSearch(window.location.search) ?? DEFAULT_MAP_ID;
let selectedSkin = 0;
let playerName = "YOU";
let activeScreen: AppScreen = "title";

const LOGO_SVG = `<svg width="0" height="0" aria-hidden="true" style="position:absolute"><filter id="logo-cutout" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 -1 0 1"/><feComposite in2="SourceAlpha" operator="in"/></filter></svg><img class="brand-mark" style="filter:url(#logo-cutout)" src="/ephirum-logo.png" width="64" height="64" alt="Ephirum">`;

function renderArenaCards(): string {
  return ARENA_MAPS.map((m) => {
    const selected = m.id === selectedMapId;
    return `
      <button
        type="button"
        class="picker-card${selected ? " is-selected" : ""}"
        data-map-id="${m.id}"
        aria-pressed="${selected ? "true" : "false"}"
      >
        <div class="picker-thumb-wrap">
          <img
            class="picker-thumb"
            src="${m.fallbackImage}"
            alt="${m.name} voxel arena preview"
            loading="eager"
          />
          <span class="picker-badge" ${selected ? "" : "hidden"}>SELECTED</span>
        </div>
        <div class="picker-meta">
          <strong class="picker-name">${m.name}</strong>
          <span class="picker-diff">${m.difference}</span>
        </div>
      </button>`;
  }).join("");
}

root.innerHTML = `
  <div id="hero-backdrop" class="hero-backdrop" data-map-id="${selectedMapId}">
    <div id="hero-stage" class="hero-stage" aria-hidden="true"></div>
    <img
      id="hero-fallback"
      class="hero-fallback"
      src="${getArenaMap(selectedMapId).fallbackImage}"
      alt="${getArenaMap(selectedMapId).name} voxel arena scene"
    />
    <div class="hero-vignette" aria-hidden="true"></div>
  </div>

  <!-- 1. TITLE SCREEN -->
  <section id="title-screen" class="ep-title-screen" aria-label="Ephirum title screen">
    <button
      id="sound-toggle"
      type="button"
      class="ep-mute-btn"
      aria-pressed="true"
      aria-label="Toggle audio"
    >Sound: Off</button>

    <div class="ep-title-center">
      <div class="ep-brand-lockup">
        ${LOGO_SVG}
        <h1 class="ep-logo-text">EPHIRUM</h1>
      </div>
      <p class="ep-tagline">Outmaneuver five rivals in simultaneous hidden-move voxel combat.</p>
      <div class="title-choices">
        <fieldset><legend>Character</legend><label class="player-name-label" for="player-name">Your name</label><div class="player-name-row"><input id="player-name" maxlength="24" placeholder="YOU" autocomplete="nickname"><button id="random-name" type="button"><svg class="random-cube" width="16" height="18" viewBox="0 0 16 18" aria-hidden="true"><path d="M8 1 15 5 8 9 1 5Z" fill="#ffb45c"/><path d="M1 5 8 9V17L1 13Z" fill="#d46618"/><path d="M8 9 15 5V13L8 17Z" fill="#984211"/><path d="M8 1 15 5V13L8 17 1 13V5ZM1 5 8 9 15 5M8 9V17" fill="none" stroke="#301708" stroke-width="1"/></svg><span>Random</span></button></div><div id="character-grid">${SKINS.slice(0, 3).map((skin, i) => `<button type="button" class="character-card" data-skin="${i}" aria-pressed="${i === 0}"><img src="/characters/${i}.png" alt=""><strong>${skin.name}</strong></button>`).join("")}</div></fieldset>
        <fieldset><legend>Map</legend><div id="inline-maps">${renderArenaCards()}</div></fieldset>
      </div>
      <div class="ep-title-actions">
        <button id="open-picker-btn" type="button" class="ep-btn ep-btn-primary ep-play-btn">Play</button>
        <button id="open-howto-btn" type="button" class="ep-link-btn">How to Play</button>
      </div>
    </div>
  </section>

  <!-- 2. COMPACT ARENA PICKER -->
  <div id="picker-overlay" class="ep-overlay" role="dialog" aria-modal="true" aria-labelledby="picker-title" hidden>
    <div class="ep-dialog ep-picker-dialog">
      <div class="ep-dialog-head">
        <h2 id="picker-title">Choose Arena</h2>
        <button id="close-picker-btn" type="button" class="ep-icon-btn" aria-label="Close arena picker">×</button>
      </div>
      <div id="picker-grid" class="picker-grid" role="group" aria-label="Playable arenas">

      </div>
      <div class="ep-picker-actions">
        <button id="start-practice-btn" type="button" class="ep-btn ep-btn-primary">Start Practice</button>
        <button id="enter-multiplayer-btn" type="button" class="ep-btn ep-btn-secondary">Join Sepolia Match</button>
      </div>
    </div>
  </div>

  <!-- 3. HOW TO PLAY (3 STEPS, ACTUAL CONTROLS) -->
  <div id="howto-overlay" class="ep-overlay" role="dialog" aria-modal="true" aria-labelledby="howto-title" hidden>
    <div class="ep-dialog ep-howto-dialog">
      <div class="ep-dialog-head">
        <h2 id="howto-title">How to Play</h2>
        <button id="close-howto-btn" type="button" class="ep-icon-btn" aria-label="Close how to play">×</button>
      </div>
      <ol class="ep-howto-steps">
        <li>
          <span class="ep-step-num">1</span>
          <div>
            <strong>Move one tile each round</strong>
            <p>Press <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrow keys (or tap the D-pad). Rock walls and arena edges hold your position.</p>
          </div>
        </li>
        <li>
          <span class="ep-step-num">2</span>
          <div>
            <strong>Strike or hold your ground</strong>
            <p>Press <kbd>F</kbd> to melee every rival within 1 tile after moves resolve, or <kbd>Space</kbd> to wait.</p>
          </div>
        </li>
        <li>
          <span class="ep-step-num">3</span>
          <div>
            <strong>Hunt through the fog</strong>
            <p>Only rivals within 2 tiles are visible. Reach the arena beacon or outlast all five rivals to win.</p>
          </div>
        </li>
      </ol>
      <div class="ep-picker-actions">
        <button id="howto-play-btn" type="button" class="ep-btn ep-btn-primary">Play</button>
      </div>
    </div>
  </div>

  <!-- 4. PLAYABLE PRACTICE MATCH SCREEN -->
  <section id="practice-screen" class="ep-match-screen" aria-label="Practice match" hidden>
    <header class="ep-hud-bar">
      <div class="ep-hud-left">
        <button id="practice-back-btn" type="button" class="ep-btn ep-btn-ghost ep-btn-sm">Title</button>
        <span id="practice-map-badge" class="ep-pill ep-pill-accent">Ember Quarry</span>
        <span class="ep-pill">Offline Practice</span>
      </div>
      <div class="ep-hud-right">
        <span id="practice-pos-pill" class="ep-pill">Pos (0,6)</span>
        <span id="practice-round-pill" class="ep-pill">Round 1</span>
        <span id="practice-hp-pill" class="ep-pill ep-pill-hp">HP 3/3</span>
        <button id="practice-sound-btn" type="button" class="ep-btn ep-btn-ghost ep-btn-sm" aria-pressed="true">Muted</button>
      </div>
    </header>

    <div class="ep-practice-layout">
      <div class="ep-board-shell">
        <div id="practice-stage" class="ep-practice-stage" data-map-id="${selectedMapId}"></div>
        <div id="practice-round-end" class="ep-round-end" role="status" aria-live="polite" hidden>
          <div class="ep-round-end-card">
            <h2 id="practice-end-title">Victory</h2>
            <p id="practice-end-summary"></p>
            <div id="practice-end-reveal" class="ep-end-reveal"></div>
            <div class="ep-picker-actions">
              <button id="rematch-btn" type="button" class="ep-btn ep-btn-primary">Rematch</button>
              <button id="switch-arena-btn" type="button" class="ep-btn ep-btn-secondary">Switch Arena</button>
            </div>
          </div>
        </div>
      </div>

      <div class="ep-practice-controls">
        <p id="practice-status" class="ep-status-bar" role="status" aria-live="polite">
          Move with WASD/Arrows, Melee with F, or Wait with Space.
        </p>
        <p id="practice-objective-line" class="ep-objective-line"></p>
        <div class="ep-tactical-pad" role="group" aria-label="Tactical controls">
          <div class="ep-dpad">
            <span class="ep-dpad-spacer"></span>
            <button type="button" class="ep-pad-btn" data-practice-action="1" aria-label="Move North">↑ N</button>
            <span class="ep-dpad-spacer"></span>
            <button type="button" class="ep-pad-btn" data-practice-action="4" aria-label="Move West">← W</button>
            <button type="button" class="ep-pad-btn ep-pad-wait" data-practice-action="0" aria-label="Wait">Wait</button>
            <button type="button" class="ep-pad-btn" data-practice-action="2" aria-label="Move East">E →</button>
            <span class="ep-dpad-spacer"></span>
            <button type="button" class="ep-pad-btn" data-practice-action="3" aria-label="Move South">↓ S</button>
            <span class="ep-dpad-spacer"></span>
          </div>
          <div class="ep-action-col">
            <button type="button" class="ep-btn ep-btn-primary ep-melee-btn" data-practice-action="5">Melee (F)</button>
            <button type="button" class="ep-btn ep-btn-ghost ep-btn-sm" id="practice-howto-btn">Controls</button>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- 5. EXISTING SEPOLIA MULTIPLAYER GAME SCREEN -->
  <section id="multiplayer-screen" class="ep-mp-screen" aria-label="Sepolia multiplayer match" hidden>
    <main class="ep-mp-main">
      <header class="ep-mp-header">
        <div class="ep-hud-left">
          <button id="mp-back-btn" type="button" class="ep-btn ep-btn-ghost ep-btn-sm">Title</button>
          <span id="mp-map-badge" class="ep-pill ep-pill-accent">Ember Quarry</span>
          <span class="ep-pill">Sepolia FHE Match</span>
        </div>
        <button id="mp-switch-arena-btn" type="button" class="ep-btn ep-btn-secondary ep-btn-sm">Change Arena</button>
      </header>

      <div class="ep-mp-intro">
        <div class="ep-brand-inline">
          ${LOGO_SVG}
          <h2>Ephirum — Sepolia Multiplayer</h2>
        </div>
        <p>Six-player simultaneous-turn fog-of-war arena on Ethereum Sepolia using Zama FHE encryption and ERC-7984 test tokens.</p>
      </div>

      <section class="ep-mp-card" aria-label="Wallet connection">
        <div class="ep-mp-row">
          <button id="connect-wallet" type="button" class="ep-btn ep-btn-primary">Connect wallet</button>
          <button id="switch-chain" type="button" class="ep-btn ep-btn-secondary" hidden>Switch to Sepolia</button>
        </div>
        <p id="wallet-status" role="status" aria-live="polite">Wallet disconnected. No transactions are enabled.</p>
      </section>

      <section class="ep-mp-card" aria-label="Authorized arena view">
        <h3>Authorized Planning View</h3>
        <p class="ep-muted-copy">Only your authorized snapshot is decrypted. Hidden opponents carry no coordinates into the renderer.</p>
        <div class="ep-mp-form-row">
          <label>Arena ID <input id="arena-id" inputmode="numeric" pattern="[0-9]+" value="1" maxlength="78"></label>
          <button id="load-view" type="button" class="ep-btn ep-btn-primary" disabled>View my planning snapshot</button>
          <button id="clear-view" type="button" class="ep-btn ep-btn-ghost">Clear private view</button>
          <button id="refresh-public" type="button" class="ep-btn ep-btn-secondary" disabled>Refresh public arena</button>
          <button id="share-arena" type="button" class="ep-btn ep-btn-ghost">Create arena invite link</button>
        </div>
        <label>Public invite <input id="arena-invite" type="text" readonly aria-describedby="invite-status"></label>
        <p id="invite-status" role="status">Share this public arena-only link so another player loads the same arena.</p>
        <pre id="public-arena" style="white-space:pre-wrap;overflow-wrap:anywhere" aria-live="polite">No public arena loaded.</pre>
        <p id="view-status" role="status" aria-live="polite">No deployment configured.</p>
        <div id="arena-view" class="ep-mp-arena-view" data-map-id="${selectedMapId}"></div>
      </section>

      <section id="escrow-panel" class="ep-mp-card" aria-label="Test-token transactions"></section>

      <details id="game-tutorial" class="ep-mp-card">
        <summary>How Sepolia matches work — rules and stages</summary>
        <ol>
          <li>Connect an Ethereum wallet on Sepolia. Test tokens have no monetary value.</li>
          <li>Mint test tokens, read the permanent-reveal disclosure, authorize entry spending, request a seat with 10 test tokens, then verify your seat's funding proof.</li>
          <li>Six distinct confirmed, funded wallets are required to start. Prepare all six authorized views before planning opens.</li>
          <li>Load only your authorized planning snapshot. Hidden opponents have no displayed coordinates.</li>
          <li>Choose wait, one-tile move, or melee attack. Melee hits living opponents within Manhattan distance 1 after moves.</li>
          <li>Lock actions after six submissions or the 90-second deadline, resolve six moves then six damage stages, and verify the outcome proof. Round 8 onward adds 1 HP sudden death.</li>
          <li>A verified sole survivor claims the deposited prize; draws and cancellations refund actual receipts.</li>
        </ol>
      </details>
    </main>
  </section>
`;

// ───────────── Element refs ─────────────
const heroBackdrop = root.querySelector<HTMLDivElement>("#hero-backdrop")!;
const heroStage = root.querySelector<HTMLDivElement>("#hero-stage")!;
const heroFallback = root.querySelector<HTMLImageElement>("#hero-fallback")!;
const titleScreen = root.querySelector<HTMLElement>("#title-screen")!;
const pickerOverlay = root.querySelector<HTMLDivElement>("#picker-overlay")!;
const pickerGrid = root.querySelector<HTMLDivElement>("#picker-grid")!;
const howtoOverlay = root.querySelector<HTMLDivElement>("#howto-overlay")!;
const practiceScreen = root.querySelector<HTMLElement>("#practice-screen")!;
const practiceStage = root.querySelector<HTMLDivElement>("#practice-stage")!;
const practiceMapBadge = root.querySelector<HTMLSpanElement>("#practice-map-badge")!;
const practicePosPill = root.querySelector<HTMLSpanElement>("#practice-pos-pill")!;
const practiceRoundPill = root.querySelector<HTMLSpanElement>("#practice-round-pill")!;
const practiceHpPill = root.querySelector<HTMLSpanElement>("#practice-hp-pill")!;
const practiceStatus = root.querySelector<HTMLParagraphElement>("#practice-status")!;
const practiceObjectiveLine = root.querySelector<HTMLParagraphElement>("#practice-objective-line")!;
const practiceRoundEnd = root.querySelector<HTMLDivElement>("#practice-round-end")!;
const practiceEndTitle = root.querySelector<HTMLHeadingElement>("#practice-end-title")!;
const practiceEndSummary = root.querySelector<HTMLParagraphElement>("#practice-end-summary")!;
const practiceEndReveal = root.querySelector<HTMLDivElement>("#practice-end-reveal")!;
const soundToggle = root.querySelector<HTMLButtonElement>("#sound-toggle")!;
const practiceSoundBtn = root.querySelector<HTMLButtonElement>("#practice-sound-btn")!;

const mpScreen = root.querySelector<HTMLElement>("#multiplayer-screen")!;
const mpMapBadge = root.querySelector<HTMLSpanElement>("#mp-map-badge")!;
const connect = root.querySelector<HTMLButtonElement>("#connect-wallet")!;
const switchChain = root.querySelector<HTMLButtonElement>("#switch-chain")!;
const status = root.querySelector<HTMLParagraphElement>("#wallet-status")!;
const loadView = root.querySelector<HTMLButtonElement>("#load-view")!;
const clearView = root.querySelector<HTMLButtonElement>("#clear-view")!;
const arenaId = root.querySelector<HTMLInputElement>("#arena-id")!;
const viewStatus = root.querySelector<HTMLParagraphElement>("#view-status")!;
const arenaContainer = root.querySelector<HTMLDivElement>("#arena-view")!;
const inviteInput = root.querySelector<HTMLInputElement>("#arena-invite")!;
const inviteStatus = root.querySelector<HTMLParagraphElement>("#invite-status")!;
const refreshPublic = root.querySelector<HTMLButtonElement>("#refresh-public")!;
const publicState = root.querySelector<HTMLPreElement>("#public-arena")!;

// ───────────── Hero scene + fallback management ─────────────
let heroRenderer: ArenaView | null = null;
let heroFade = 0;

function shouldUseHeroFallback(): boolean {
  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return reducedMotion;
}

function showHeroFallback(mapId: ArenaMapId): void {
  cancelAnimationFrame(heroFade);
  heroRenderer?.dispose();
  heroRenderer = null;
  heroStage.hidden = true;
  heroFallback.src = getArenaMap(mapId).fallbackImage;
  heroFallback.alt = `${getArenaMap(mapId).name} voxel arena scene`;
  heroFallback.hidden = false;
  heroFallback.style.opacity = "1";
  heroBackdrop.dataset.mode = "fallback";
}

function fadeHeroPoster(): void {
  cancelAnimationFrame(heroFade);
  heroFade = requestAnimationFrame(() => {
    heroFallback.style.opacity = "0";
  });
}

function mountHeroScene(): void {
  const map = getArenaMap(selectedMapId);
  heroBackdrop.dataset.mapId = map.id;
  heroFallback.src = map.fallbackImage;
  heroFallback.alt = `${map.name} voxel arena scene`;

  if (activeScreen !== "title") {
    heroRenderer?.dispose();
    heroRenderer = null;
    heroBackdrop.hidden = true;
    return;
  }

  heroBackdrop.hidden = false;
  if (shouldUseHeroFallback()) {
    showHeroFallback(map.id);
    return;
  }

  if (heroRenderer && !shouldUseHeroFallback()) {
    heroFallback.src = heroRenderer.captureDataUrl();
    heroFallback.hidden = false;
    heroFallback.style.opacity = "1";
  }
  heroStage.hidden = false;
  if (heroRenderer) {
    heroRenderer.setMap(map.id);
    heroRenderer.render(new PracticeMatch(map.id).getAuthorizedView(), { ownSkin: selectedSkin, ownName: playerName });
    fadeHeroPoster();
    heroBackdrop.dataset.mode = "webgl";
    return;
  }

  try {
    heroRenderer = new ArenaView(heroStage, {
      mapId: map.id,
      mode: "hero",
      reducedMotion: false,
      showObjective: false,
    });
    heroRenderer.render(new PracticeMatch(map.id).getAuthorizedView(), { ownSkin: selectedSkin, ownName: playerName });
    fadeHeroPoster();
    heroBackdrop.dataset.mode = "webgl";
  } catch {
    showHeroFallback(map.id);
  }
}

window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => mountHeroScene());

window.addEventListener("resize", () => {
  if (activeScreen === "title") {
    const wantFallback = shouldUseHeroFallback();
    if (wantFallback && heroRenderer) showHeroFallback(selectedMapId);
    else if (!wantFallback && !heroRenderer && heroBackdrop.dataset.mode !== "webgl") {
      mountHeroScene();
    }
  }
});

// ───────────── Sound toggle (muted by default) ─────────────
function syncSoundButtons(): void {
  const isMuted = sfx.muted;
  soundToggle.textContent = isMuted ? "Sound: Off" : "Sound: On";
  soundToggle.setAttribute("aria-pressed", String(isMuted));
  practiceSoundBtn.textContent = isMuted ? "Muted" : "Sound On";
  practiceSoundBtn.setAttribute("aria-pressed", String(isMuted));
}

function toggleSound(): void {
  sfx.toggle();
  syncSoundButtons();
  if (!sfx.muted) sfx.click();
}

soundToggle.addEventListener("click", toggleSound);
practiceSoundBtn.addEventListener("click", toggleSound);
syncSoundButtons();

// ───────────── Map Selection & Screen Switching ─────────────
function setSelectedMap(mapId: ArenaMapId): void {
  selectedMapId = getArenaMap(mapId).id;
  const map = getArenaMap(selectedMapId);
  heroBackdrop.dataset.mapId = map.id;
  practiceStage.dataset.mapId = map.id;
  arenaContainer.dataset.mapId = map.id;
  practiceMapBadge.textContent = map.name;
  mpMapBadge.textContent = map.name;

  for (const card of root!.querySelectorAll<HTMLButtonElement>(".picker-card")) {
    const isSel = card.dataset.mapId === selectedMapId;
    card.classList.toggle("is-selected", isSel);
    card.setAttribute("aria-pressed", String(isSel));
    const badge = card.querySelector<HTMLElement>(".picker-badge");
    if (badge) badge.hidden = !isSel;
  }

  if (activeScreen === "title") {
    mountHeroScene();
  }
}

function showScreen(screen: AppScreen): void {
  activeScreen = screen;
  titleScreen.hidden = screen !== "title";
  practiceScreen.hidden = screen !== "practice";
  mpScreen.hidden = screen !== "multiplayer";
  pickerOverlay.hidden = true;
  howtoOverlay.hidden = true;

  document.body.classList.toggle("ephirum-client", screen === "multiplayer");

  if (screen !== "practice") {
    disposePractice();
  }
  mountHeroScene();
}

// ───────────── Picker & How-to-Play Overlays ─────────────
function openPicker(): void {
  pickerGrid.innerHTML = renderArenaCards();
  howtoOverlay.hidden = true;
  pickerOverlay.hidden = false;
  if (!sfx.muted) sfx.click();
}

function openHowto(): void {
  pickerOverlay.hidden = true;
  howtoOverlay.hidden = false;
  if (!sfx.muted) sfx.click();
}

root.querySelector<HTMLButtonElement>("#open-picker-btn")!.addEventListener("click", () => startPractice(selectedMapId));
root.querySelector<HTMLButtonElement>("#open-howto-btn")!.addEventListener("click", openHowto);
root.querySelector<HTMLButtonElement>("#close-picker-btn")!.addEventListener("click", () => {
  pickerOverlay.hidden = true;
});
root.querySelector<HTMLButtonElement>("#close-howto-btn")!.addEventListener("click", () => {
  howtoOverlay.hidden = true;
});
root.querySelector<HTMLButtonElement>("#howto-play-btn")!.addEventListener("click", () => startPractice(selectedMapId));
root.querySelector<HTMLButtonElement>("#practice-howto-btn")!.addEventListener("click", openHowto);

pickerOverlay.addEventListener("click", (e) => {
  if (e.target === pickerOverlay) pickerOverlay.hidden = true;
});
howtoOverlay.addEventListener("click", (e) => {
  if (e.target === howtoOverlay) howtoOverlay.hidden = true;
});

root.addEventListener("click", (e) => {
  const card = (e.target as HTMLElement).closest<HTMLButtonElement>(".picker-card");
  if (!card?.dataset.mapId) return;
  setSelectedMap(card.dataset.mapId as ArenaMapId);
  if (!sfx.muted) sfx.click();
});

root.querySelector("#character-grid")!.addEventListener("click", (e) => {
  const card = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-skin]");
  if (!card) return;
  selectedSkin = Number(card.dataset.skin);
  for (const button of root!.querySelectorAll<HTMLElement>("button[data-skin]")) button.setAttribute("aria-pressed", String(Number(button.dataset.skin) === selectedSkin));
  mountHeroScene();
});

const nameInput = root.querySelector<HTMLInputElement>("#player-name")!;
nameInput.addEventListener("input", () => {
  playerName = nameInput.value.trim().slice(0, 24) || "YOU";
  mountHeroScene();
});
root.querySelector("#random-name")!.addEventListener("click", () => {
  const names = ["Ember Fox", "Frost Owl", "Moss Knight", "Copper Comet", "Amber Wolf", "Snow Sparrow"];
  const choices = names.filter(name => name !== nameInput.value);
  nameInput.value = choices[Math.floor(Math.random() * choices.length)];
  nameInput.dispatchEvent(new Event("input"));
});

// ───────────── Practice Mode Controller ─────────────
let practiceMatch: PracticeMatch | null = null;
let practiceRenderer: ArenaRendererHandle | null = null;

function disposePractice(): void {
  practiceRenderer?.dispose();
  practiceRenderer = null;
  practiceMatch = null;
  practiceRoundEnd.hidden = true;
}

function renderPracticeHud(
  round: number,
  x: number,
  y: number,
  hp: number,
  message: string,
): void {
  const map = getArenaMap(selectedMapId);
  const obj = map.practiceEntry.objective;
  practiceMapBadge.textContent = map.name;
  practicePosPill.textContent = `Pos (${x},${y})`;
  if (round >= 8) {
    practiceRoundPill.textContent = `Round ${round} · SUDDEN DEATH`;
    practiceRoundPill.classList.add("ep-pill-hp");
  } else if (round === 7) {
    practiceRoundPill.textContent = `Round 7 · SD Next`;
    practiceRoundPill.classList.remove("ep-pill-hp");
  } else {
    practiceRoundPill.textContent = `Round ${round}`;
    practiceRoundPill.classList.remove("ep-pill-hp");
  }
  practiceHpPill.textContent = `HP ${hp}/3`;
  practiceStatus.textContent = message;
  practiceObjectiveLine.textContent = `Objective: Reach ${obj.label} (${obj.x}, ${obj.y}) or outlast all 5 rivals. Sudden death (-1 HP/rd) starts Round 8.`;
}

function startPractice(mapId: ArenaMapId): void {
  setSelectedMap(mapId);
  showScreen("practice");
  disposePractice();
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }

  const map = getArenaMap(selectedMapId);
  practiceStage.dataset.mapId = map.id;
  practiceStage.dataset.skin = String(selectedSkin);
  practiceMatch = new PracticeMatch(map.id);
  practiceRenderer = createArenaRenderer(practiceStage, {
    mapId: map.id,
    mode: "tactical",
    showObjective: true,
  });
  practiceStage.dataset.renderer = practiceRenderer.isFallback ? "2d-fallback" : "webgl";

  const initialView = practiceMatch.getAuthorizedView();
  practiceRenderer.render(initialView, { ownFacing: practiceMatch.currentFacing, ownSkin: selectedSkin, ownName: playerName });
  renderPracticeHud(
    1,
    initialView.own.x,
    initialView.own.y,
    initialView.own.hp,
    `Spawned at (${initialView.own.x}, ${initialView.own.y}) in ${map.name}. Move (WASD/Arrows), Melee (F), or Wait (Space).`,
  );
  if (!sfx.muted) sfx.beep(false);
}

function handlePracticeAction(action: TacticalAction): void {
  if (activeScreen !== "practice" || !practiceMatch || !practiceRenderer) return;
  if (practiceMatch.currentOutcome !== "ongoing") return;

  const result = practiceMatch.step(action);
  practiceRenderer.render(result.view, { ownFacing: result.ownFacing, ownSkin: selectedSkin, ownName: playerName });
  renderPracticeHud(
    result.round,
    result.view.own.x,
    result.view.own.y,
    result.view.own.hp,
    result.message,
  );

  if (!sfx.muted) {
    if (result.outcome === "victory-objective" || result.outcome === "victory-elimination") sfx.win();
    else if (result.outcome === "defeat" || result.outcome === "draw") sfx.death();
    else if (result.hitTargetCount > 0) sfx.hit();
    else if (result.tookDamage > 0) sfx.hurt();
    else if (action === 5) sfx.swing();
    else sfx.step();
  }

  if (result.outcome !== "ongoing") {
    practiceEndTitle.textContent =
      result.outcome === "victory-objective" || result.outcome === "victory-elimination"
        ? "Victory"
        : result.outcome === "draw"
          ? "Draw"
          : "Defeated";
    practiceEndSummary.textContent = result.message;
    if (result.terminalReveal) {
      practiceEndReveal.innerHTML =
        `<p class="ep-reveal-heading">Post-round reveal (positions hidden during play):</p>` +
        `<div class="ep-reveal-list">${result.terminalReveal
          .map(
            (s) =>
              `<span>${s.seat === 0 ? "YOU" : `P${s.seat + 1}`}: (${s.x},${s.y}) · ${s.hp} HP</span>`,
          )
          .join("")}</div>`;
    } else {
      practiceEndReveal.innerHTML = "";
    }
    practiceRoundEnd.hidden = false;
  }
}

for (const btn of root.querySelectorAll<HTMLButtonElement>("[data-practice-action]")) {
  btn.addEventListener("click", () => {
    const action = Number(btn.dataset.practiceAction) as TacticalAction;
    handlePracticeAction(action);
  });
}

const PRACTICE_KEY_TO_ACTION: Readonly<Record<string, TacticalAction>> = {
  wait: 0,
  north: 1,
  east: 2,
  south: 3,
  west: 4,
  attack: 5,
};

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!pickerOverlay.hidden) pickerOverlay.hidden = true;
    else if (!howtoOverlay.hidden) howtoOverlay.hidden = true;
    return;
  }
  if (activeScreen !== "practice" || !pickerOverlay.hidden || !howtoOverlay.hidden) return;
  const target = event.target;
  const editing =
    target instanceof HTMLElement &&
    (target.isContentEditable || !!target.closest("input,textarea,select,[role=textbox]"));
  const shortcut = planningShortcut(event, editing);
  if (!shortcut) return;
  if (shortcut === "wait" && target instanceof HTMLElement && target.closest("button,a")) return;
  event.preventDefault();
  handlePracticeAction(PRACTICE_KEY_TO_ACTION[shortcut]);
});

root.querySelector<HTMLButtonElement>("#start-practice-btn")!.addEventListener("click", () => {
  startPractice(selectedMapId);
});

root.querySelector<HTMLButtonElement>("#rematch-btn")!.addEventListener("click", () => {
  if (!practiceMatch || !practiceRenderer) {
    startPractice(selectedMapId);
    return;
  }
  practiceRoundEnd.hidden = true;
  const initialView = practiceMatch.reset();
  practiceRenderer.render(initialView, { ownFacing: practiceMatch.currentFacing, ownSkin: selectedSkin, ownName: playerName });
  const map = getArenaMap(selectedMapId);
  renderPracticeHud(
    1,
    initialView.own.x,
    initialView.own.y,
    initialView.own.hp,
    `Rematch started in ${map.name} at (${initialView.own.x}, ${initialView.own.y}).`,
  );
  if (!sfx.muted) sfx.beep(false);
});

root.querySelector<HTMLButtonElement>("#switch-arena-btn")!.addEventListener("click", () => showScreen("title"));
root.querySelector<HTMLButtonElement>("#practice-back-btn")!.addEventListener("click", () => {
  showScreen("title");
});

// ───────────── Existing Sepolia Multiplayer Flow (Preserved) ─────────────
root.querySelector<HTMLButtonElement>("#enter-multiplayer-btn")!.addEventListener("click", () => {
  showScreen("multiplayer");
  setSelectedMap(selectedMapId);
});

root.querySelector<HTMLButtonElement>("#mp-back-btn")!.addEventListener("click", () => {
  showScreen("title");
});

root.querySelector<HTMLButtonElement>("#mp-switch-arena-btn")!.addEventListener("click", openPicker);

let config: Readonly<PublicConfig> | undefined;
try {
  config = readPublicConfig(import.meta.env);
  viewStatus.textContent =
    "Sepolia configuration loaded. Connect a participating wallet to request its planning snapshot.";
} catch {
  /* Missing configuration must keep the viewer disabled, never fabricate a match. */
}

root.querySelector<HTMLButtonElement>("#share-arena")!.addEventListener("click", () => {
  try {
    inviteInput.value = createArenaInvite(window.location.href, arenaId.value);
    inviteInput.select();
    inviteStatus.textContent =
      "Select and copy this public arena-only link. Both players need the same independently trusted deployment.";
  } catch {
    inviteInput.value = "";
    inviteStatus.textContent = "Enter a valid arena ID before creating an invite.";
  }
});

let publicVersion = 0;
const clearPublic = () => {
  publicVersion++;
  publicState.textContent = "No public arena loaded.";
};

const applyInvite = () => {
  clearPublic();
  clearView.click();
  try {
    const invited = arenaIdFromInvite(window.location.hash);
    if (invited !== null) {
      arenaId.value = invited.toString();
      const explicitMap = mapIdFromSearch(window.location.search);
      setSelectedMap(explicitMap ?? mapIdForArenaId(invited));
      showScreen("multiplayer");
    }
  } catch {
    inviteStatus.textContent =
      "Invalid invite. Only one public arena ID is accepted; RPC, contract and credential fields are rejected.";
  }
};
window.addEventListener("hashchange", applyInvite);

arenaId.addEventListener("input", () => {
  clearPublic();
  clearView.click();
  inviteInput.value = "";
  try {
    const parsed = parseArenaId(arenaId.value);
    if (!mapIdFromSearch(window.location.search)) {
      setSelectedMap(mapIdForArenaId(parsed));
    }
  } catch {
    /* keep current map while editing */
  }
});

refreshPublic.disabled = !config;
refreshPublic.addEventListener("click", async () => {
  if (!config || refreshPublic.disabled) return;
  refreshPublic.disabled = true;
  const version = ++publicVersion;
  const selection = arenaId.value;
  publicState.textContent = "Loading public arena…";
  try {
    const id = parseArenaId(arenaId.value);
    const { loadPublicArena, PHASE_NAMES, describePublicResult } = await import(
      "./lib/zama/public-arena"
    );
    const state = await loadPublicArena(config, id);
    if (version !== publicVersion || selection !== arenaId.value) return;
    publicState.textContent = [
      `Arena ${id} (${getArenaMap(selectedMapId).name}) — ${PHASE_NAMES[state.phase]} — round ${state.round} — block ${state.block}`,
      `Seats ${state.players.length}/6; lobby expiry ${state.lobbyDeadline}; planning deadline ${state.planningDeadline} (Unix seconds)`,
      `RPC-reported result (not replay-verified): ${describePublicResult(state)}`,
      ...state.players.map(
        (player) =>
          `Seat ${player.seat}: ${player.address} | funded ${player.funded} | confirmed ${player.confirmed} | submitted ${player.submitted} | refunded ${player.refunded}`,
      ),
    ].join("\n");
  } catch {
    if (version === publicVersion && selection === arenaId.value)
      publicState.textContent =
        "Public arena unavailable. Check configuration, arena ID and RPC; no private fallback is shown.";
  } finally {
    refreshPublic.disabled = !config;
  }
});

const injected = (window as Window & { ethereum?: WalletProvider }).ethereum;
if (
  !injected ||
  typeof injected.request !== "function" ||
  typeof injected.on !== "function" ||
  typeof injected.removeListener !== "function"
) {
  connect.disabled = true;
  status.textContent =
    "No compatible wallet found. Install an Ethereum wallet to connect. No transactions are enabled.";
} else {
  let viewer: { refresh(id: bigint): Promise<bigint>; dispose(): void } | undefined;
  let viewerVersion = 0;
  let escrow: ReturnType<typeof mountEscrowPanel> | undefined;
  const session = new WalletSession(injected, () => {
    viewerVersion++;
    escrow?.reset();
    viewer?.dispose();
    viewer = undefined;
    loadView.disabled = true;
    viewStatus.textContent = config
      ? "Identity cleared. Reconnect before loading a view."
      : "No deployment configured.";
    status.textContent =
      "Wallet identity cleared. Reconnect to continue. No transactions are enabled.";
    switchChain.hidden = true;
  });
  escrow = mountEscrowPanel(
    root.querySelector<HTMLElement>("#escrow-panel")!,
    config,
    injected as Parameters<typeof mountEscrowPanel>[2],
    session,
    () => parseArenaId(arenaId.value),
  );
  let busy = false;
  const perform = async (operation: () => Promise<void>) => {
    if (busy) return;
    busy = true;
    connect.disabled = switchChain.disabled = true;
    try {
      await operation();
    } catch {
      status.textContent =
        "Wallet request failed, was rejected, or identity changed. Retry connecting. No transactions are enabled.";
    } finally {
      busy = false;
      connect.disabled = switchChain.disabled = false;
    }
  };
  connect.addEventListener("click", () =>
    void perform(async () => {
      const identity = await session.connect();
      switchChain.hidden = identity.chainId === SEPOLIA_CHAIN_ID;
      loadView.disabled = !config || identity.chainId !== SEPOLIA_CHAIN_ID;
      escrow?.refreshState();
      status.textContent =
        identity.chainId === SEPOLIA_CHAIN_ID
          ? `Connected ${identity.account} on Sepolia. Use the arena controls to create or join a test match.`
          : "Wrong network. Switch to Ethereum Sepolia, then reconnect. No transactions are enabled.";
    }),
  );
  switchChain.addEventListener("click", () =>
    void perform(async () => {
      await session.switchToSepolia();
      status.textContent =
        "Network switch requested. Reconnect to verify Sepolia. No transactions are enabled.";
    }),
  );
  loadView.addEventListener("click", () =>
    void perform(async () => {
      if (!config) return;
      loadView.disabled = true;
      const requestedVersion = ++viewerVersion;
      try {
        const requestedArenaId = parseArenaId(arenaId.value);
        viewStatus.textContent = "Checking deployment and requesting your authorized snapshot…";
        if (!viewer) {
          const { openAuthorizedViewer } = await import("./lib/zama/authorized-viewer");
          viewer = await openAuthorizedViewer(
            arenaContainer,
            config,
            injected as Parameters<typeof openAuthorizedViewer>[2],
            session,
            selectedMapId,
          );
          if (requestedVersion !== viewerVersion) throw new Error("View cancelled");
        }
        const round = await viewer.refresh(requestedArenaId);
        viewStatus.textContent = `Historical authorized snapshot: round ${round}. Refresh to check current planning state.`;
      } catch {
        viewer?.dispose();
        viewer = undefined;
        viewStatus.textContent =
          "View unavailable: check configuration, membership, planning phase and wallet authorization. No private fallback is shown.";
      } finally {
        loadView.disabled = !config || session.snapshot().chainId !== SEPOLIA_CHAIN_ID;
      }
    }),
  );
  clearView.addEventListener("click", () => {
    viewerVersion++;
    viewer?.dispose();
    viewer = undefined;
    viewStatus.textContent = "Private view cleared.";
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      viewerVersion++;
      viewer?.dispose();
      viewer = undefined;
    }
  });
  window.addEventListener("pagehide", (event) => {
    viewerVersion++;
    viewer?.dispose();
    viewer = undefined;
    disposePractice();
    heroRenderer?.dispose();
    heroRenderer = null;
    if (!event.persisted) {
      escrow?.dispose();
      session.dispose();
    }
  });
}

// Boot initial route
applyInvite();
if (activeScreen === "title") {
  setSelectedMap(selectedMapId);
  mountHeroScene();
}
