import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

let server, browser, base;

before(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0, strictPort: true } });
  const address = server.httpServer.address();
  base = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
});

after(async () => {
  await browser?.close();
  await new Promise((resolve) => (server ? server.httpServer.close(resolve) : resolve()));
});

async function playToRoundEnd(page, mapId) {
  // Deterministic step sequences that hit an obstacle/wall first, then navigate to the arena objective.
  // Ember Quarry: spawn (0,6), wall west -> blocked, then route around central pillar to (6,1).
  // Frost Shaft: spawn (1,7), wall south -> blocked, then route around ridges/under bridge to (6,0).
  const EmberPlan = [
    "ArrowLeft", // hit west arena wall at (0,6)
    "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", // (0,1)
    "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", // (6,1) Ember Beacon
  ];
  const FrostPlan = [
    "ArrowDown", // hit south arena wall at (1,7)
    "ArrowUp", "ArrowUp", "ArrowUp", // (1,4)
    "ArrowRight", "ArrowRight", // (3,4) under broken bridge
    "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", // (3,0)
    "ArrowRight", "ArrowRight", "ArrowRight", // (6,0) Frost Lift
  ];
  const keys = mapId === "ember-quarry" ? EmberPlan : FrostPlan;

  // First key hits a wall and reports wall collision
  await page.keyboard.press(keys[0]);
  const wallStatus = await page.locator("#practice-status").textContent();
  assert.match(wallStatus, /Blocked by arena wall/i, `Expected wall collision message on ${mapId}`);

  // Step through the route until round finishes (objective reached or combat end)
  for (let i = 1; i < keys.length; i++) {
    const ended = await page.locator("#practice-round-end").isVisible();
    if (ended) break;
    await page.keyboard.press(keys[i]);
  }
  // If bots slowed or engaged, finish any remaining rounds with wait/melee
  for (let extra = 0; extra < 12; extra++) {
    if (await page.locator("#practice-round-end").isVisible()) break;
    await page.keyboard.press("f");
  }
  assert.equal(await page.locator("#practice-round-end").isVisible(), true, `Expected round to finish on ${mapId}`);
}

test("title screen renders live voxel scene, muted audio, 3-step How to Play, and compact arena picker", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await page.goto(base);
    assert.equal(await page.locator("#title-screen").isVisible(), true);
    assert.equal(await page.locator(".ep-logo-text").textContent(), "EPHIRUM");
    assert.equal(await page.locator("#sound-toggle").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#hero-backdrop").getAttribute("data-mode"), "webgl");
    assert.equal(await page.locator("#hero-stage canvas").count(), 1);

    // How to Play has exactly 3 steps
    await page.locator("#open-howto-btn").click();
    assert.equal(await page.locator("#howto-overlay").isVisible(), true);
    assert.equal(await page.locator(".ep-howto-steps li").count(), 3);
    await page.locator("#howto-play-btn").click();

    // Arena picker shows both arenas with real thumbnails and clear selected state
    assert.equal(await page.locator("#picker-overlay").isVisible(), true);
    assert.equal(await page.locator(".picker-card").count(), 2);
    assert.equal(
      await page.locator('.picker-card[data-map-id="ember-quarry"]').getAttribute("aria-pressed"),
      "true",
    );
    const thumbsLoaded = await page.evaluate(() =>
      Array.from(document.querySelectorAll(".picker-thumb")).every(
        (img) => img.complete && img.naturalWidth > 100,
      ),
    );
    assert.equal(thumbsLoaded, true);
  } finally {
    await page.close();
  }
});

