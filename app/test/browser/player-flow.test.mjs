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


for (const width of [1280, 390]) for (const map of ["ember-quarry", "frost-shaft", "moss-courtyard", "amethyst-vault"]) for (const skin of [0,1,2]) {
 test(`direct practice ${width}px ${map} skin ${skin}`, async () => {
  const page=await browser.newPage({viewport:{width,height:900}});
  try {
   await page.goto(base);
   await page.locator(`#inline-maps [data-map-id="${map}"]`).click();
   const character=page.locator(`button[data-skin="${skin}"]`);
   await character.focus(); await page.keyboard.press("Enter");
   assert.equal(await character.getAttribute("aria-pressed"),"true");
   assert.equal(await character.evaluate(el=>el.matches(":focus-visible")),true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
   await page.locator("#open-picker-btn").click();
   assert.equal(await page.locator("#practice-screen").isVisible(),true);
   assert.equal(await page.locator("#practice-stage").getAttribute("data-map-id"),map);
   assert.equal(await page.locator("#practice-stage").getAttribute("data-skin"),String(skin));
   assert.equal(await page.locator("#practice-stage canvas").getAttribute("data-skin"),String(skin));
   await playToRoundEnd(page,map);
  } finally { await page.close(); }
 });
}
test("rapid picks and reduced motion preserve the latest selection",async()=>{
 const page=await browser.newPage({reducedMotion:"reduce"});
 try{
  await page.goto(base);
  for(let i=0;i<8;i++) await page.locator(`#inline-maps [data-map-id="${i%2 ? "frost-shaft":"ember-quarry"}"]`).click();
  await page.locator('button[data-skin="2"]').click();
  assert.equal(await page.locator("#hero-backdrop").getAttribute("data-mode"),"fallback");
  assert.match(await page.locator("#hero-fallback").getAttribute("src"),/frost-shaft/);
  await page.locator("#open-picker-btn").click();
  assert.equal(await page.locator("#practice-stage").getAttribute("data-skin"),"2");
 }finally{await page.close();}
});
test("WebGL unavailable retains posters and playable practice",async()=>{
 const page=await browser.newPage();
 try{
 await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type.includes("webgl") ? null : original.call(this,type,...args);};});
 await page.goto(base);
 assert.equal(await page.locator("#hero-backdrop").getAttribute("data-mode"),"fallback");
 await page.locator('button[data-skin="1"]').click();
 await page.locator("#open-picker-btn").click();
 assert.equal(await page.locator("#practice-stage").getAttribute("data-renderer"),"2d-fallback");
 }finally{await page.close();}
});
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

test("live rapid switching keeps one canvas and the latest map and avatar",async()=>{
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 try {
 await page.goto(base);
 await page.evaluate(()=>{
 for(let i=0;i<12;i++){
 document.querySelector(`#inline-maps [data-map-id="${i%2 ? "frost-shaft":"ember-quarry"}"]`).click();
 document.querySelector(`button[data-skin="${i%3}"]`).click();
 }
 });
 assert.equal(await page.locator("#hero-stage canvas").count(),1);
 assert.equal(await page.locator("#hero-stage canvas").getAttribute("data-skin"),"2");
 assert.equal(await page.locator("#hero-backdrop").getAttribute("data-map-id"),"frost-shaft");
 }finally{await page.close();}
});

test("custom and random names carry from the title into practice",async()=>{
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 try{
 await page.goto(base);
 await page.locator("#player-name").fill("<Pixel & Fox>");
 assert.equal(await page.locator("#hero-stage canvas").getAttribute("data-name"),"<Pixel & Fox>");
 await page.locator("#open-picker-btn").click();
 assert.equal(await page.locator("#practice-stage canvas").getAttribute("data-name"),"<Pixel & Fox>");
 await page.locator("#practice-back-btn").click();
 await page.locator("#random-name").click();
 const name=await page.locator("#player-name").inputValue();
 assert.ok(name.length>0 && name.length<=24);
 await page.locator("#random-name").click();
 assert.notEqual(await page.locator("#player-name").inputValue(),name);
 await page.locator("#player-name").fill("");
 assert.equal(await page.locator("#hero-stage canvas").getAttribute("data-name"),"YOU");
 }finally{await page.close();}
});

for (const width of [1440,390]) test(`reference alignment at ${width}px`,async()=>{
 const page=await browser.newPage({viewport:{width,height:900}});
 try{
 await page.goto(base);
 const rects=await page.evaluate(()=>{
 const rect=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};};
 return {character:rect(".title-choices fieldset:first-child"),maps:rect(".title-choices fieldset:last-child"),play:rect("#open-picker-btn"),brand:rect(".ep-brand-lockup")};
 });
 if(width>900){
 assert.ok(rects.character.right < rects.maps.left);
 assert.ok(rects.brand.left < 40);
 assert.ok(rects.brand.top < 50);
 }else{
 assert.ok(rects.character.bottom <= rects.maps.top);
 assert.ok(rects.maps.bottom <= rects.play.top);
 }
 assert.equal(await page.locator("#inline-maps .picker-card").count(),4);
 await page.locator("#inline-maps img").evaluateAll(async images=>Promise.all(images.map(img=>img.decode())));
 }finally{await page.close();}
});
