import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

let server, browser;
before(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  browser = await chromium.launch({ headless: true });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

test('fog skips stationary frames and refreshes after visibility state changes', async () => {
  const page = await browser.newPage();
  try {
    await page.route('**/bench', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/bench`);
    const result = await page.evaluate(async () => {
      const { ArenaScene } = await import('/src/game/scene.ts');
      const s = Object.create(ArenaScene.prototype);
      Object.assign(s, {
        viewerKey: '', theme: 0, day: false, viewR2: 36, fullReveal: false,
        explored: new Uint8Array(576), fogData: new Uint8Array(2304),
        fogTex: { version: 0, set needsUpdate(value) { if (value) this.version++; } }, fogTop: { visible: true },
      });
      const versions = [];
      const update = () => { s.setViewer(12, 12, true); versions.push(s.fogTex.version); };
      update(); const original = Array.from(s.fogData);
      update();
      const unchanged = original.every((value, i) => s.fogData[i] === value);
      s.day = true; update();
      s.viewR2 = 64; update();
      s.resetMemory(); update();
      s.clearFog(); update();
      const revealed = s.fogData.every((value, i) => i % 4 !== 3 || value === 0);
      s.fullReveal = false; update();
      s.setViewer(13, 12, true); versions.push(s.fogTex.version);
      return { versions, unchanged, revealed };
    });
    assert.equal(result.unchanged, true);
    assert.equal(result.revealed, true);
    assert.equal(result.versions[0], result.versions[1]);
    for (let i = 2; i < result.versions.length; i++) {
      assert.ok(result.versions[i] > result.versions[i - 1]);
    }
  } finally { await page.close(); }
});