for (const mapId of ["ember-quarry", "frost-shaft"]) {
  test(`end-to-end player flow on ${mapId}: pick -> practice -> wall hit -> finish round -> rematch`, async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      await page.goto(base);
      await page.locator("#open-picker-btn").click();
      await page.locator(`.picker-card[data-map-id="${mapId}"]`).click();
      assert.equal(
        await page.locator(`.picker-card[data-map-id="${mapId}"]`).getAttribute("aria-pressed"),
        "true",
      );
      await page.locator("#start-practice-btn").click();

      assert.equal(await page.locator("#practice-screen").isVisible(), true);
      assert.equal(await page.locator("#practice-stage").getAttribute("data-map-id"), mapId);
      assert.equal(await page.locator("#practice-stage canvas").count(), 1);

      await playToRoundEnd(page, mapId);

      // Post-round reveal appears only after round completes
      assert.match(await page.locator("#practice-end-reveal").textContent(), /Post-round reveal/);

      // Rematch resets round cleanly
      await page.locator("#rematch-btn").click();
      assert.equal(await page.locator("#practice-round-end").isVisible(), false);
      assert.equal(await page.locator("#practice-round-pill").textContent(), "Round 1");
      assert.equal(await page.locator("#practice-hp-pill").textContent(), "HP 3/3");
      assert.match(await page.locator("#practice-status").textContent(), /Rematch started/);
    } finally {
      await page.close();
    }
  });
}

test("two multiplayer clients joining the same arena invite load the exact same map ID", async () => {
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  try {
    for (const [arenaNum, expectedMap] of [
      ["1", "ember-quarry"],
      ["2", "frost-shaft"],
    ]) {
      await pageA.goto(`${base}/#arena=${arenaNum}`);
      await pageB.goto(`${base}/#arena=${arenaNum}`);
      assert.equal(await pageA.locator("#multiplayer-screen").isVisible(), true);
      assert.equal(await pageB.locator("#multiplayer-screen").isVisible(), true);
      assert.equal(await pageA.locator("#arena-id").inputValue(), arenaNum);
      assert.equal(await pageB.locator("#arena-id").inputValue(), arenaNum);
      assert.equal(await pageA.locator("#arena-view").getAttribute("data-map-id"), expectedMap);
      assert.equal(await pageB.locator("#arena-view").getAttribute("data-map-id"), expectedMap);
    }
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
});

test("hidden rival positions stay absent from DOM and client state until round end reveal", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await page.goto(base);
    await page.locator("#open-picker-btn").click();
    await page.locator("#start-practice-btn").click();

    // During active round 1, post-round reveal must be hidden and empty, and no hidden rival state leaks to DOM/window
    assert.equal(await page.locator("#practice-round-end").isVisible(), false);
    assert.equal((await page.locator("#practice-end-reveal").textContent()).trim(), "");
    const leaked = await page.evaluate(() => {
      const html = document.documentElement.innerHTML;
      return {
        hasRevealText: html.includes("Post-round reveal"),
        hasWindowBotState: "practiceMatch" in window || "seats" in window,
      };
    });
    assert.equal(leaked.hasRevealText, false);
    assert.equal(leaked.hasWindowBotState, false);

    // After round finishes, terminal reveal is authorized and displayed
    await playToRoundEnd(page, "ember-quarry");
    assert.match(await page.locator("#practice-end-reveal").textContent(), /Post-round reveal/);
  } finally {
    await page.close();
  }
});

test("390px mobile layout has no clipped copy/controls, uses title fallback image, and has playable touch input", async () => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    await page.goto(base);
    assert.equal(await page.locator("#hero-backdrop").getAttribute("data-mode"), "fallback");
    assert.equal(await page.locator("#hero-fallback").isVisible(), true);

    const titleFits = await page.evaluate(() => ({
      noOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
      playRect: document.querySelector("#open-picker-btn").getBoundingClientRect(),
    }));
    assert.equal(titleFits.noOverflow, true);
    assert.ok(titleFits.playRect.height >= 44 && titleFits.playRect.right <= 390);

    await page.locator("#open-picker-btn").click();
    const pickerFits = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    assert.equal(pickerFits, true);

    await page.locator("#start-practice-btn").click();
    const beforeStatus = await page.locator("#practice-status").textContent();
    await page.locator('[data-practice-action="1"]').tap();
    const afterStatus = await page.locator("#practice-status").textContent();
    assert.notEqual(afterStatus, beforeStatus);
    assert.equal(await page.locator("#practice-round-pill").textContent(), "Round 2");
  } finally {
    await page.close();
  }
});

