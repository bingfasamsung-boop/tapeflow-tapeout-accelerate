import { RelayerResponse, WithdrawalPayload } from "../interfaces/relayer/request.js";
import { UniswapProvider } from "../providers/index.js";
import { RelayerDatabase } from "../types/db.types.js";
import { SdkProviderInterface } from "../types/sdk.types.js";
import { Web3Provider } from "../providers/web3.provider.js";
import { Withdrawal, WithdrawalProof } from "@0xbow/privacy-pools-core-sdk";
/**
 * Class representing the Privacy Pool Relayer, responsible for processing withdrawal requests.
 */
export declare class PrivacyPoolRelayer {
    /** Database instance for storing and updating request states. */
    protected db: RelayerDatabase;
    /** SDK provider for handling contract interactions. */
    protected sdkProvider: SdkProviderInterface;
    /** Web3 provider for handling blockchain interactions. */
    protected web3Provider: Web3Provider;
    protected uniswapProvider: UniswapProvider;
    /**
     * Initializes a new instance of the Privacy Pool Relayer.
     */
    constructor();
    /**
     * Handles a withdrawal request.
     *
     * @param {WithdrawalPayload} req - The withdrawal request payload.
     * @param {number} chainId - The chain ID to process the request on.
     * @returns {Promise<RelayerResponse>} - A promise resolving to the relayer response.
     */
    handleRequest(req: WithdrawalPayload, chainId: number): Promise<RelayerResponse>;
    swapForNativeAndFund(scope: bigint, withdrawal: Withdrawal, proof: WithdrawalProof, chainId: number, relayTx: string): Promise<`0x${string}` | undefined>;
    /**
     * Verifies a withdrawal proof.
     *
     * @param {WithdrawalPayload["proof"]} proof - The proof to be verified.
     * @returns {Promise<boolean>} - A promise resolving to a boolean indicating verification success.
     */
    protected verifyProof(proof: WithdrawalPayload["proof"]): Promise<boolean>;
    /**
     * Broadcasts a withdrawal transaction.
     *
     * @param {WithdrawalPayload} withdrawal - The withdrawal payload.
     * @param {number} chainId - The chain ID to broadcast on.
     * @returns {Promise<{ hash: string }>} - A promise resolving to the transaction hash.
     */
    protected broadcastWithdrawal(withdrawal: WithdrawalPayload, chainId: number): Promise<{
        hash: string;
    }>;
    /**
     * Validates a withdrawal request against relayer rules.
     *
     * @param {WithdrawalPayload} wp - The withdrawal payload.
     * @param {number} chainId - The chain ID to validate against.
     * @throws {WithdrawalValidationError} - If validation fails.
     * @throws {ValidationError} - If public signals are malformed.
     */
    protected validateWithdrawal(wp: WithdrawalPayload, chainId: number): Promise<void>;
}
//# sourceMappingURL=privacyPoolRelayer.service.d.ts.map