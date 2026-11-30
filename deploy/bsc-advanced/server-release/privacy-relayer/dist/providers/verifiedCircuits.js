import { Circuits } from "@0xbow/privacy-pools-core-sdk";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
const hashes = {
    commitment: { wasm: "254d2130607182fd6fd1aee67971526b13cfe178c88e360da96dce92663828d8", vkey: "7d48b4eb3dedc12fb774348287b587f0c18c3c7254cd60e9cf0f8b3636a570d8", zkey: "494ae92d64098fda2a5649690ddc5821fcd7449ca5fe8ef99ee7447544d7e1f3" },
    withdraw: { wasm: "36cda22791def3d520a55c0fc808369cd5849532a75fab65686e666ed3d55c10", vkey: "666bd0983b20c1611543b04f7712e067fbe8cad69f07ada8a310837ff398d21e", zkey: "2a893b42174c813566e5c40c715a8b90cd49fc4ecf384e3a6024158c3d6de677" }
};
// Explicit, integrity-pinned artifacts and correct Windows file URL handling.
// No unverified remote artifacts or filesystem path guessing at relay time.
export class VerifiedCircuits extends Circuits {
    source;
    constructor(source) {
        super({ browser: false, baseUrl: source });
        this.source = source;
    }
    async downloadArtifacts(_version) {
        const load = async (name) => {
            const values = await Promise.all(["wasm", "vkey", "zkey"].map(async (kind) => {
                const url = new URL(`artifacts/${name}.${kind}`, this.source);
                let bytes;
                if (url.protocol === "file:")
                    bytes = await fs.readFile(fileURLToPath(url));
                else {
                    if (url.protocol !== "https:" && !['127.0.0.1', 'localhost'].includes(url.hostname))
                        throw Error("Unsafe circuit source");
                    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
                    if (!r.ok)
                        throw Error("Circuit artifact unavailable");
                    bytes = new Uint8Array(await r.arrayBuffer());
                }
                if (createHash('sha256').update(bytes).digest('hex') !== hashes[name][kind])
                    throw Error(`Circuit integrity mismatch: ${name}.${kind}`);
                return bytes;
            }));
            return { wasm: values[0], vkey: values[1], zkey: values[2] };
        };
        const [commitment, withdraw] = await Promise.all([load('commitment'), load('withdraw')]);
        return { commitment, withdraw };
    }
}
//# sourceMappingURL=verifiedCircuits.js.map