export declare function permit2Domain(permit2Address: `0x${string}`, chainId: number): {
    name: string;
    chainId: number;
    verifyingContract: `0x${string}`;
};
export declare const PERMIT_DETAILS: {
    name: string;
    type: string;
}[];
export declare const PERMIT_TYPES: {
    PermitSingle: {
        name: string;
        type: string;
    }[];
    PermitDetails: {
        name: string;
        type: string;
    }[];
};
export interface PermitDetails {
    token: `0x${string}`;
    amount: bigint;
    expiration: number;
    nonce: number;
}
export interface PermitSingle {
    details: PermitDetails;
    spender: `0x${string}`;
    sigDeadline: bigint;
}
export declare function validatePermitDetails(details: PermitDetails): void;
export declare function createPermitSingleData(permit: PermitSingle, permit2Address: `0x${string}`, chainId: number): {
    domain: {
        name: string;
        chainId: number;
        verifyingContract: `0x${string}`;
    };
    types: {
        PermitSingle: {
            name: string;
            type: string;
        }[];
        PermitDetails: {
            name: string;
            type: string;
        }[];
    };
    values: PermitSingle;
};
//# sourceMappingURL=permit2.d.ts.map