/**
 * Provides an interface to interact with the Privacy Pool SDK.
 */
import { Withdrawal, WithdrawalProof } from "@0xbow/privacy-pools-core-sdk";
import { Address } from "viem";
import { WithdrawalPayload } from "../interfaces/relayer/request.js";
import { SdkProviderInterface } from "../types/sdk.types.js";
/**
 * Class representing the SDK provider for interacting with Privacy Pool SDK.
 */
export declare class SdkProvider implements SdkProviderInterface {
    /** Instance of the PrivacyPoolSDK. */
    private sdk;
    /** Map of chain ID to contract interactions service */
    private contractsByChain;
    /**
     * Initializes a new instance of the SDK provider.
     */
    constructor();
    /**
     * Gets the contract interactions service for a specific chain.
     *
     * @param {number} chainId - The chain ID.
     * @returns {ContractInteractionsService} - The contract interactions service for the specified chain.
     * @throws {RelayerError} - If the chain is not supported.
     */
    private getContractsForChain;
    /**
     * Verifies a withdrawal proof.
     *
     * @param {WithdrawalProof} withdrawalPayload - The withdrawal proof payload.
     * @returns {Promise<boolean>} - A promise resolving to a boolean indicating verification success.
     */
    verifyWithdrawal(withdrawalPayload: WithdrawalProof): Promise<boolean>;
    /**
     * Broadcasts a withdrawal transaction.
     *
     * @param {WithdrawalPayload} withdrawalPayload - The withdrawal payload.
     * @param {number} chainId - The chain ID to broadcast on.
     * @returns {Promise<{ hash: string }>} - A promise resolving to an object containing the transaction hash.
     */
    broadcastWithdrawal(withdrawalPayload: WithdrawalPayload, chainId: number): Promise<{
        hash: string;
    }>;
    /**
     * Calculates the context for a withdrawal.
     *
     * @param {Withdrawal} withdrawal - The withdrawal object.
     * @param {bigint} scope - The scope value.
     * @returns {string} - The calculated context.
     */
    calculateContext(withdrawal: Withdrawal, scope: bigint): string;
    /**
     * Converts a scope value to an asset address.
     *
     * @param {bigint} scope - The scope value.
     * @param {number} chainId - The chain ID.
     * @returns {Promise<{ poolAddress: Address; assetAddress: Address; }>} - A promise resolving to the asset address.
     */
    scopeData(scope: bigint, chainId: number): Promise<{
        poolAddress: Address;
        assetAddress: Address;
    }>;
}
//# sourceMappingURL=sdk.provider.d.ts.map