import { createPublicClient, createWalletClient, http, verifyTypedData } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { CONFIG, getSignerPrivateKey } from "../config/index.js";
import { createChainObject } from "../utils.js";
const domain = (chainId) => ({
    name: "Privacy Pools Relayer",
    version: "1",
    chainId,
});
const RelayerCommitmentTypes = {
    RelayerCommitment: [
        { name: "withdrawalData", type: "bytes" },
        { name: "asset", type: "address" },
        { name: "expiration", type: "uint256" },
        { name: "amount", type: "uint256" },
        { name: "extraGas", type: "bool" },
    ]
};
/**
 * Class representing the provider for interacting with several chains
 */
export class Web3Provider {
    chains;
    clients;
    signers;
    constructor() {
        this.chains = Object.fromEntries(CONFIG.chains.map(chainConfig => {
            return [chainConfig.chain_id, createChainObject(chainConfig)];
        }));
        this.clients = Object.fromEntries(Object.entries(this.chains).map(([chainId, chain]) => {
            return [
                chainId,
                createPublicClient({
                    chain,
                    transport: http(chain.rpcUrls.default.http[0])
                })
            ];
        }));
        this.signers = Object.fromEntries(Object.entries(this.chains).map(([chainId, chain]) => {
            const account = privateKeyToAccount(getSignerPrivateKey(Number(chainId)));
            return [
                Number(chainId),
                createWalletClient({
                    account,
                    chain,
                    transport: http(chain.rpcUrls.default.http[0])
                })
            ];
        }));
    }
    client(chainId) {
        const client = this.clients[chainId];
        if (client === undefined) {
            throw Error(`Web3ProviderError::UnsupportedChainId(${chainId})`);
        }
        else
            return client;
    }
    signer(chainId) {
        const signer = this.signers[chainId];
        if (signer === undefined) {
            throw Error(`Web3ProviderError::UnsupportedChainId(${chainId})`);
        }
        else
            return signer;
    }
    async getGasPrice(chainId) {
        return await this.client(chainId).getGasPrice();
    }
    async signRelayerCommitment(chainId, commitment) {
        const signer = privateKeyToAccount(getSignerPrivateKey(chainId));
        const { withdrawalData, expiration, extraGas, amount, asset } = commitment;
        return signer.signTypedData({
            domain: domain(chainId),
            types: RelayerCommitmentTypes,
            primaryType: 'RelayerCommitment',
            message: {
                withdrawalData,
                asset,
                amount,
                extraGas,
                expiration: BigInt(expiration)
            }
        });
    }
    async verifyRelayerCommitment(chainId, commitment) {
        const signer = privateKeyToAccount(getSignerPrivateKey(chainId));
        const { withdrawalData, asset, expiration, amount, extraGas, signedRelayerCommitment } = commitment;
        return verifyTypedData({
            address: signer.address,
            domain: domain(chainId),
            types: RelayerCommitmentTypes,
            primaryType: 'RelayerCommitment',
            message: {
                withdrawalData,
                asset,
                amount,
                extraGas,
                expiration: BigInt(expiration)
            },
            signature: signedRelayerCommitment
        });
    }
}
//# sourceMappingURL=web3.provider.js.map