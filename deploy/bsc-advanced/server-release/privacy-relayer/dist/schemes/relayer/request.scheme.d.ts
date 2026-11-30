import { z } from "zod";
export declare const zAddress: z.ZodEffects<z.ZodString, `0x${string}`, string>;
export declare const zHex: z.ZodEffects<z.ZodString, `0x${string}`, string>;
export declare const zWithdrawal: z.ZodObject<{
    processooor: z.ZodEffects<z.ZodString, `0x${string}`, string>;
    data: z.ZodEffects<z.ZodString, `0x${string}`, string>;
}, "strip", z.ZodTypeAny, {
    processooor: `0x${string}`;
    data: `0x${string}`;
}, {
    processooor: string;
    data: string;
}>;
export declare const zProof: z.ZodObject<{
    protocol: z.ZodOptional<z.ZodString>;
    curve: z.ZodOptional<z.ZodString>;
    pi_a: z.ZodTuple<[z.ZodString, z.ZodString, z.ZodString], null>;
    pi_b: z.ZodTuple<[z.ZodTuple<[z.ZodString, z.ZodString], null>, z.ZodTuple<[z.ZodString, z.ZodString], null>, z.ZodTuple<[z.ZodString, z.ZodString], null>], null>;
    pi_c: z.ZodTuple<[z.ZodString, z.ZodString, z.ZodString], null>;
}, "strip", z.ZodTypeAny, {
    pi_a: [string, string, string];
    pi_b: [[string, string], [string, string], [string, string]];
    pi_c: [string, string, string];
    protocol?: string | undefined;
    curve?: string | undefined;
}, {
    pi_a: [string, string, string];
    pi_b: [[string, string], [string, string], [string, string]];
    pi_c: [string, string, string];
    protocol?: string | undefined;
    curve?: string | undefined;
}>;
export declare const zFeeCommitment: z.ZodObject<{
    expiration: z.ZodNumber;
    withdrawalData: z.ZodEffects<z.ZodString, `0x${string}`, string>;
    asset: z.ZodEffects<z.ZodString, `0x${string}`, string>;
    signedRelayerCommitment: z.ZodEffects<z.ZodString, `0x${string}`, string>;
    extraGas: z.ZodBoolean;
    amount: z.ZodPipeline<z.ZodUnion<[z.ZodString, z.ZodNumber]>, z.ZodBigInt>;
}, "strip", z.ZodTypeAny, {
    expiration: number;
    withdrawalData: `0x${string}`;
    asset: `0x${string}`;
    signedRelayerCommitment: `0x${string}`;
    extraGas: boolean;
    amount: bigint;
}, {
    expiration: number;
    withdrawalData: string;
    asset: string;
    signedRelayerCommitment: string;
    extraGas: boolean;
    amount: string | number;
}>;
export declare const zRelayRequest: z.ZodReadonly<z.ZodObject<{
    withdrawal: z.ZodObject<{
        processooor: z.ZodEffects<z.ZodString, `0x${string}`, string>;
        data: z.ZodEffects<z.ZodString, `0x${string}`, string>;
    }, "strip", z.ZodTypeAny, {
        processooor: `0x${string}`;
        data: `0x${string}`;
    }, {
        processooor: string;
        data: string;
    }>;
    publicSignals: z.ZodArray<z.ZodString, "many">;
    proof: z.ZodObject<{
        protocol: z.ZodOptional<z.ZodString>;
        curve: z.ZodOptional<z.ZodString>;
        pi_a: z.ZodTuple<[z.ZodString, z.ZodString, z.ZodString], null>;
        pi_b: z.ZodTuple<[z.ZodTuple<[z.ZodString, z.ZodString], null>, z.ZodTuple<[z.ZodString, z.ZodString], null>, z.ZodTuple<[z.ZodString, z.ZodString], null>], null>;
        pi_c: z.ZodTuple<[z.ZodString, z.ZodString, z.ZodString], null>;
    }, "strip", z.ZodTypeAny, {
        pi_a: [string, string, string];
        pi_b: [[string, string], [string, string], [string, string]];
        pi_c: [string, string, string];
        protocol?: string | undefined;
        curve?: string | undefined;
    }, {
        pi_a: [string, string, string];
        pi_b: [[string, string], [string, string], [string, string]];
        pi_c: [string, string, string];
        protocol?: string | undefined;
        curve?: string | undefined;
    }>;
    scope: z.ZodPipeline<z.ZodUnion<[z.ZodString, z.ZodNumber]>, z.ZodBigInt>;
    chainId: z.ZodPipeline<z.ZodUnion<[z.ZodString, z.ZodNumber]>, z.ZodNumber>;
    feeCommitment: z.ZodOptional<z.ZodObject<{
        expiration: z.ZodNumber;
        withdrawalData: z.ZodEffects<z.ZodString, `0x${string}`, string>;
        asset: z.ZodEffects<z.ZodString, `0x${string}`, string>;
        signedRelayerCommitment: z.ZodEffects<z.ZodString, `0x${string}`, string>;
        extraGas: z.ZodBoolean;
        amount: z.ZodPipeline<z.ZodUnion<[z.ZodString, z.ZodNumber]>, z.ZodBigInt>;
    }, "strip", z.ZodTypeAny, {
        expiration: number;
        withdrawalData: `0x${string}`;
        asset: `0x${string}`;
        signedRelayerCommitment: `0x${string}`;
        extraGas: boolean;
        amount: bigint;
    }, {
        expiration: number;
        withdrawalData: string;
        asset: string;
        signedRelayerCommitment: string;
        extraGas: boolean;
        amount: string | number;
    }>>;
}, "strict", z.ZodTypeAny, {
    chainId: number;
    withdrawal: {
        processooor: `0x${string}`;
        data: `0x${string}`;
    };
    publicSignals: string[];
    proof: {
        pi_a: [string, string, string];
        pi_b: [[string, string], [string, string], [string, string]];
        pi_c: [string, string, string];
        protocol?: string | undefined;
        curve?: string | undefined;
    };
    scope: bigint;
    feeCommitment?: {
        expiration: number;
        withdrawalData: `0x${string}`;
        asset: `0x${string}`;
        signedRelayerCommitment: `0x${string}`;
        extraGas: boolean;
        amount: bigint;
    } | undefined;
}, {
    chainId: string | number;
    withdrawal: {
        processooor: string;
        data: string;
    };
    publicSignals: string[];
    proof: {
        pi_a: [string, string, string];
        pi_b: [[string, string], [string, string], [string, string]];
        pi_c: [string, string, string];
        protocol?: string | undefined;
        curve?: string | undefined;
    };
    scope: string | number;
    feeCommitment?: {
        expiration: number;
        withdrawalData: string;
        asset: string;
        signedRelayerCommitment: string;
        extraGas: boolean;
        amount: string | number;
    } | undefined;
}>>;
//# sourceMappingURL=request.scheme.d.ts.map