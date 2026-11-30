export type CommandPair = [number, `0x${string}`];
export interface IPermitSingle {
    details: {
        token: `0x${string}`;
        amount: bigint;
        expiration: number;
        nonce: number;
    };
    spender: `0x${string}`;
    sigDeadline: bigint;
}
export interface Permit2Params {
    permit: IPermitSingle;
    signature: string;
}
export declare function permit2({ permit, signature }: Permit2Params): CommandPair;
interface TransferParams {
    token: string;
    recipient: `0x${string}`;
    amount: bigint;
}
export declare function transferWithPermit({ token, recipient, amount }: TransferParams): CommandPair;
export declare function transfer({ token, recipient, amount }: TransferParams): CommandPair;
interface V3SwapExactInParams {
    recipient: string;
    amountIn: bigint;
    minAmountOut: bigint;
    path: `0x${string}`;
    payerIsUser: boolean;
}
export declare function swapV3ExactIn({ recipient, amountIn, minAmountOut, path, payerIsUser }: V3SwapExactInParams): CommandPair;
interface UnwrapWethParams {
    recipient: string;
    minAmountOut: bigint;
}
export declare function unwrapWeth({ recipient, minAmountOut }: UnwrapWethParams): CommandPair;
interface SweepParams {
    token: string;
    recipient: string;
    minAmountOut: bigint;
}
export declare function sweep({ token, recipient, minAmountOut }: SweepParams): CommandPair;
export declare const enum Command {
    permit2 = "permit2",
    transfer = "transfer",
    transferWithPermit = "transferWithPermit",
    swapV3ExactIn = "swapV3ExactIn",
    unrwapWeth = "unrwapWeth",
    sweep = "sweep"
}
interface CommandParams {
    [Command.permit2]: Permit2Params;
    [Command.transfer]: TransferParams;
    [Command.transferWithPermit]: TransferParams;
    [Command.swapV3ExactIn]: V3SwapExactInParams;
    [Command.unrwapWeth]: UnwrapWethParams;
    [Command.sweep]: SweepParams;
}
type CommandFnMap = {
    [K in keyof CommandParams]: (params: CommandParams[K]) => CommandPair;
};
export type Instruction = {
    [K in keyof CommandParams]: {
        command: K;
        params: CommandParams[K];
    };
}[keyof CommandParams];
export declare const commandFnMap: CommandFnMap;
export declare function encodeInstruction<K extends Command>(ins: {
    command: K;
    params: CommandParams[K];
}): CommandPair;
export {};
//# sourceMappingURL=commands.d.ts.map