import { Address } from "viem";
export declare class QuoteProvider {
    constructor();
    quoteNativeTokenInERC20(chainId: number, addressIn: Address, amountIn: bigint): Promise<{
        num: bigint;
        den: bigint;
        path: (string | number)[];
    }>;
}
//# sourceMappingURL=quote.provider.d.ts.map