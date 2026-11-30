import {express,configFromEnv,createFirewallMiddleware,SqliteReplayStore} from '../lib/x402.mjs';
const config=configFromEnv(),app=express(),store=new SqliteReplayStore('./tapeflow-payments.sqlite');
app.get('/paid-api',createFirewallMiddleware({config,store,amount:'0.02',resourceUrl:'http://127.0.0.1:3402/paid-api',handler:async()=>({ok:true,message:'Verified paid access'})}));
app.listen(3402,'127.0.0.1',()=>console.error('Local example on http://127.0.0.1:3402/paid-api; mode '+(config.demo?'DEMO':'MAINNET')));
