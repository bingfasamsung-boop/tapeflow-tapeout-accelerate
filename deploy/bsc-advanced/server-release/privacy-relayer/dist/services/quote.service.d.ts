import { Address } from "viem";
interface QuoteFeeBPSParams {
    chainId: number;
    assetAddress: Address;
    amountIn: bigint;
    baseFeeBPS: bigint;
    extraGas: boolean;
}
export interface QuoteFee {
    feeBPS: bigint;
    path: (string | number)[];
    gasPrice: bigint;
    relayTxCost: bigint;
    extraGasTxCost?: bigint;
    extraGasFundAmount?: bigint;
}
export declare class QuoteService {
    readonly relayTxCost: bigint;
    readonly extraGasTxCost: bigint;
    readonly extraGasFundAmount: bigint;
    constructor();
    netFeeBPSNative(baseFee: bigint, balance: bigint, nativeQuote: {
        num: bigint;
        den: bigint;
    }, gasPrice: bigint, extraGasUnits: bigint): Promise<bigint>;
    quoteFeeBPSNative(quoteParams: QuoteFeeBPSParams): Promise<QuoteFee>;
}
export {};
//# sourceMappingURL=quote.service.d.ts.map