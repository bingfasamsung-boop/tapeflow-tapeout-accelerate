(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TapeFlowPacketClaims = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const voucherType = [
    { name: 'packetId', type: 'uint256' }, { name: 'recipient', type: 'address' },
    { name: 'identityNullifier', type: 'bytes32' }, { name: 'voucherNonce', type: 'uint256' },
    { name: 'validUntil', type: 'uint64' }
  ];
  const tuple = '(uint256 packetId,address recipient,bytes32 identityNullifier,uint256 voucherNonce,uint64 validUntil)';
  const ABI = [
    'function claimEqualTo(' + tuple + ',bytes signature)',
    'function claimDirectedTo(' + tuple + ',bytes signature)',
    'function claimDirectedManyTo(' + tuple + ',bytes signature)',
    'function claimLuckyTo(' + tuple + ',bytes signature)',
    'function claimPasswordTo(' + tuple + ',bytes32 passwordDigest,bytes signature)',
    'function claimDirected(uint256 packetId)', 'function CLAIM_AUTHORIZER() view returns(address)'
  ];
  function equal(a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); }
  function validateSelfPaidClaim(result, { ethers: E, chainId, hub, packetId, recipient,
    kind, generation, multiDirected = false, passwordDigest, authorizer, now = Math.floor(Date.now() / 1000) }) {
    if (!result?.success || result.delivery !== 'self-paid' || result.reason !== 'relayer_balance_insufficient'
      || Number(result.chainId) !== Number(chainId) || !equal(result.packetHub, hub)
      || String(result.packetId) !== String(packetId) || !equal(result.recipient, recipient)
      || !equal(result.transaction?.to, hub) || String(result.transaction?.value) !== '0') {
      throw new Error('领取凭证的网络、合约或收款地址不匹配');
    }
    let name = ['claimEqualTo', 'claimDirectedTo', 'claimLuckyTo', 'claimPasswordTo'][kind];
    if(kind===1&&generation==='v6'&&multiDirected)name='claimDirectedManyTo';
    let args;
    if (kind === 1 && generation === 'v4') {
      name = 'claimDirected'; args = [packetId];
    } else {
      const voucher = result.voucher;
      if (!voucher || String(voucher.packetId) !== String(packetId) || !equal(voucher.recipient, recipient)
        || !Number.isSafeInteger(Number(voucher.validUntil)) || Number(voucher.validUntil) <= now + 10
        || Number(voucher.validUntil) > now + 600) throw new Error('领取凭证不匹配或已过期，请重新领取');
      const recovered = E.verifyTypedData(
        { name: 'TapeFlow Packet Hub', version: '2', chainId, verifyingContract: hub },
        { ClaimVoucher: voucherType }, voucher, result.signature);
      if (!equal(recovered, authorizer)) throw new Error('领取凭证签发者校验失败');
      if (kind === 3 && !equal(result.passwordDigest, passwordDigest)) throw new Error('领取口令与凭证不一致');
      args = kind === 3 ? [voucher, passwordDigest, result.signature] : [voucher, result.signature];
    }
    const data = new E.Interface(ABI).encodeFunctionData(name, args);
    if (result.functionName !== name || !equal(data, result.transaction.data)) throw new Error('领取交易内容校验失败');
    return { to: E.getAddress(hub), data, value: 0n };
  }
  return Object.freeze({ ABI, validateSelfPaidClaim });
});
