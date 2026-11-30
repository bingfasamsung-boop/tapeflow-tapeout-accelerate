import { LeanIMT } from "@zk-kit/lean-imt";
import { poseidon } from "maci-crypto/build/ts/hashing.js";

export const SNARK_FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

export function buildTree(leaves) {
  if (!Array.isArray(leaves) || leaves.length === 0) throw new Error("tree_has_no_leaves");
  const tree = new LeanIMT((a, b) => poseidon([a, b]));
  tree.insertMany(leaves.map(BigInt));
  return tree;
}

export function serializeProof(proof) {
  return {
    root: proof.root.toString(),
    leaf: proof.leaf.toString(),
    index: Number(proof.index),
    siblings: [...proof.siblings, ...Array(Math.max(0, 32 - proof.siblings.length)).fill(0n)]
      .slice(0, 32)
      .map(String)
  };
}

export function proofFor(leaves, leaf) {
  const tree = buildTree(leaves);
  const index = tree.indexOf(BigInt(leaf));
  if (index < 0) throw new Error("leaf_not_found");
  return { tree, proof: serializeProof(tree.generateProof(index)) };
}

export function normalizeDeposits(logs) {
  return [...logs]
    .sort((a, b) => Number(a.blockNumber - b.blockNumber) || Number(a.logIndex - b.logIndex))
    .map(log => ({
      blockNumber: log.blockNumber.toString(),
      logIndex: Number(log.logIndex),
      transactionHash: log.transactionHash,
      depositor: log.args._depositor,
      commitment: log.args._commitment.toString(),
      label: log.args._label.toString(),
      value: log.args._value.toString(),
      precommitment: log.args._merkleRoot.toString()
    }));
}

export function approvedDeposits(deposits, blockedLabels) {
  const blocked = new Set([...blockedLabels].map(String));
  return deposits.filter(item => !blocked.has(String(item.label)));
}

export function assertDecimal(value, name) {
  if (!/^(0|[1-9][0-9]*)$/.test(String(value))) throw new Error(`${name}_must_be_decimal`);
  return BigInt(value);
}

export function redactError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/https?:\/\/[^\s]+/g, "[endpoint]").slice(0, 240);
}
