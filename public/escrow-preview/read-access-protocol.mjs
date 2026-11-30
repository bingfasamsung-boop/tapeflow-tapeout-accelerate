// A nonce-bound proof of wallet control for order metadata only. No derived
// encryption key, record-signing delegation, transactions or Gas permission.
export function readAccessText({origin,wallet,chainId,id,expiresAt}){
  return `TapeFlow order overview sign-in\nApplication: ${origin}\nWallet: ${wallet}\nChain: ${chainId}\nScope: read-only order metadata\nNonce: ${id}\nExpires: ${expiresAt}\nThis only verifies your identity to view your orders. It does not decrypt communication, delegate message signing, approve payment or authorize Gas.`;
}
