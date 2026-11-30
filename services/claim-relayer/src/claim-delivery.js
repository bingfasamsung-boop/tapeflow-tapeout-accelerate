import fs from 'node:fs/promises';
import path from 'node:path';
import { encodeFunctionData } from 'viem';

function failure(code, hash) {
  const error = new Error(code);
  error.code = code;
  error.status = 503;
  if (hash) error.transactionHash = hash;
  return error;
}

// Called under the existing cross-process wallet lock. The intent is persisted
// BEFORE broadcasting; an uncertain broadcast never becomes a self-paid offer.
export function createClaimDelivery({ publicClient, walletClient, account, abi,
  packetHub, chainId, minimumBalance, stateFile, selfPaidEnabled }) {
  async function readState() {
    if (!stateFile) return {};
    try {
      const state = JSON.parse(await fs.readFile(stateFile, 'utf8'));
      if (!state || typeof state !== 'object' || Array.isArray(state)) throw failure('claim_state_invalid');
      return state;
    } catch (error) {
      if (error.code === 'ENOENT') return {};
      throw error;
    }
  }
  async function saveState(state) {
    if (!stateFile) return;
    const temporary = stateFile + '.tmp';
    const handle = await fs.open(temporary, 'w', 0o600);
    try { await handle.writeFile(JSON.stringify(state)); await handle.sync(); }
    finally { await handle.close(); }
    await fs.rename(temporary, stateFile);
    // Sync directory entries on Linux so the pending intent survives restart.
    if (process.platform === 'linux') {
      const directory = await fs.open(path.dirname(stateFile), 'r');
      try { await directory.sync(); } finally { await directory.close(); }
    }
  }
  async function assertNoPending() {
    const state = await readState();
    if (!state.pending) return;
    if (!state.pending.hash) throw failure('claim_transaction_uncertain');
    let receipt;
    try { receipt = await publicClient.getTransactionReceipt({ hash: state.pending.hash }); }
    catch { throw failure('claim_transaction_pending', state.pending.hash); }
    const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
    if (block.hash !== receipt.blockHash) throw failure('claim_transaction_pending', state.pending.hash);
    await saveState({});
    if (receipt.status !== 'success') throw failure('claim_transaction_reverted', state.pending.hash);
  }
  async function deliver({ functionName, args, packetId, recipient, allowSelfPaid = false }) {
    await assertNoPending();
    const balance = await publicClient.getBalance({ address: account.address });
    let gas, gasPrice;
    let insufficient = balance < minimumBalance;
    if (!insufficient) {
      gasPrice = await publicClient.getGasPrice();
      gas = await publicClient.estimateContractGas({ account, address: packetHub, abi, functionName, args });
      gas = (gas * 125n + 99n) / 100n;
      insufficient = balance < minimumBalance + gas * gasPrice;
    }
    if (insufficient) {
      if (!(selfPaidEnabled && allowSelfPaid)) throw failure('relayer_balance_insufficient');
      // Eligibility, the wallet signature and (if needed) password have already
      // been verified. This is a claim authorization, NOT a successful payout.
      return {
        success: true, delivery: 'self-paid', reason: 'relayer_balance_insufficient',
        chainId, packetHub, packetId, recipient, functionName,
        voucher: functionName === 'claimDirected' ? null : args[0],
        signature: functionName === 'claimDirected' ? null : args.at(-1),
        passwordDigest: functionName === 'claimPasswordTo' ? args[1] : undefined,
        transaction: { to: packetHub, data: encodeFunctionData({ abi, functionName, args }), value: '0' }
      };
    }
    // Simulation failures are not funding failures and must not trigger fallback.
    await publicClient.simulateContract({ account, address: packetHub, abi, functionName, args });
    const nonce = await publicClient.getTransactionCount({ address: account.address, blockTag: 'pending' });
    const pending = { chainId, packetHub, packetId: String(packetId), recipient, nonce, createdAt: Date.now() };
    await saveState({ pending });
    let hash;
    try {
      hash = await walletClient.writeContract({ account, address: packetHub, abi, functionName, args, nonce, gas, gasPrice });
      pending.hash = hash;
      await saveState({ pending });
      const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 90_000 });
      const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
      if (block.hash !== receipt.blockHash) throw failure('claim_transaction_pending', hash);
      await saveState({});
      if (receipt.status !== 'success') throw failure('claim_transaction_reverted', hash);
      return { success: true, delivery: 'sponsored', hash, recipient, packetId };
    } catch (error) {
      if (error.code === 'claim_transaction_reverted') throw error;
      throw failure(hash ? 'claim_transaction_pending' : 'claim_transaction_uncertain', hash);
    }
  }
  return { assertNoPending, deliver };
}
