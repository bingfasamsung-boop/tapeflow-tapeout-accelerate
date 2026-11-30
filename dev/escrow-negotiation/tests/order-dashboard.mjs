import assert from 'node:assert/strict';
import {orderViewerRole,arbitrationCategory,hidesPartyAddresses} from '../public/order-dashboard.mjs';
const buyer='0x1111111111111111111111111111111111111111',seller='0x2222222222222222222222222222222222222222',defaultArbiter='0x3333333333333333333333333333333333333333',custom='0x4444444444444444444444444444444444444444';
const order={buyer,seller,defaultArbiter,viewerRole:'arbiter',chainState:{status:5,arbiter:custom,disputedAt:100}};
assert.equal(arbitrationCategory(order,custom),'arbitration-pending');
for(const status of [3,4,6])assert.equal(arbitrationCategory({...order,chainState:{...order.chainState,status}},custom),'arbitration-completed');
for(const wallet of [buyer,seller]){assert.equal(arbitrationCategory(order,wallet),null);assert.equal(hidesPartyAddresses(order,wallet),false)}
assert.equal(orderViewerRole(order,buyer),'buyer');assert.equal(arbitrationCategory({...order,viewerRole:'buyer',chainState:{status:5,arbiter:custom,disputedAt:100}},defaultArbiter),null);
assert.equal(arbitrationCategory({...order,chainState:{status:5,arbiter:custom}},custom),null);
assert.equal(hidesPartyAddresses(order,custom),true);assert.equal(hidesPartyAddresses(order,defaultArbiter.toUpperCase()),false);
assert.equal(hidesPartyAddresses({...order,defaultArbiter:null},custom),true,'missing default fails closed for display');

console.log(JSON.stringify({passed:true,arbitrationCategories:true,partyRolePrecedence:true,addressVisibilityByOrderDefault:true,mainnetTransactions:0}));