test("WebGL-disabled environment falls back cleanly on title screen and stays playable in Practice", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") {
        return null;
      }
      return orig.call(this, type, ...args);
    };
  });
  try {
    await page.goto(base);
    assert.equal(await page.locator("#hero-backdrop").getAttribute("data-mode"), "fallback");
    assert.equal(await page.locator("#hero-fallback").isVisible(), true);

    await page.locator("#open-picker-btn").click();
    await page.locator("#start-practice-btn").click();
    assert.equal(await page.locator("#practice-stage").getAttribute("data-renderer"), "2d-fallback");
    await page.keyboard.press("ArrowUp");
    assert.equal(await page.locator("#practice-round-pill").textContent(), "Round 2");
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

for (const mobile of [false, true]) {
  for (const mapId of ['ember-quarry', 'frost-shaft']) {
    test(`${mobile ? 'touch' : 'desktop'} ${mapId}: win beacon, rematch, lose, switch and cancel`, async () => {
      const page = await browser.newPage({ viewport: mobile ? {width:390,height:844} : {width:1280,height:800}, hasTouch:mobile, isMobile:mobile });
      const errors=[];
      page.on('pageerror', error => errors.push(error.message));
      const press = async action => mobile
        ? page.locator(`[data-practice-action="${action}"]`).tap()
        : page.keyboard.press(['Space','ArrowUp','ArrowRight','ArrowDown','ArrowLeft','f'][action]);
      try {
        await page.goto(base);
        await page.locator('#open-picker-btn').click();
        await page.locator(`[data-map-id="${mapId}"].picker-card`).click();
        await page.locator('#start-practice-btn').click();
        assert.equal(await page.locator('#practice-stage').getAttribute('data-renderer'), 'webgl');
        assert.equal(await page.locator('#practice-objective-line').isVisible(), true);
        const route = mapId === 'ember-quarry' ? [1,1,1,1,2,2,2,2] : [2,2,2,1,1,1,1];
        for (const action of route) await press(action);
        assert.equal(await page.locator('#practice-end-title').textContent(), 'Victory');
        assert.match(await page.locator('#practice-end-summary').textContent(), /Secured/);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), true);
        await page.locator('#rematch-btn').click();
        assert.equal(await page.locator('#practice-end-reveal').textContent(), '');
        assert.equal(await page.locator('#practice-round-pill').textContent(), 'Round 1');
        // Change the proposed arena then cancel; the current match must keep its map.
        await page.locator('#practice-howto-btn').click();
        await page.locator('#howto-play-btn').click();
        const other = mapId === 'ember-quarry' ? 'frost-shaft' : 'ember-quarry';
        await page.locator(`[data-map-id="${other}"].picker-card`).click();
        await page.locator('#close-picker-btn').click();
        assert.equal(await page.locator('#practice-stage').getAttribute('data-map-id'), mapId);
        for(let turn=0;turn<12 && !await page.locator('#practice-round-end').isVisible();turn++) {
          // A focused rematch button consumes Space, so exercise the visible Wait control.
          await page.locator('[data-practice-action="0"]').click();
        }
        assert.equal(await page.locator('#practice-round-end').isVisible(), true);
        assert.match(await page.locator('#practice-end-title').textContent(), /Draw|Defeated/);
        assert.match(await page.locator('#practice-map-badge').textContent(), mapId==='ember-quarry'?/Ember Quarry/:/Frost Shaft/);
        await page.locator('#switch-arena-btn').click();
        await page.locator(`[data-map-id="${other}"].picker-card`).click();
        await page.locator('#start-practice-btn').click();
        assert.equal(await page.locator('#practice-stage').getAttribute('data-map-id'), other);
        assert.equal(await page.locator('#practice-end-reveal').textContent(), '');
        assert.deepEqual(errors, []);
      } finally { await page.close(); }
    });
  }
}
