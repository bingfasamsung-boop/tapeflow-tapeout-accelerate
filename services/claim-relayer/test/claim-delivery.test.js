import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseAbi } from 'viem';
import { createClaimDelivery } from '../src/claim-delivery.js';

const hub = '0x1111111111111111111111111111111111111111';
const recipient = '0x2222222222222222222222222222222222222222';
const abi = parseAbi(['function claimEqualTo((uint256 packetId,address recipient,bytes32 identityNullifier,uint256 voucherNonce,uint64 validUntil),bytes signature)']);
const args = [{ packetId: 1n, recipient, identityNullifier: '0x'+'33'.repeat(32), voucherNonce: 4n, validUntil: 2_000_000_000n }, '0x'+'44'.repeat(65)];
const hash = '0x'+'55'.repeat(32), blockHash = '0x'+'66'.repeat(32);
async function fixture(overrides = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'packet-delivery-'));
  const stateFile = join(directory, 'state.json');
  let sends = 0;
  const publicClient = {
    getBalance: async () => 1000000n, getGasPrice: async () => 1n,
    estimateContractGas: async () => 100n, simulateContract: async () => ({}),
    getTransactionCount: async () => 7, getBlock: async () => ({ hash: blockHash }),
    waitForTransactionReceipt: async () => ({ status: 'success', blockHash, blockNumber: 8n }),
    getTransactionReceipt: async () => { throw new Error('pending'); }, ...overrides.publicClient
  };
  const walletClient = { writeContract: async (request) => {
    sends++; assert.equal(JSON.parse(await readFile(stateFile, 'utf8')).pending.nonce, 7);
    assert.equal(request.nonce, 7); return hash;
  }, ...overrides.walletClient };
  const options = { publicClient, walletClient, account: { address: recipient }, abi, packetHub: hub,
    chainId: 56, minimumBalance: 1000n, stateFile, selfPaidEnabled: true };
  return { options, delivery: createClaimDelivery(options), sends: () => sends,
    cleanup: () => rm(directory, { recursive: true, force: true }) };
}
const request = { functionName: 'claimEqualTo', args, packetId: 1n, recipient, allowSelfPaid: true };
test('funded wallet sponsors with a durable intent and clears only on canonical success', async () => {
  const f = await fixture(); try {
    const response = await f.delivery.deliver(request);
    assert.equal(response.delivery, 'sponsored'); assert.equal(response.hash, hash); assert.equal(f.sends(), 1);
    assert.deepEqual(JSON.parse(await readFile(f.options.stateFile, 'utf8')), {});
  } finally { await f.cleanup(); }
});
test('insufficient balance offers a recipient-bound voucher WITHOUT any broadcast', async () => {
  const f = await fixture({ publicClient: { getBalance: async () => 0n } }); try {
    const response = await f.delivery.deliver(request);
    assert.equal(response.delivery, 'self-paid'); assert.equal(response.hash, undefined);
    assert.equal(response.transaction.to, hub); assert.equal(response.transaction.value, '0');
    assert.equal(response.voucher.recipient, recipient); assert.equal(f.sends(), 0);
    await assert.rejects(f.delivery.deliver({ ...request, allowSelfPaid: false }), { code: 'relayer_balance_insufficient' });
  } finally { await f.cleanup(); }
});
test('reserve includes estimated transaction cost; arbitrary RPC errors do not fall back', async () => {
  const f = await fixture({ publicClient: { getBalance: async () => 1100n } }); try {
    assert.equal((await f.delivery.deliver(request)).delivery, 'self-paid'); assert.equal(f.sends(), 0);
    f.options.publicClient.estimateContractGas = async () => { throw new Error('RPC unavailable'); };
    await assert.rejects(f.delivery.deliver(request), /RPC unavailable/); assert.equal(f.sends(), 0);
  } finally { await f.cleanup(); }
});
test('unknown broadcast freezes after restart, even if the wallet becomes empty', async () => {
  const f = await fixture({ walletClient: { writeContract: async () => { throw new Error('timeout'); } } }); try {
    await assert.rejects(f.delivery.deliver(request), { code: 'claim_transaction_uncertain' });
    f.options.publicClient.getBalance = async () => 0n;
    await assert.rejects(createClaimDelivery(f.options).deliver(request), { code: 'claim_transaction_uncertain' });
  } finally { await f.cleanup(); }
});
test('known pending or noncanonical transaction never yields a second paid claim', async () => {
  const f = await fixture({ publicClient: { waitForTransactionReceipt: async () => { throw new Error('timeout'); } } }); try {
    await assert.rejects(f.delivery.deliver(request), { code: 'claim_transaction_pending', transactionHash: hash });
    f.options.publicClient.getBalance = async () => 0n;
    await assert.rejects(createClaimDelivery(f.options).deliver(request), { code: 'claim_transaction_pending' });
    f.options.publicClient.getTransactionReceipt = async () => ({ status: 'success', blockNumber: 8n, blockHash: '0x'+'77'.repeat(32) });
    await assert.rejects(f.delivery.assertNoPending(), { code: 'claim_transaction_pending' });
    assert.equal(f.sends(), 1);
  } finally { await f.cleanup(); }
});
