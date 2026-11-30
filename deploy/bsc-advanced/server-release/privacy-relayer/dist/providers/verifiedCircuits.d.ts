import { Circuits } from "@0xbow/privacy-pools-core-sdk";
export declare class VerifiedCircuits extends Circuits {
    private readonly source;
    constructor(source: string);
    downloadArtifacts(_version?: string): Promise<Awaited<ReturnType<Circuits["downloadArtifacts"]>>>;
}
//# sourceMappingURL=verifiedCircuits.d.ts.map