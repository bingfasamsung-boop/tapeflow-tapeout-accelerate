import { FeeAmount } from "@uniswap/v3-sdk";
import { Address } from "viem";
export { WETH9 as WRAPPED_NATIVE_TOKEN_ADDRESS } from "@uniswap/sdk-core";
export declare const PERMIT2_ADDRESS = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
export declare function permit2Address(chainId?: number): `0x${string}`;
/**
* Mainnet (1), Polygon (137), Optimism (10), Arbitrum (42161), Testnets Address (11155111)
* source: https://github.com/Uniswap/v3-periphery/blob/main/deploys.md
*/
export declare const FACTORY_CONTRACT_ADDRESS: Record<string, Address>;
export declare const INTERMEDIATE_TOKENS: Record<string, Address[]>;
export declare function getRouterAddress(chainId: number): `0x${string}`;
export declare function getPermit2Address(chainId: number): `0x${string}`;
export declare function getV3Factory(chainId: number): `0x${string}`;
export declare function getQuoterAddress(chainId: number): `0x${string}`;
export declare const FeeTiers: FeeAmount[];
//# sourceMappingURL=constants.d.ts.map