import test from "node:test";
import assert from "node:assert/strict";
import { approvedDeposits, assertDecimal, proofFor } from "../src/lib.mjs";

test("generates padded proofs whose roots match", () => {
  const leaves = [11n, 22n, 33n, 44n];
  const { tree, proof } = proofFor(leaves, 33n);
  assert.equal(proof.root, tree.root.toString());
  assert.equal(proof.leaf, "33");
  assert.equal(proof.siblings.length, 32);
});

test("applies a blocked-label policy", () => {
  const deposits = [{ label: "1" }, { label: "2" }, { label: "3" }];
  assert.deepEqual(approvedDeposits(deposits, ["2"]), [{ label: "1" }, { label: "3" }]);
});

test("rejects non-canonical decimal values", () => {
  assert.equal(assertDecimal("0", "value"), 0n);
  assert.throws(() => assertDecimal("01", "value"), /decimal/);
  assert.throws(() => assertDecimal("-1", "value"), /decimal/);
});
