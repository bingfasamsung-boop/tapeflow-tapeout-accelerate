import {test} from 'node:test';import assert from 'node:assert/strict';import {sentMessageNotice} from '../public/chat.mjs';
test('ordinary encrypted storage never claims on-chain success',()=>{assert.equal(sentMessageNotice('ordinary',{mode:'tapesend',status:'confirmed',transactionHash:'0x'+'1'.repeat(64),blockNumber:1}),'消息已加密保存')});
for(const mode of ['tapesend','encrypted'])test(mode+' result notice matches actual saved confirmation, not the completed wallet prompt',()=>{
  const good={mode,status:'confirmed',transactionHash:'0x'+'1'.repeat(64),blockNumber:127320625};assert(sentMessageNotice(mode,good).includes('已上链'));assert(!sentMessageNotice(mode,good).includes('待确认'));
  for(const value of [null,{...good,status:'pending'},{...good,status:'queued'},{...good,transactionHash:null},{...good,blockNumber:undefined},{...good,mode:'ordinary'}]){const text=sentMessageNotice(mode,value);assert(!text.includes('已上链'));assert(text.includes('待确认'))}
  assert(sentMessageNotice(mode,{...good,status:'failed'}).includes('上链失败'));assert(sentMessageNotice(mode,{...good,status:'failed'}).includes('不要重复付款'));
});
