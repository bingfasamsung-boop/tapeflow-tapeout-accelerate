import { uniswapProvider } from "./index.js";
export class QuoteProvider {
    constructor() {
    }
    async quoteNativeTokenInERC20(chainId, addressIn, amountIn) {
        const { in: in_, out, path } = (await uniswapProvider.quoteNativeToken(chainId, addressIn, amountIn));
        return { num: out.amount, den: in_.amount, path };
    }
}
//# sourceMappingURL=quote.provider.js.map