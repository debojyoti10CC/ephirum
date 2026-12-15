import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// Capture the actual production build. No wallet, RPC, or paid-match state is mocked.
const appRoot = fileURLToPath(new URL('..', import.meta.url));
const output = resolve(appRoot, '../docs/screenshots');
await mkdir(output, { recursive: true });
const server = await preview({ root: appRoot, preview: { host: '127.0.0.1', port: 0, strictPort: true } });
const base = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const captures = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  // Throttle only this capture browser so software WebGL leaves time for screenshots.
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => raf(time => setTimeout(() => callback(time), 180));
  });
  const shot = async (name, description) => {
    console.log(`Capturing ${name}`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    // Pause new render frames while Chromium reads the software WebGL framebuffer.
    await page.evaluate(() => {
      window.__captureRaf = window.requestAnimationFrame;
      window.__captureFrames = [];
      window.requestAnimationFrame = cb => { window.__captureFrames.push(cb); return 0; };
    });
    try {
      await page.waitForTimeout(150);
      await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true, timeout: 60_000 });
    } finally {
      await page.evaluate(() => {
        window.requestAnimationFrame = window.__captureRaf;
        for (const callback of window.__captureFrames) window.requestAnimationFrame(callback);
        delete window.__captureRaf; delete window.__captureFrames;
      });
    }
    captures.push({ file: `${name}.png`, description });
  };
  await page.goto(`${base}/?seed=4242`);
  await page.locator('#hero-stage canvas').waitFor();
  await page.waitForTimeout(700);
  await shot('01-title', 'Title, character customization and four map choices');
  await page.locator('#open-howto-btn').click();
  await shot('02-how-to-play', 'How to Play dialog');
  await page.locator('#close-howto-btn').click();
  await page.locator('#open-picker-btn').click();
  await shot('03-play-lobby', 'Public Play lobby; actual build configuration, no wallet connected');
  await page.locator('[data-close]').click();
  await page.locator('#open-sepolia-btn').click();
  await shot('04-friends-lobby', 'Play with Friends lobby; no wallet connected');
  await page.locator('[data-close]').click();
  for (const map of ['christmas-village', 'winter-ridge', 'frostpeak-ruins', 'ember-keep']) {
    await page.locator(`#inline-maps [data-practice-map-id="${map}"]`).click();
    await page.locator('#open-howto-btn').click();
    await page.locator('#howto-play-btn').click();
    await page.locator('#practice-stage canvas').waitFor();
    await page.waitForFunction(() => document.querySelector('[data-banner]')?.style.opacity === '0');
    await shot(`practice-${map}`, `Offline Practice on ${map}; one human and five bots`);
    if (map === 'christmas-village') {
      await page.keyboard.press('h');
      await shot('05-in-game-help', 'In-game controls and survival guide');
      await page.keyboard.press('h');
    }
    if (map === 'ember-keep') {
      // Advance the local simulation clock, using real border damage to finish the match.
      await page.evaluate(() => {
        const { engine } = window.__ephirumPractice;
        const original = engine.nowSecs.bind(engine);
        let elapsed = 0;
        engine.nowSecs = () => original() + elapsed;
        for (let n = 0; n < 300 && engine.getArena().status === 2; n++) { elapsed += 2; engine.tick(); }
      });
      await page.locator('#practice-round-end').waitFor({ state: 'visible' });
      await shot('06-results', 'Offline results, reached through accelerated local simulation time');
      await page.locator('[data-reveal]').click();
      await shot('07-arena-reveal', 'Post-match full arena reveal');
    }
    await page.locator('#practice-back-btn').click();
  }
  // Stop the accelerated local clock at the player's natural border elimination.
  await page.goto(`${base}/?map=christmas-village&seed=4242`);
  await page.locator('#open-howto-btn').click();
  await page.locator('#howto-play-btn').click();
  await page.waitForFunction(() => document.querySelector('[data-banner]')?.style.opacity === '0');
  const eliminated = await page.evaluate(() => {
    const { engine } = window.__ephirumPractice;
    const start = engine.nowSecs();
    let elapsed = 0;
    engine.nowSecs = () => start + elapsed;
    for (let n = 0; n < 300 && engine.getArena().status === 2; n++) {
      elapsed += 2;
      engine.tick();
      if (!engine.getVision(0).me[6]) return engine.getArena().status === 2;
    }
    return false;
  });
  if (!eliminated) throw new Error('Seed no longer produces the expected pre-terminal elimination');
  await page.locator('.dead-screen [data-spec]').waitFor({ state: 'visible' });
  await shot('12-elimination', 'Offline elimination after natural border damage under accelerated local time');
  await page.locator('[data-spec]').click();
  await shot('13-spectator', 'Delayed offline spectator view after elimination');
  await page.goto(`${base}/#arena=1`);
  await page.locator('#multiplayer-screen').waitFor({ state: 'visible' });
  await shot('08-sepolia-arena', 'Separate FHE arena interface; disconnected, no private snapshot');
  await page.locator('#mp-switch-arena-btn').click();
  await shot('09-sepolia-map-picker', 'FHE arena map picker');
  await page.setViewportSize({ width: 390, height: 1300 });
  await page.goto(`${base}/?seed=4242`);
  await shot('10-mobile-title', 'Mobile title and customization at 390px, taller viewport to include all choices');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#open-howto-btn').click();
  await page.locator('#howto-play-btn').click();
  await page.waitForFunction(() => document.querySelector('[data-banner]')?.style.opacity === '0');
  await shot('11-mobile-practice', 'Mobile offline gameplay and touch controls at 390px');
  await writeFile(resolve(output, 'manifest.json'), JSON.stringify({ capturedAt: new Date().toISOString(), source: 'local production build', viewport: '1440x1000; mobile title 390x1300, gameplay 390x844', captures }, null, 2) + '\n');
  console.log(`Captured ${captures.length} screens in docs/screenshots`);
} finally {
  await browser.close();
  await new Promise(resolveClose => server.httpServer.close(resolveClose));
}
