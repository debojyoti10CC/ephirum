import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, preview } from "vite";
import { chromium } from "playwright";

const APP_DIR = resolve(import.meta.dirname, "..");
const OUT_DIR = resolve(APP_DIR, "public/arenas");
const MAP_IDS = ["ember-quarry", "frost-shaft"];

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const tempDir = await mkdtemp(join(tmpdir(), "ephirum-capture-"));
  let server;
  let browser;
  try {
    await build({
      root: APP_DIR,
      configFile: false,
      logLevel: "error",
      build: {
        outDir: tempDir,
        emptyOutDir: true,
        lib: {
          entry: { "arena-view": resolve(APP_DIR, "src/game/arena-view.ts") },
          formats: ["es"],
          fileName: (_format, name) => `${name}.js`,
        },
      },
    });

    server = await preview({
      configFile: false,
      build: { outDir: tempDir },
      preview: { host: "127.0.0.1", port: 0, strictPort: true },
    });
    const base = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await chromium.launch({
      headless: true,
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });

    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${base}/arena-view.js`);

    for (const mapId of MAP_IDS) {
      const dataUrl = await page.evaluate(async (id) => {
        const { ArenaView } = await import("/arena-view.js");
        document.body.style.margin = "0";
        document.body.innerHTML = '<div id="cap" style="width:1280px;height:800px"></div>';
        const container = document.querySelector("#cap");
        const view = new ArenaView(container, {
          mapId: id,
          mode: "hero",
          reducedMotion: true,
          showObjective: false,
        });
        const url = view.captureDataUrl();
        view.dispose();
        return url;
      }, mapId);

      const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
      const target = join(OUT_DIR, `${mapId}.png`);
      await writeFile(target, Buffer.from(base64, "base64"));
      console.log(`Captured ${target}`);
    }
    await page.close();
  } finally {
    await browser?.close();
    await new Promise((done) => (server ? server.httpServer.close(done) : done()));
    await rm(tempDir, { recursive: true, force: true });
  }
}

await main();
