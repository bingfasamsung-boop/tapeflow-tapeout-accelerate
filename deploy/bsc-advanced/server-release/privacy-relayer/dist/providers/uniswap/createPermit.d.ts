import { Address, CustomSource } from "viem";
import { PermitSingle } from "./permit2.js";
export declare function createPermit2<Signer extends CustomSource>({ signer, chainId, permit2Address, routerAddress, assetAddress, allowanceAmount, }: {
    signer: Signer;
    chainId: number;
    permit2Address: Address;
    routerAddress: Address;
    assetAddress: Address;
    allowanceAmount: bigint;
}): Promise<[PermitSingle, `0x${string}`]>;
//# sourceMappingURL=createPermit.d.ts.map