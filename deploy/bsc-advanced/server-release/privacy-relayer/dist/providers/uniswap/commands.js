import { encodeAbiParameters, getAddress } from "viem";
const V3_SWAP_EXACT_IN = 0x00;
const UNWRAP_WETH = 0x0c;
const PERMIT2_TRANSFER_FROM = 0x02;
const SWEEP = 0x04;
const TRANSFER = 0x05;
const PERMIT2_PERMIT = 0x0a;
export function permit2({ permit, signature }) {
    const encodedInput = encodeAbiParameters([
        {
            name: 'PermitSingle', type: 'tuple',
            components: [
                {
                    name: "details", type: "tuple", components: [
                        { name: "token", type: "address" },
                        { name: "amount", type: "uint160" },
                        { name: "expiration", type: "uint48" },
                        { name: "nonce", type: "uint48" },
                    ]
                },
                { name: "spender", type: "address" },
                { name: "sigDeadline", type: "uint256" }
            ]
        },
        { name: 'signature', type: 'bytes' },
    ], [
        permit,
        signature
    ]);
    return [PERMIT2_PERMIT, encodedInput];
}
export function transferWithPermit({ token, recipient, amount }) {
    const encodedInput = encodeAbiParameters([
        { name: 'token', type: 'address' },
        { name: 'recipient', type: 'address' },
        { name: 'amount', type: 'uint256' },
    ], [
        getAddress(token), getAddress(recipient), amount
    ]);
    return [PERMIT2_TRANSFER_FROM, encodedInput];
}
export function transfer({ token, recipient, amount }) {
    const encodedInput = encodeAbiParameters([
        { name: 'token', type: 'address' },
        { name: 'recipient', type: 'address' },
        { name: 'amount', type: 'uint256' },
    ], [
        getAddress(token), getAddress(recipient), amount
    ]);
    return [TRANSFER, encodedInput];
}
export function swapV3ExactIn({ recipient, amountIn, minAmountOut, path, payerIsUser }) {
    const encodedInput = encodeAbiParameters([
        { name: 'recipient', type: 'address' },
        { name: 'amountIn', type: 'uint256' },
        { name: 'minAmountOut', type: 'uint256' },
        { name: 'path', type: 'bytes' },
        { name: 'payerIsUser', type: 'bool' },
    ], [
        getAddress(recipient), amountIn, minAmountOut, path, payerIsUser
    ]);
    return [V3_SWAP_EXACT_IN, encodedInput];
}
export function unwrapWeth({ recipient, minAmountOut }) {
    const encodedInput = encodeAbiParameters([
        { name: 'recipient', type: 'address' },
        { name: 'minAmountOut', type: 'uint256' },
    ], [
        getAddress(recipient), minAmountOut
    ]);
    return [UNWRAP_WETH, encodedInput];
}
export function sweep({ token, recipient, minAmountOut }) {
    const encodedInput = encodeAbiParameters([
        { name: 'token', type: 'address' },
        { name: 'recipient', type: 'address' },
        { name: 'minAmountOut', type: 'uint256' },
    ], [
        getAddress(token), getAddress(recipient), minAmountOut
    ]);
    return [SWEEP, encodedInput];
}
export var Command;
(function (Command) {
    Command["permit2"] = "permit2";
    Command["transfer"] = "transfer";
    Command["transferWithPermit"] = "transferWithPermit";
    Command["swapV3ExactIn"] = "swapV3ExactIn";
    Command["unrwapWeth"] = "unrwapWeth";
    Command["sweep"] = "sweep";
})(Command || (Command = {}));
;
;
export const commandFnMap = {
    [Command.permit2]: permit2,
    [Command.transfer]: transfer,
    [Command.transferWithPermit]: transferWithPermit,
    [Command.sweep]: sweep,
    [Command.swapV3ExactIn]: swapV3ExactIn,
    [Command.unrwapWeth]: unwrapWeth,
};
export function encodeInstruction(ins) {
    return commandFnMap[ins.command](ins.params);
}
//# sourceMappingURL=commands.js.map