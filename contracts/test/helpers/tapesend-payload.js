// Official TapeKit encryption, not a synthetic payload-prefix fixture.
let api;
module.exports=async function sealedPayload(E,{ref=E.id('fixture-message'),length=64,chainId=31337}={}){
  api??=await import('../../../vendor/TapeKit/send/module/src/payload.js');
  const {x25519}=await import('../../../vendor/TapeKit/send/module/node_modules/@noble/curves/ed25519.js');
  const key=x25519.getPublicKey(new Uint8Array(32).fill(0x11));
  return E.hexlify(api.seal({content:new Uint8Array(length).fill(0xab),recipients:[key],from:'0x3333333333333333333333333333333333333333',to:'0x4444444444444444444444444444444444444444',hub:'0x5555555555555555555555555555555555555555',ref,chainId}));
};
