import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PersistentMatchStore } from "../server/store.ts";

test("durable database excludes concurrent writers and releases its lock on clean shutdown", () => {
  const directory = mkdtempSync(join(tmpdir(), "ephirum-store-"));
  const path = join(directory, "state.json");
  try {
    const first = new PersistentMatchStore(path);
    assert.throws(() => new PersistentMatchStore(path), /locked/);
    first.upsertEntry({ entryId: "1", wallet: "0x1111111111111111111111111111111111111111", roomId: "room", mode: "play", mapId: 0, status: "queued", createdAt: 1, updatedAt: 1 });
    first.close();
    const reopened = new PersistentMatchStore(path);
    assert.equal(reopened.getEntry("1")?.status, "queued");
    assert.throws(() => new PersistentMatchStore(path), /locked/);
    reopened.close();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("corrupt persistence releases its lock and stale crash locks require explicit recovery", () => {
  const directory = mkdtempSync(join(tmpdir(), "ephirum-store-"));
  const path = join(directory, "state.json");
  try {
    writeFileSync(path, "invalid-json");
    assert.throws(() => new PersistentMatchStore(path), SyntaxError);
    writeFileSync(path, JSON.stringify({ version: 1, entries: {} }));
    const repaired = new PersistentMatchStore(path);
    repaired.close();
    writeFileSync(path + ".lock", "previous-crashed-process");
    assert.throws(() => new PersistentMatchStore(path), /stale/);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
