# TapeFlow · X Layer TapeOut Accelerate

TapeFlow is an X Layer payment application for independent merchants, communities and AI-agent developers. It brings together checkout, order receipts, conditional escrow and a TapeOut spending policy.

[Live application](https://tapeflow.world/) · [Wallet-free sandbox](https://tapeflow.world/?network=xlayer&demo=1#home) · [Submission demo](https://bingfasamsung-boop.github.io/tapeflow-tapeout-accelerate/) · [Chain deployment](deployments/accelerate-xlayer.json)

## Work delivered during the event

| Release | What reviewers can try |
| --- | --- |
| 27 November 2026 | X Layer escrow integrates TapeRelay for encrypted order communication. The BNB Chain integration uses TapeSend. |
| 29 November 2026 | A wallet-free sandbox walks through payment, packets, budget rules and escrow. The live app also gains EIP-6963 wallet discovery and a watch-only mode. |
| 29 November 2026 | The payment circuit preflight shows single, daily and recipient rules. The runnable Agent Kit adds MCP policy reads, unsigned payment intents and the custom \`tapeflow-hub\` x402 v2 scheme. |
| 29 November 2026 | The DeWEB builder exports a self-contained checkout HTML file with a sandboxed preview, optional TapeOut-container payee and public receipt checks for live use. |

## Production updates on 17 December 2026

- Editing payment details clears the displayed receive code and requires a fresh code before sharing. The DeWEB checkout builder carries over the current recipient, token and amount, and requires a fresh export confirmation after edits.
- The sandbox uses consistent USDT budget rules and restores the original network and page on exit.
- Privacy libraries and proving assets load on demand. This release also updates the mobile QR layout, adds Korean checkout export and fills translation gaps in all three languages.
- Escrow stores encrypted attachment payloads separately from order metadata. It checks order permissions before fetching attachments and verifies attachment integrity during backup.

## Verify the application

\`\`\`sh
node scripts/verify-public.mjs
python -m http.server 4173 --bind 127.0.0.1 --directory public
\`\`\`

Open [the local X Layer sandbox](http://127.0.0.1:4173/?network=xlayer&demo=1#home). The sandbox uses isolated example state, produces \`DEMO_TX_\` receipts and runs without a wallet.

1. Open **Pay** and enter 0.8 OKB to see a rejection under the simulated 0.5 OKB cap. Enter 0.02, confirm and inspect the example receipt.
2. Open **Merchant / API** and try the Agent scenarios, then review the MCP and x402 configurations.
3. Open **Escrow**, create an example order and walk through agreement, funding, delivery and release.
4. Open **Merchant / API → DeWEB Checkout**, change the amount, simulate payment and export the generated page.

## TapeOut on X Layer

- Processor [\`0x173b0C58d08e053ae6a2c2Ffe4bB51C37C03C9A3\`](https://www.oklink.com/xlayer/address/0x173b0C58d08e053ae6a2c2Ffe4bB51C37C03C9A3) · processor-local circuit **#1** · Tape name \`1.2.247\`.
- [TapeFlow Hub](https://www.oklink.com/xlayer/address/0xD0FeCB3371d5DdCde9bfeF436D1E0DFBa8B8e074) · [Circuit Budget Policy V2](https://www.oklink.com/xlayer/address/0x73Bebf28704e0D4e56eDD559291484c18C091Ed5) · [Circuit source](tapeout/TapeFlowPolicyGateV1.blif).
- Hub policy payments apply spend limits, an allowlist, freeze state and address validity on-chain. Read-only preflight estimates rule outcomes. Wallet confirmation and a mined receipt establish transaction results.
- Upload the checkout page to the receiving TapeOut container to bind the page and account to the same circuit NFT. Preview runs locally in a sandbox. The static HTML can display public post-payment content. Private delivery uses an encrypted or authenticated channel.

## Source and tests

| Path | Contents |
| --- | --- |
| [\`public/\`](public/) | Complete public frontend snapshot from the 17 December release, including both chains, static assets, proving artifacts, the escrow interface and the published agent package. |
| [\`contracts/\`](contracts/) · [\`tapeout/\`](tapeout/) | Solidity contracts, source tests and the TapeOut policy gate. |
| [\`agent-kit/\`](agent-kit/) | MCP server, HTTP examples and custom x402 client, receipt and replay handling. |
| [\`dev/escrow-negotiation/\`](dev/escrow-negotiation/) · [\`services/\`](services/) | Escrow backend with X Layer TapeRelay integration, claim relayer, merchant API, keeper and privacy operator source. |
| [\`deploy/\`](deploy/) · [\`vendor/\`](vendor/) | BNB Chain service runtime and protocol dependencies. |
| [\`deployments/\`](deployments/) · [\`test/\`](test/) | Deployment evidence, frontend release hashes and focused regression tests. |

\`\`\`sh
npm ci --ignore-scripts
npm test
npm run verify
npm ci --prefix agent-kit --ignore-scripts
npm test --prefix agent-kit
\`\`\`

With the root development dependencies installed, \`npm run build:checkout\` regenerates the browser runtime embedded by the DeWEB builder. The full snapshot verifier checks the exact shipped files.

For contract tests, install the pinned dependencies in [\`contracts/\`](contracts/) and [\`vendor/TapeKit/send/module/\`](vendor/TapeKit/send/module/), then run the contract test script on the local Hardhat network. Server examples use environment-supplied development configuration. See [service notes](docs/services.md) for component setup.

## Users and proposed business model

The initial users are independent merchants, TapeOut communities and developers integrating programmatic payments. Community demos and merchant integrations bring users in. A reusable checkout, clear receipts and repeat-order reconciliation give them a reason to return. Paid batch reconciliation and merchant API subscriptions are proposed.

Verification covers simulated sandbox flows, public read-only contract checks, frontend release hashes and local automated tests.

[X](https://x.com/BitGoldKnight) · [Telegram](https://t.me/Naani_Developer)
