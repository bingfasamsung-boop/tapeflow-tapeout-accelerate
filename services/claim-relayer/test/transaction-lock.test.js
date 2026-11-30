import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withSharedTransactionLock } from "../src/transaction-lock.js";

test("shared transaction lock serializes independent submissions", { skip: process.platform !== "linux" }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "tapeflow-tx-lock-"));
  const lockFile = join(directory, "wallet.lock");
  const events = [];
  let acquired;
  const firstAcquired = new Promise((resolve) => { acquired = resolve; });
  try {
    const first = withSharedTransactionLock(lockFile, async () => {
      events.push("first-start");
      acquired();
      await new Promise((resolve) => setTimeout(resolve, 120));
      events.push("first-end");
    });
    await firstAcquired;
    const second = withSharedTransactionLock(lockFile, async () => {
      events.push("second-start");
    });
    await Promise.all([first, second]);
    assert.deepEqual(events, ["first-start", "first-end", "second-start"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
