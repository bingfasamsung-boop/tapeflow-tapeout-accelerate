import { Token } from "@uniswap/sdk-core";
import { FeeAmount, Pool } from '@uniswap/v3-sdk';
export declare function getPool(chainId: number, tokenA: Token, tokenB: Token, fee: FeeAmount): Promise<Pool>;
export declare function getPoolPath(tokenIn: `0x${string}`, chainId: number): Promise<`0x${string}`>;
export declare function hopsFromAddressRoute(route: `0x${string}`[]): [`0x${string}`, `0x${string}`][];
export declare function encodePath(path: (`0x${string}` | FeeAmount)[]): `0x${string}`;
//# sourceMappingURL=pools.d.ts.map