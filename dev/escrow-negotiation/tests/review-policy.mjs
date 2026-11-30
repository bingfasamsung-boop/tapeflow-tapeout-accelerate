import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {DEFAULT_REVIEW_DAYS,validateReviewPolicy,reviewWarning,reviewSummary} from '../public/review-policy.mjs';
import {canonicalRules,builtInAssets,ZERO} from '../public/protocol.mjs';
import {agreementFromRules,assertAgreement} from '../public/funding-protocol.mjs';
const E=createRequire(import.meta.url)('../../../contracts/node_modules/ethers');
assert.equal(DEFAULT_REVIEW_DAYS,5);
const legacy={chainId:56,amount:'100',title:'Legacy',template:'custom',delivery:'Deliver',acceptance:'Accept',deliveryDays:7,reviewDays:3,revisions:1,arbiter:ZERO,arbiterReward:'0',paymentHours:24};
assert.equal(canonicalRules(legacy),JSON.stringify({schema:1,chainId:56,token:'BEM',amount:'100',title:'Legacy',template:'custom',delivery:'Deliver',acceptance:'Accept',deliveryDays:7,reviewDays:3,revisions:1,release:'existing-auto-release-if-undisputed',arbitration:'existing-escrow-v2',arbiter:ZERO,arbiterReward:'0',serviceFeeBps:100,paymentHours:24,attachments:[]}));
for(const dual of [false,true]){
  const config={supportsManualReview:true,supportsDoubleEscrow:dual,defaultArbiter:'0x0000000000000000000000000000000000000003'};
  const automatic={...legacy,rulesSchema:dual?4:3,asset:builtInAssets(56)[0],reviewDays:5,...(dual?{escrowMode:'double',sellerDeposit:'10',completionMode:0}:{})},manual={...automatic,reviewDays:0,buyerConfirmationRequired:true};
  validateReviewPolicy(manual,config);validateReviewPolicy(automatic,config);assert(reviewSummary(manual).includes('无验收期'));assert(reviewWarning(manual).includes('不会因等待时间自动放款'));assert(reviewWarning(automatic).includes('自动放款给卖家'));
  assert.notEqual(canonicalRules(manual),canonicalRules({...manual,buyerConfirmationRequired:false}));
  assert.throws(()=>validateReviewPolicy(manual,{...config,supportsManualReview:false}),/旧资金合约/);
  for(const r of [{...manual,reviewDays:5},{...automatic,reviewDays:0},{...manual,buyerConfirmationRequired:'true'},{...automatic,reviewDays:31},{...automatic,reviewDays:1.2}])assert.throws(()=>validateReviewPolicy(r,config));
  const o={id:'TF-REVIEW',version:1,escrowMode:dual?'double':'single',buyer:'0x0000000000000000000000000000000000000001',seller:'0x0000000000000000000000000000000000000002',paymentExpiresAt:1800000000000,rulesHash:E.id(canonicalRules(manual))};
  const a=agreementFromRules(E,o,manual,config,E.id('payload'));assert.equal(a.reviewSeconds,0);assert.equal(agreementFromRules(E,{...o,rulesHash:E.id(canonicalRules(automatic))},automatic,config,E.id('payload')).reviewSeconds,432000);
  assert.throws(()=>assertAgreement(E,o,manual,config,{agreement:{...a,reviewSeconds:432000}},o.buyer),/reviewSeconds/);
}
assert(reviewWarning({escrowMode:'double',completionMode:1,reviewDays:5}).includes('退回双方本金'));
assert(reviewWarning({escrowMode:'double',completionMode:2,reviewDays:5}).includes('不会自动放款'));
console.log('Review policy: 5 days, signed manual mode, legacy hash preservation, capability and mode-aware notices passed');
