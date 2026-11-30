/**
 * Provides an interface to interact with the Privacy Pool SDK.
 */
import { calculateContext, Circuits, PrivacyPoolSDK, SDKError, } from "@0xbow/privacy-pools-core-sdk";
import { CONFIG } from "../config/index.js";
import { RelayerError, SdkError, ConfigError } from "../exceptions/base.exception.js";
import { createChainObject } from "../utils.js";
import { VerifiedCircuits } from "./verifiedCircuits.js";
/**
 * Class representing the SDK provider for interacting with Privacy Pool SDK.
 */
export class SdkProvider {
    /** Instance of the PrivacyPoolSDK. */
    sdk;
    /** Map of chain ID to contract interactions service */
    contractsByChain;
    /**
     * Initializes a new instance of the SDK provider.
     */
    constructor() {
        this.sdk = new PrivacyPoolSDK(process.env.CIRCUITS_BASE_URL ? new VerifiedCircuits(process.env.CIRCUITS_BASE_URL) : new Circuits({ browser: false }));
        this.contractsByChain = new Map();
        // Initialize contract instances for all supported chains
        CONFIG.chains.forEach(chainConfig => {
            try {
                // Create chain object
                const chain = createChainObject(chainConfig);
                // Get entrypoint address and signer private key
                const entrypointAddress = chainConfig.entrypoint_address || CONFIG.defaults.entrypoint_address;
                const signerPrivateKey = chainConfig.signer_private_key || CONFIG.defaults.signer_private_key;
                // Create contract instance
                const contracts = this.sdk.createContractInstance(chainConfig.rpc_url, chain, entrypointAddress, signerPrivateKey);
                this.contractsByChain.set(chainConfig.chain_id, contracts);
            }
            catch (error) {
                console.error(`Error initializing chain ${chainConfig.chain_id}: ${error}`);
            }
        });
        if (this.contractsByChain.size === 0) {
            throw new Error("No chains were successfully initialized");
        }
    }
    /**
     * Gets the contract interactions service for a specific chain.
     *
     * @param {number} chainId - The chain ID.
     * @returns {ContractInteractionsService} - The contract interactions service for the specified chain.
     * @throws {RelayerError} - If the chain is not supported.
     */
    getContractsForChain(chainId) {
        const contracts = this.contractsByChain.get(chainId);
        if (!contracts) {
            throw ConfigError.default(`Chain with ID ${chainId} not supported.`);
        }
        return contracts;
    }
    /**
     * Verifies a withdrawal proof.
     *
     * @param {WithdrawalProof} withdrawalPayload - The withdrawal proof payload.
     * @returns {Promise<boolean>} - A promise resolving to a boolean indicating verification success.
     */
    async verifyWithdrawal(withdrawalPayload) {
        return await this.sdk.verifyWithdrawal(withdrawalPayload);
    }
    /**
     * Broadcasts a withdrawal transaction.
     *
     * @param {WithdrawalPayload} withdrawalPayload - The withdrawal payload.
     * @param {number} chainId - The chain ID to broadcast on.
     * @returns {Promise<{ hash: string }>} - A promise resolving to an object containing the transaction hash.
     */
    async broadcastWithdrawal(withdrawalPayload, chainId) {
        const contracts = this.getContractsForChain(chainId);
        return contracts.relay(withdrawalPayload.withdrawal, withdrawalPayload.proof, withdrawalPayload.scope);
    }
    /**
     * Calculates the context for a withdrawal.
     *
     * @param {Withdrawal} withdrawal - The withdrawal object.
     * @param {bigint} scope - The scope value.
     * @returns {string} - The calculated context.
     */
    calculateContext(withdrawal, scope) {
        return calculateContext(withdrawal, scope);
    }
    /**
     * Converts a scope value to an asset address.
     *
     * @param {bigint} scope - The scope value.
     * @param {number} chainId - The chain ID.
     * @returns {Promise<{ poolAddress: Address; assetAddress: Address; }>} - A promise resolving to the asset address.
     */
    async scopeData(scope, chainId) {
        try {
            const contracts = this.getContractsForChain(chainId);
            const data = await contracts.getScopeData(scope);
            return data;
        }
        catch (error) {
            if (error instanceof SDKError) {
                throw SdkError.scopeDataError(error);
            }
            else {
                throw RelayerError.unknown(JSON.stringify(error));
            }
        }
    }
}
//# sourceMappingURL=sdk.provider.js.map