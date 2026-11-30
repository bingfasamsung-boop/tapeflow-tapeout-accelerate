// The onchain allowlist, not request fields, determines multi-directed eligibility.
export async function directedClaimPolicy({version,packetId,packet,recipient,readContract,abi,hub}) {
  const multi=String(version)==='6' && Number(packet[7])>1 && /^0x0{40}$/i.test(packet[2]);
  const allowed=multi
    ? await readContract({address:hub,abi,functionName:'directedRecipientAllowed',args:[packetId,recipient]})
    : String(recipient).toLowerCase()===String(packet[2]).toLowerCase();
  if(!allowed){const e=new Error('directed_recipient_mismatch');e.status=409;e.code='directed_recipient_mismatch';throw e;}
  return multi ? 'claimDirectedManyTo' : String(version)==='4' ? 'claimDirected' : 'claimDirectedTo';
}
