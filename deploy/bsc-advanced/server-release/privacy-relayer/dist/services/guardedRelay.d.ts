import type { WithdrawalPayload } from '../interfaces/relayer/request.js';
export declare function guardedRelay(request: WithdrawalPayload, chainId: number): Promise<{
    hash: string;
}>;
//# sourceMappingURL=guardedRelay.d.ts.map