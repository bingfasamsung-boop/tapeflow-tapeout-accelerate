import { Token } from '@uniswap/sdk-core';
import { FeeAmount } from '@uniswap/v3-sdk';
import { Account, Address, GetContractReturnType, PublicClient, WriteContractParameters } from 'viem';
import { v3PoolABI } from './abis/v3pool.abi.js';
import { Instruction, Permit2Params } from './commands.js';
export type UniswapQuote = {
    chainId: number;
    addressIn: string;
    addressOut: string;
    amountIn: bigint;
};
type QuoteToken = {
    amount: bigint;
    decimals: number;
};
export type Quote = {
    path: (string | FeeAmount)[];
    in: QuoteToken;
    out: QuoteToken;
};
interface SwapWithRefundParams {
    feeReceiver: `0x${string}`;
    nativeRecipient: `0x${string}`;
    tokenIn: `0x${string}`;
    feeGross: bigint;
    refundAmount: bigint;
    chainId: number;
    feeBase: bigint;
}
interface CreateInstructionsFeeReceiveerIsRelayer {
    router: {
        address: Address;
    };
    relayer: Account;
    nativeRecipient: Address;
    amountToSwap: bigint;
    minAmountOut: bigint;
    permitParmas: Permit2Params;
    pathParams: `0x${string}`;
    refundAmount: bigint;
}
interface CreateInstructionsFeeReceiveerIsNotRelayer extends CreateInstructionsFeeReceiveerIsRelayer {
    tokenIn: Address;
    feeReceiver: Address;
    feeBase: bigint;
}
export declare class UniswapProvider {
    static readonly ZERO_ADDRESS: `0x${string}`;
    getTokenInfo(chainId: number, address: Address): Promise<Token>;
    getFactory(chainId: number): {
        read: {
            getPool: (args: readonly [`0x${string}`, `0x${string}`, number], options?: import("viem").Prettify<import("viem").UnionOmit<import("viem").ReadContractParameters<readonly [{
                readonly type: "function";
                readonly name: "getPool";
                readonly stateMutability: "view";
                readonly inputs: readonly [{
                    readonly name: "tokenA";
                    readonly type: "address";
                }, {
                    readonly name: "tokenB";
                    readonly type: "address";
                }, {
                    readonly name: "fee";
                    readonly type: "uint24";
                }];
                readonly outputs: readonly [{
                    readonly name: "pool";
                    readonly type: "address";
                }];
            }], "getPool", readonly [`0x${string}`, `0x${string}`, number]>, "address" | "abi" | "args" | "functionName">> | undefined) => Promise<`0x${string}`>;
        };
        address: `0x${string}`;
        abi: readonly [{
            readonly type: "function";
            readonly name: "getPool";
            readonly stateMutability: "view";
            readonly inputs: readonly [{
                readonly name: "tokenA";
                readonly type: "address";
            }, {
                readonly name: "tokenB";
                readonly type: "address";
            }, {
                readonly name: "fee";
                readonly type: "uint24";
            }];
            readonly outputs: readonly [{
                readonly name: "pool";
                readonly type: "address";
            }];
        }];
    };
    getQuoter(chainId: number): {
        read: {
            factory: (options?: import("viem").Prettify<import("viem").UnionOmit<import("viem").ReadContractParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "factory", readonly []>, "address" | "abi" | "args" | "functionName">> | undefined) => Promise<`0x${string}`>;
            WETH9: (options?: import("viem").Prettify<import("viem").UnionOmit<import("viem").ReadContractParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "WETH9", readonly []>, "address" | "abi" | "args" | "functionName">> | undefined) => Promise<`0x${string}`>;
            uniswapV3SwapCallback: (args: readonly [bigint, bigint, `0x${string}`], options?: import("viem").Prettify<import("viem").UnionOmit<import("viem").ReadContractParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "uniswapV3SwapCallback", readonly [bigint, bigint, `0x${string}`]>, "address" | "abi" | "args" | "functionName">> | undefined) => Promise<void>;
        };
        estimateGas: {
            quoteExactInput: (args: readonly [`0x${string}`, bigint], options: import("viem").Prettify<import("viem").UnionOmit<import("viem").EstimateContractGasParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactInput", readonly [`0x${string}`, bigint], import("viem").Chain | undefined>, "address" | "abi" | "args" | "functionName">>) => Promise<import("viem").EstimateContractGasReturnType>;
            quoteExactInputSingle: (args: readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amountIn: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], options: import("viem").Prettify<import("viem").UnionOmit<import("viem").EstimateContractGasParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactInputSingle", readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amountIn: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], import("viem").Chain | undefined>, "address" | "abi" | "args" | "functionName">>) => Promise<import("viem").EstimateContractGasReturnType>;
            quoteExactOutput: (args: readonly [`0x${string}`, bigint], options: import("viem").Prettify<import("viem").UnionOmit<import("viem").EstimateContractGasParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactOutput", readonly [`0x${string}`, bigint], import("viem").Chain | undefined>, "address" | "abi" | "args" | "functionName">>) => Promise<import("viem").EstimateContractGasReturnType>;
            quoteExactOutputSingle: (args: readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amount: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], options: import("viem").Prettify<import("viem").UnionOmit<import("viem").EstimateContractGasParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactOutputSingle", readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amount: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], import("viem").Chain | undefined>, "address" | "abi" | "args" | "functionName">>) => Promise<import("viem").EstimateContractGasReturnType>;
        } & {
            quoteExactInput: (args: readonly [`0x${string}`, bigint], options: import("viem").Prettify<import("viem").UnionOmit<import("viem").EstimateContractGasParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactInput", readonly [`0x${string}`, bigint], import("viem").Chain | undefined>, "address" | "abi" | "args" | "functionName">>) => Promise<import("viem").EstimateContractGasReturnType>;
            quoteExactInputSingle: (args: readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amountIn: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], options: import("viem").Prettify<import("viem").UnionOmit<import("viem").EstimateContractGasParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactInputSingle", readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amountIn: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], import("viem").Chain | undefined>, "address" | "abi" | "args" | "functionName">>) => Promise<import("viem").EstimateContractGasReturnType>;
            quoteExactOutput: (args: readonly [`0x${string}`, bigint], options: import("viem").Prettify<import("viem").UnionOmit<import("viem").EstimateContractGasParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactOutput", readonly [`0x${string}`, bigint], import("viem").Chain | undefined>, "address" | "abi" | "args" | "functionName">>) => Promise<import("viem").EstimateContractGasReturnType>;
            quoteExactOutputSingle: (args: readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amount: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], options: import("viem").Prettify<import("viem").UnionOmit<import("viem").EstimateContractGasParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactOutputSingle", readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amount: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], import("viem").Chain | undefined>, "address" | "abi" | "args" | "functionName">>) => Promise<import("viem").EstimateContractGasReturnType>;
        };
        simulate: {
            quoteExactInput: <chainOverride extends import("viem").Chain | undefined = undefined, accountOverride extends Account | Address | undefined = undefined>(args: readonly [`0x${string}`, bigint], options?: Omit<import("viem").SimulateContractParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactInput", readonly [`0x${string}`, bigint], import("viem").Chain | undefined, chainOverride, accountOverride>, "address" | "abi" | "args" | "functionName"> | undefined) => Promise<import("viem").SimulateContractReturnType<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactInput", readonly [`0x${string}`, bigint], import("viem").Chain | undefined, undefined, chainOverride, accountOverride>>;
            quoteExactInputSingle: <chainOverride extends import("viem").Chain | undefined = undefined, accountOverride extends Account | Address | undefined = undefined>(args: readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amountIn: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], options?: Omit<import("viem").SimulateContractParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactInputSingle", readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amountIn: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], import("viem").Chain | undefined, chainOverride, accountOverride>, "address" | "abi" | "args" | "functionName"> | undefined) => Promise<import("viem").SimulateContractReturnType<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactInputSingle", readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amountIn: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], import("viem").Chain | undefined, undefined, chainOverride, accountOverride>>;
            quoteExactOutput: <chainOverride extends import("viem").Chain | undefined = undefined, accountOverride extends Account | Address | undefined = undefined>(args: readonly [`0x${string}`, bigint], options?: Omit<import("viem").SimulateContractParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactOutput", readonly [`0x${string}`, bigint], import("viem").Chain | undefined, chainOverride, accountOverride>, "address" | "abi" | "args" | "functionName"> | undefined) => Promise<import("viem").SimulateContractReturnType<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactOutput", readonly [`0x${string}`, bigint], import("viem").Chain | undefined, undefined, chainOverride, accountOverride>>;
            quoteExactOutputSingle: <chainOverride extends import("viem").Chain | undefined = undefined, accountOverride extends Account | Address | undefined = undefined>(args: readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amount: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], options?: Omit<import("viem").SimulateContractParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactOutputSingle", readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amount: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], import("viem").Chain | undefined, chainOverride, accountOverride>, "address" | "abi" | "args" | "functionName"> | undefined) => Promise<import("viem").SimulateContractReturnType<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactOutputSingle", readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amount: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], import("viem").Chain | undefined, undefined, chainOverride, accountOverride>>;
        };
        write: {
            quoteExactInput: <chainOverride extends import("viem").Chain | undefined, options extends import("viem").UnionOmit<WriteContractParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactInput", readonly [`0x${string}`, bigint], import("viem").Chain | undefined, undefined, chainOverride>, "address" | "abi" | "args" | "functionName"> extends infer T ? { [K in keyof T]: T[K]; } : never>(args: readonly [`0x${string}`, bigint], options: options) => Promise<import("viem").WriteContractReturnType>;
            quoteExactInputSingle: <chainOverride extends import("viem").Chain | undefined, options extends import("viem").UnionOmit<WriteContractParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactInputSingle", readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amountIn: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], import("viem").Chain | undefined, undefined, chainOverride>, "address" | "abi" | "args" | "functionName"> extends infer T ? { [K in keyof T]: T[K]; } : never>(args: readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amountIn: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], options: options) => Promise<import("viem").WriteContractReturnType>;
            quoteExactOutput: <chainOverride extends import("viem").Chain | undefined, options extends import("viem").UnionOmit<WriteContractParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactOutput", readonly [`0x${string}`, bigint], import("viem").Chain | undefined, undefined, chainOverride>, "address" | "abi" | "args" | "functionName"> extends infer T ? { [K in keyof T]: T[K]; } : never>(args: readonly [`0x${string}`, bigint], options: options) => Promise<import("viem").WriteContractReturnType>;
            quoteExactOutputSingle: <chainOverride extends import("viem").Chain | undefined, options extends import("viem").UnionOmit<WriteContractParameters<readonly [{
                readonly inputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "_factory";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "_WETH9";
                    readonly type: "address";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "constructor";
            }, {
                readonly inputs: readonly [];
                readonly name: "WETH9";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [];
                readonly name: "factory";
                readonly outputs: readonly [{
                    readonly internalType: "address";
                    readonly name: "";
                    readonly type: "address";
                }];
                readonly stateMutability: "view";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactInput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amountIn";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactInputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountOut";
                    readonly type: "uint256";
                }];
                readonly name: "quoteExactOutput";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160[]";
                    readonly name: "sqrtPriceX96AfterList";
                    readonly type: "uint160[]";
                }, {
                    readonly internalType: "uint32[]";
                    readonly name: "initializedTicksCrossedList";
                    readonly type: "uint32[]";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly components: readonly [{
                        readonly internalType: "address";
                        readonly name: "tokenIn";
                        readonly type: "address";
                    }, {
                        readonly internalType: "address";
                        readonly name: "tokenOut";
                        readonly type: "address";
                    }, {
                        readonly internalType: "uint256";
                        readonly name: "amount";
                        readonly type: "uint256";
                    }, {
                        readonly internalType: "uint24";
                        readonly name: "fee";
                        readonly type: "uint24";
                    }, {
                        readonly internalType: "uint160";
                        readonly name: "sqrtPriceLimitX96";
                        readonly type: "uint160";
                    }];
                    readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                    readonly name: "params";
                    readonly type: "tuple";
                }];
                readonly name: "quoteExactOutputSingle";
                readonly outputs: readonly [{
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceX96After";
                    readonly type: "uint160";
                }, {
                    readonly internalType: "uint32";
                    readonly name: "initializedTicksCrossed";
                    readonly type: "uint32";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "gasEstimate";
                    readonly type: "uint256";
                }];
                readonly stateMutability: "nonpayable";
                readonly type: "function";
            }, {
                readonly inputs: readonly [{
                    readonly internalType: "int256";
                    readonly name: "amount0Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "int256";
                    readonly name: "amount1Delta";
                    readonly type: "int256";
                }, {
                    readonly internalType: "bytes";
                    readonly name: "path";
                    readonly type: "bytes";
                }];
                readonly name: "uniswapV3SwapCallback";
                readonly outputs: readonly [];
                readonly stateMutability: "view";
                readonly type: "function";
            }], "quoteExactOutputSingle", readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amount: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], import("viem").Chain | undefined, undefined, chainOverride>, "address" | "abi" | "args" | "functionName"> extends infer T ? { [K in keyof T]: T[K]; } : never>(args: readonly [{
                tokenIn: `0x${string}`;
                tokenOut: `0x${string}`;
                amount: bigint;
                fee: number;
                sqrtPriceLimitX96: bigint;
            }], options: options) => Promise<import("viem").WriteContractReturnType>;
        };
        address: `0x${string}`;
        abi: readonly [{
            readonly inputs: readonly [{
                readonly internalType: "address";
                readonly name: "_factory";
                readonly type: "address";
            }, {
                readonly internalType: "address";
                readonly name: "_WETH9";
                readonly type: "address";
            }];
            readonly stateMutability: "nonpayable";
            readonly type: "constructor";
        }, {
            readonly inputs: readonly [];
            readonly name: "WETH9";
            readonly outputs: readonly [{
                readonly internalType: "address";
                readonly name: "";
                readonly type: "address";
            }];
            readonly stateMutability: "view";
            readonly type: "function";
        }, {
            readonly inputs: readonly [];
            readonly name: "factory";
            readonly outputs: readonly [{
                readonly internalType: "address";
                readonly name: "";
                readonly type: "address";
            }];
            readonly stateMutability: "view";
            readonly type: "function";
        }, {
            readonly inputs: readonly [{
                readonly internalType: "bytes";
                readonly name: "path";
                readonly type: "bytes";
            }, {
                readonly internalType: "uint256";
                readonly name: "amountIn";
                readonly type: "uint256";
            }];
            readonly name: "quoteExactInput";
            readonly outputs: readonly [{
                readonly internalType: "uint256";
                readonly name: "amountOut";
                readonly type: "uint256";
            }, {
                readonly internalType: "uint160[]";
                readonly name: "sqrtPriceX96AfterList";
                readonly type: "uint160[]";
            }, {
                readonly internalType: "uint32[]";
                readonly name: "initializedTicksCrossedList";
                readonly type: "uint32[]";
            }, {
                readonly internalType: "uint256";
                readonly name: "gasEstimate";
                readonly type: "uint256";
            }];
            readonly stateMutability: "nonpayable";
            readonly type: "function";
        }, {
            readonly inputs: readonly [{
                readonly components: readonly [{
                    readonly internalType: "address";
                    readonly name: "tokenIn";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "tokenOut";
                    readonly type: "address";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amountIn";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint24";
                    readonly name: "fee";
                    readonly type: "uint24";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceLimitX96";
                    readonly type: "uint160";
                }];
                readonly internalType: "struct IQuoterV2.QuoteExactInputSingleParams";
                readonly name: "params";
                readonly type: "tuple";
            }];
            readonly name: "quoteExactInputSingle";
            readonly outputs: readonly [{
                readonly internalType: "uint256";
                readonly name: "amountOut";
                readonly type: "uint256";
            }, {
                readonly internalType: "uint160";
                readonly name: "sqrtPriceX96After";
                readonly type: "uint160";
            }, {
                readonly internalType: "uint32";
                readonly name: "initializedTicksCrossed";
                readonly type: "uint32";
            }, {
                readonly internalType: "uint256";
                readonly name: "gasEstimate";
                readonly type: "uint256";
            }];
            readonly stateMutability: "nonpayable";
            readonly type: "function";
        }, {
            readonly inputs: readonly [{
                readonly internalType: "bytes";
                readonly name: "path";
                readonly type: "bytes";
            }, {
                readonly internalType: "uint256";
                readonly name: "amountOut";
                readonly type: "uint256";
            }];
            readonly name: "quoteExactOutput";
            readonly outputs: readonly [{
                readonly internalType: "uint256";
                readonly name: "amountIn";
                readonly type: "uint256";
            }, {
                readonly internalType: "uint160[]";
                readonly name: "sqrtPriceX96AfterList";
                readonly type: "uint160[]";
            }, {
                readonly internalType: "uint32[]";
                readonly name: "initializedTicksCrossedList";
                readonly type: "uint32[]";
            }, {
                readonly internalType: "uint256";
                readonly name: "gasEstimate";
                readonly type: "uint256";
            }];
            readonly stateMutability: "nonpayable";
            readonly type: "function";
        }, {
            readonly inputs: readonly [{
                readonly components: readonly [{
                    readonly internalType: "address";
                    readonly name: "tokenIn";
                    readonly type: "address";
                }, {
                    readonly internalType: "address";
                    readonly name: "tokenOut";
                    readonly type: "address";
                }, {
                    readonly internalType: "uint256";
                    readonly name: "amount";
                    readonly type: "uint256";
                }, {
                    readonly internalType: "uint24";
                    readonly name: "fee";
                    readonly type: "uint24";
                }, {
                    readonly internalType: "uint160";
                    readonly name: "sqrtPriceLimitX96";
                    readonly type: "uint160";
                }];
                readonly internalType: "struct IQuoterV2.QuoteExactOutputSingleParams";
                readonly name: "params";
                readonly type: "tuple";
            }];
            readonly name: "quoteExactOutputSingle";
            readonly outputs: readonly [{
                readonly internalType: "uint256";
                readonly name: "amountIn";
                readonly type: "uint256";
            }, {
                readonly internalType: "uint160";
                readonly name: "sqrtPriceX96After";
                readonly type: "uint160";
            }, {
                readonly internalType: "uint32";
                readonly name: "initializedTicksCrossed";
                readonly type: "uint32";
            }, {
                readonly internalType: "uint256";
                readonly name: "gasEstimate";
                readonly type: "uint256";
            }];
            readonly stateMutability: "nonpayable";
            readonly type: "function";
        }, {
            readonly inputs: readonly [{
                readonly internalType: "int256";
                readonly name: "amount0Delta";
                readonly type: "int256";
            }, {
                readonly internalType: "int256";
                readonly name: "amount1Delta";
                readonly type: "int256";
            }, {
                readonly internalType: "bytes";
                readonly name: "path";
                readonly type: "bytes";
            }];
            readonly name: "uniswapV3SwapCallback";
            readonly outputs: readonly [];
            readonly stateMutability: "view";
            readonly type: "function";
        }];
    };
    getPool(chainId: number, poolAddress: `0x${string}`): GetContractReturnType<typeof v3PoolABI, PublicClient>;
    quoteNativeToken(chainId: number, addressIn: Address, amountIn: bigint): Promise<Quote>;
    private poolHasLiquidity;
    findLowestFeePoolForPair(chainId: number, addressIn: string, addressOut: string): Promise<FeeAmount>;
    quote({ chainId, addressIn, addressOut, amountIn }: UniswapQuote): Promise<{
        path: (string | FeeAmount)[];
        in: {
            amount: bigint;
            decimals: number;
        };
        out: {
            amount: bigint;
            decimals: number;
        };
    }>;
    quoteMultiHop({ chainId, amountIn, path }: {
        chainId: number;
        amountIn: bigint;
        path: Address[];
    }): Promise<Quote>;
    approvePermit2forERC20(tokenIn: `0x${string}`, chainId: number): Promise<void>;
    static createInstructionsIfFeeReceiverIsNotRelayer({ permitParmas, router, pathParams, relayer, tokenIn, feeReceiver, feeBase, refundAmount, amountToSwap, minAmountOut, nativeRecipient }: CreateInstructionsFeeReceiveerIsNotRelayer): Instruction[];
    static createInstructionsIfFeeReceiverIsRelayer({ permitParmas, router, pathParams, relayer, refundAmount, amountToSwap, minAmountOut, nativeRecipient }: CreateInstructionsFeeReceiveerIsRelayer): Instruction[];
    simulateSwapExactInputForWeth({ nativeRecipient, feeReceiver, feeBase, feeGross, tokenIn, encodedPath, refundAmount, chainId }: SwapWithRefundParams & {
        encodedPath: `0x${string}`;
    }): Promise<WriteContractParameters>;
    findSingleOrMultiHopPath(chainId: number, tokenIn: `0x${string}`): Promise<(number | `0x${string}`)[]>;
    swapExactInputForWeth(params: SwapWithRefundParams): Promise<`0x${string}`>;
}
export {};
//# sourceMappingURL=uniswap.provider.d.ts.map