import { quoteProvider, web3Provider } from "../providers/index.js";
import { getAssetConfig } from "../config/index.js";
;
const NativeAddress = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
;
export class QuoteService {
    relayTxCost;
    extraGasTxCost;
    extraGasFundAmount;
    constructor() {
        // a typical withdrawal costs between 450k-650k gas
        this.relayTxCost = 650000n;
        // approximate value of a uniswap Router call. Can vary greatly if doing multi-hop swaps.
        this.extraGasTxCost = 320000n;
        // this gas will be transformed into equivalent native units at the time of the fund swap.
        this.extraGasFundAmount = 600000n;
    }
    async netFeeBPSNative(baseFee, balance, nativeQuote, gasPrice, extraGasUnits) {
        const totalGasUnits = this.relayTxCost + extraGasUnits;
        const nativeCosts = (1n * gasPrice * totalGasUnits);
        return baseFee + nativeQuote.den * 10000n * nativeCosts / balance / nativeQuote.num;
    }
    async quoteFeeBPSNative(quoteParams) {
        const { chainId, assetAddress, amountIn, baseFeeBPS, extraGas } = quoteParams;
        const gasPrice = await web3Provider.getGasPrice(chainId);
        const assetConfig = getAssetConfig(chainId, assetAddress);
        if (assetConfig?.fee_mode === "fixed-platform-gas") {
            if (extraGas)
                throw new Error("Fixed platform-gas mode does not provide an extra gas gift");
            if (amountIn <= 0n || assetConfig.fee_bps > 500n)
                throw new Error("Invalid fixed withdrawal fee");
            return { feeBPS: assetConfig.fee_bps, path: [], gasPrice, relayTxCost: this.relayTxCost };
        }
        const EXTRA_GAS_AMOUNT = this.extraGasTxCost + this.extraGasFundAmount;
        const extraGasUnits = extraGas ? EXTRA_GAS_AMOUNT : 0n;
        const extraGasDetail = extraGas ? { extraGasTxCost: this.extraGasTxCost, extraGasFundAmount: this.extraGasFundAmount } : undefined;
        let quote;
        if (assetAddress.toLowerCase() === NativeAddress.toLowerCase()) {
            quote = { num: 1n, den: 1n, path: [] };
        }
        else {
            quote = await quoteProvider.quoteNativeTokenInERC20(chainId, assetAddress, amountIn);
        }
        const feeBPS = await this.netFeeBPSNative(baseFeeBPS, amountIn, quote, gasPrice, extraGasUnits);
        return {
            feeBPS,
            gasPrice,
            relayTxCost: this.relayTxCost,
            ...extraGasDetail,
            path: quote.path
        };
    }
}
//# sourceMappingURL=quote.service.js.map