import bodyParser from "body-parser";
import express, { type Express, NextFunction, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import {
  errorHandlerMiddleware,
  marshalResponseMiddleware,
  notFoundMiddleware,
} from "./middlewares/index.js";
import { relayerRouter } from "./routes/index.js";
import { CORS_ALLOW_ALL, ALLOWED_DOMAINS, CONFIG } from "./config/index.js";
import {web3Provider} from './providers/index.js';
import {privateKeyToAccount} from 'viem/accounts';
import {getSignerPrivateKey,getEntrypointAddress} from './config/index.js';

// Initialize the express app
const app: Express = express();
app.set("trust proxy", "loopback");
app.disable("x-powered-by");

// Middleware functions
const parseJsonMiddleware = bodyParser.json({ limit: "64kb", strict: true });

// CORS config - allow all origins by default for development and testnet
const isTestnetRelayer = process.env.NODE_ENV === 'production' && 
  (process.env.RELAYER_HOST === 'testnet-relayer.privacypools.com' || 
   process.env.HOST === 'testnet-relayer.privacypools.com');

const shouldAllowAll = CORS_ALLOW_ALL || isTestnetRelayer;

const corsOptions = {
  origin: shouldAllowAll ? '*' : function (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) {
    // Allow requests without origin (like mobile apps) or from allowed domains
    if (!origin || ALLOWED_DOMAINS.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      console.log(`Request blocked by CORS middleware: ${origin}. Allowed domains: ${ALLOWED_DOMAINS}`);
      callback(new Error("Not allowed by CORS"));
    }
  },
  credentials: true,
  optionsSuccessStatus: 200
};


// Apply middleware and routes
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors(corsOptions));
app.use(rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false }));
app.use(parseJsonMiddleware);
app.use(marshalResponseMiddleware);

// ping route
app.get("/ping", (_req: Request, res: Response) => {
  res.json({ok:true,chainId:CONFIG.chains.length===1?CONFIG.chains[0]?.chain_id:undefined,chains:CONFIG.chains.map(c=>c.chain_id)});
});
app.get('/health/ready',async(_req:Request,res:Response)=>{
  try{
    const chain=CONFIG.chains[0];if(CONFIG.chains.length!==1||!chain)throw Error('chain_configuration');
    const client=web3Provider.client(chain.chain_id),address=privateKeyToAccount(getSignerPrivateKey(chain.chain_id) as `0x${string}`).address;
    const [id,code,balance]=await Promise.all([client.getChainId(),client.getCode({address:getEntrypointAddress(chain.chain_id) as `0x${string}`}),client.getBalance({address})]);
    const funded=balance>=BigInt(process.env.MIN_SERVICE_BALANCE_WEI||'1000000000000000'),ok=id===chain.chain_id&&Boolean(code&&code!=='0x')&&funded;
    res.status(ok?200:503).json({ok,chainId:id,entrypoint:getEntrypointAddress(chain.chain_id),signer:address,funded,balance:balance.toString(),feeMode:chain.supported_assets?.[0]?.fee_mode,feeBps:chain.supported_assets?.[0]?.fee_bps.toString(),supportedAssets:chain.supported_assets?.map(a=>({asset:a.asset_address,feeMode:a.fee_mode,feeBps:a.fee_bps.toString(),minimumWithdrawal:a.min_withdraw_amount.toString()}))});
  }catch{res.status(503).json({ok:false,error:'readiness_check_failed'})}
});

// relayer route
app.use("/relayer", relayerRouter);

// Error and 404 handling
app.use([errorHandlerMiddleware, notFoundMiddleware]);

export { app };
