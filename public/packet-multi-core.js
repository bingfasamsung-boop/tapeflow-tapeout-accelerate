(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory;else root.TapeFlowPacketMulti=factory(root.ethers)})(globalThis,function(E){
  'use strict';
  const MAX_RECIPIENTS=100;
  function recipients(values){
    if(!Array.isArray(values)||!values.length||values.length>MAX_RECIPIENTS)throw Error('指定地址数量应为1到100');
    const seen=new Set();return values.map((value,index)=>{
      const raw=String(value||'').trim();if(!/^0x[0-9a-fA-F]{40}$/.test(raw)||/^0x0{40}$/i.test(raw))throw Error(`第${index+1}个指定地址格式不正确`);
      const address=E.getAddress(raw.toLowerCase()),key=address.toLowerCase();if(seen.has(key))throw Error(`第${index+1}个指定地址重复`);seen.add(key);return address;
    });
  }
  function divide(total,count){
    if(typeof total!=='bigint'||total<=0n||total>=(1n<<128n))throw Error('红包总额超出合约范围');
    if(!Number.isInteger(count)||count<1||count>MAX_RECIPIENTS)throw Error('指定地址数量应为1到100');
    if(total%BigInt(count)!==0n)throw Error('红包总额无法按代币精度均分，请调整总额或地址数量');
    const share=total/BigInt(count);if(count>1&&share>=(1n<<96n))throw Error('每份金额超出合约范围');return share;
  }
  const sorted=values=>recipients(values).sort((a,b)=>a.toLowerCase().localeCompare(b.toLowerCase()));
  return Object.freeze({MAX_RECIPIENTS,recipients,divide,sorted});
});
