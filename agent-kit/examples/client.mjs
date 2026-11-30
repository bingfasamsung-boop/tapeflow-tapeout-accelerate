// Set the same public TAPEFLOW_* env as the server. No private key is accepted.
// Step 1: node examples/client.mjs       -> prepare unsigned payment + approval link
// Step 2: approve the payment in your own wallet, then:
// node examples/client.mjs <challenge.json> <real transaction hash>
import fs from 'node:fs/promises';import {randomBytes} from 'node:crypto';import {configFromEnv} from '../lib/x402.mjs';import {decodeHeader,prepareChallenge,paymentHeader} from '../lib/client.mjs';
const config=configFromEnv(),url='http://127.0.0.1:3402/paid-api';
if(!process.argv[2]){const r=await fetch(url);if(r.status!==402)throw Error('Expected 402');const challenge=decodeHeader(r.headers.get('PAYMENT-REQUIRED'));await fs.writeFile('challenge.json',JSON.stringify(challenge,null,2));console.log(JSON.stringify(await prepareChallenge(config,challenge),null,2));if(config.demo)console.log('Demo retry hash: DEMO_TX_'+randomBytes(12).toString('hex'));}
else{const challenge=JSON.parse(await fs.readFile(process.argv[2],'utf8'));if(challenge.resource.url!==url)throw Error('Wrong endpoint');const tx=process.argv[3];if(!tx)throw Error('Provide the transaction hash after wallet confirmation');const r=await fetch(url,{headers:{'PAYMENT-SIGNATURE':paymentHeader(challenge,tx)}});console.log(r.status,await r.text());}
