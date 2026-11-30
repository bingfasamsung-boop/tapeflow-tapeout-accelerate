import assert from 'node:assert/strict';
import {orderCategory} from '../public/protocol.mjs';
const now=100000;
for(const status of [1,2])assert.equal(orderCategory({chainState:{status},paymentExpiresAt:1},now),'active');
assert.equal(orderCategory({chainState:{status:5},paymentExpiresAt:1},now),'disputed');
for(const status of [3,4,6])assert.equal(orderCategory({chainState:{status}},now),'completed');
assert.equal(orderCategory({cancelled:true},now),'completed');assert.equal(orderCategory({chainState:{cancelled:true}},now),'completed');
assert.equal(orderCategory({paymentExpiresAt:now-1},now),'completed');assert.equal(orderCategory({paymentExpiresAt:now+1},now),'active');assert.equal(orderCategory({},now),'active');
console.log(JSON.stringify({passed:true,activeCompletedDisputed:true,fundedDeadlineDoesNotMisclassify:true,mainnetTransactions:0}));
