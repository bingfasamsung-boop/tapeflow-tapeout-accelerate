import { Chain, PublicClient, WalletClient } from "viem";
import { FeeCommitment } from "../interfaces/relayer/common.js";
interface IWeb3Provider {
    client(chainId: number): PublicClient;
    getGasPrice(chainId: number): Promise<bigint>;
}
/**
 * Class representing the provider for interacting with several chains
 */
export declare class Web3Provider implements IWeb3Provider {
    chains: {
        [key: number]: Chain;
    };
    clients: {
        [key: number]: PublicClient;
    };
    signers: {
        [key: number]: WalletClient;
    };
    constructor();
    client(chainId: number): PublicClient;
    signer(chainId: number): WalletClient;
    getGasPrice(chainId: number): Promise<bigint>;
    signRelayerCommitment(chainId: number, commitment: Omit<FeeCommitment, 'signedRelayerCommitment'>): Promise<`0x${string}`>;
    verifyRelayerCommitment(chainId: number, commitment: FeeCommitment): Promise<boolean>;
}
export {};
//# sourceMappingURL=web3.provider.d.ts.map