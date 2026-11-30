import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  relayerDetailsHandler,
  relayQuoteHandler,
  relayRequestHandler,
} from "../handlers/index.js";
import {
  validateDetailsMiddleware,
  validateQuoteMiddleware,
  validateRelayRequestMiddleware
} from "../middlewares/relayer/request.js";

// Router setup
const relayerRouter: Router = Router();

relayerRouter.get("/details", [
  validateDetailsMiddleware,
  relayerDetailsHandler
]);

relayerRouter.post("/request", [
  rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false }),
  validateRelayRequestMiddleware,
  relayRequestHandler,
]);

relayerRouter.post("/quote", [
  validateQuoteMiddleware,
  relayQuoteHandler
]);


export { relayerRouter };
