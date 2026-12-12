import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, preview } from "vite";
import { chromium } from "playwright";

let directory, server, browser, base;
before(async () => {
  directory = await mkdtemp(join(tmpdir(), "ephirum-renderer-test-"));
  await build({ configFile: false, logLevel: "error", build: {
    outDir: directory, emptyOutDir: true,
    lib: { entry: resolve("src/game/arena-view.ts"), formats: ["es"], fileName: "arena-view" },
  } });
  server = await preview({ configFile: false, build: { outDir: directory }, preview: { host: "127.0.0.1", port: 0, strictPort: true } });
  base = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
});
after(async () => {
  await browser?.close();
  await new Promise(resolve => server ? server.httpServer.close(resolve) : resolve());
  if (directory) await rm(directory, { recursive: true, force: true });
});

test("real WebGL scene removes hidden opponents, clears private character state and disposes canvas", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(`${base}/arena-view.js`);
    const evidence = await page.evaluate(async () => {
      const { ArenaView } = await import("/arena-view.js");
      document.body.innerHTML = '<div id="arena" style="width:640px;height:480px"></div>';
      const container = document.querySelector("#arena");
      const renderer = new ArenaView(container);
      const hidden = () => [1,2,3,4,5].map(seat => ({seat,visible:false}));
      const view = {seat:0,round:1n,own:{x:3,y:3,hp:3},opponents:hidden()};
      view.opponents[0] = {seat:1,visible:true,x:4,y:3};
      renderer.render(view);
      const first = renderer.charactersGroup.children.length;
      const removed = renderer.opponents.get(1);
      renderer.render({...view,opponents:hidden()});
      const second = renderer.charactersGroup.children.length;
      const detached = removed.root.parent === null && removed.pos.x === 0 && removed.pos.y === 0;
      renderer.clear();
      const cleared = renderer.charactersGroup.children.length === 0 && renderer.opponents.size === 0 && renderer.ownCharacter === null;
      const tiles = renderer.tiles.count;
      renderer.render({...view,own:{x:3,y:3,hp:0},opponents:hidden()});
      const dead = renderer.charactersGroup.children.length;
      renderer.render(view);
      let rejected = false;
      try { renderer.render({...view,own:{x:3,y:3,hp:0}}); } catch { rejected = true; }
      const invalidCleared = renderer.charactersGroup.children.length === 0;
      const label = container.querySelector("canvas").getAttribute("aria-label");
      renderer.dispose(); renderer.dispose();
      return {first,second,detached,cleared,tiles,dead,rejected,invalidCleared,label,canvasCount:container.querySelectorAll("canvas").length};
    });
    assert.equal(evidence.first,2); assert.equal(evidence.second,1);
    assert.equal(evidence.detached,true); assert.equal(evidence.cleared,true);
    assert.equal(evidence.tiles,64); assert.equal(evidence.dead,0);
    assert.equal(evidence.rejected,true); assert.equal(evidence.invalidCleared,true);
    assert.match(evidence.label,/8 by 8/); assert.equal(evidence.canvasCount,0);
  } finally { await page.close(); }
});
