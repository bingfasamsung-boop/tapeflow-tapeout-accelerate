# Service source

The public app runs from \`public/\`. Individual backend components use their own dependency manifests and runtime configuration. Source in this submission starts with an empty local data directory.

- **Escrow** — \`dev/escrow-negotiation/src/server.mjs\` loads the order API. Install the pinned dependencies in \`contracts/\` and \`vendor/TapeKit/send/module/\` first. The default local port is 8894. For a read-only boot check, pass a fresh directory and disabled funding via the exported \`startServer\` options. X Layer relay behavior is defined in \`src/relay-profiles.mjs\` and \`public/relay-protocol.mjs\`.
  Escrow attachments use separately authenticated encrypted SQLite rows. The backend upgrades existing inline attachments in one transaction when it opens the store. The release utilities in `dev/escrow-negotiation/tools/` verify SQLite backups and support offline format checks and rollback. Run `node dev/escrow-negotiation/tests/storage-integrity.mjs` to exercise the storage logic with generated test records.

- **Claim relayer** — install the dependencies in \`services/claim-relayer/\` and run its tests. The service reads execution and sponsorship settings from its environment. Configure a local network or test deployment before enabling signatures.
- **Merchant API** — source and tests live in \`services/merchant-api/\`. It reads merchant requests and receipts using an explicitly configured deployment.
- **Keeper and privacy services** — \`services/keeper/\` and \`services/privacy-operator/\` are paired with the BNB Chain service release in \`deploy/bsc-advanced/server-release/\` and Privacy Pools source in \`vendor/privacy-pools-core/\`.

The checked-in frontend includes production public endpoints, deployment addresses and privacy proving parameters. Live secrets and service data are provisioned separately at runtime.
