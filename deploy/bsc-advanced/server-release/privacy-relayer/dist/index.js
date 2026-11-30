import { app } from "./app.js";
import { db } from "./providers/db.provider.js";
import { CONFIG } from "./config/index.js";
import { web3Provider } from "./providers/index.js";
const port = Number(process.env.PORT || 3000);
async function main() {
    for (const chain of CONFIG.chains)
        if (await web3Provider.client(chain.chain_id).getChainId() !== chain.chain_id)
            throw new Error("RPC chain mismatch");
    await db.init();
    // Start the server
    app.listen(port, "127.0.0.1", () => {
        console.log(`Server running at http://127.0.0.1:${port}`);
    });
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=index.js.map