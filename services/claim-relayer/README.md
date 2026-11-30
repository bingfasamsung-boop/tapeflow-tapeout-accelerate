# TapeFlow walletless-claim relayer

This service lets a recipient claim a V2 packet without connecting or signing with a wallet.

1. The browser signs the user in with OpenID Connect Authorization Code + PKCE.
2. The user enters a destination wallet or an opened X Layer TapeOut container name.
3. The relayer verifies the OIDC JWT, resolves TapeOut names through the multi-node TapeKit kernel, and derives a packet-specific HMAC identity nullifier.
4. A separate claim-authorizer key signs the destination-bound EIP-712 voucher.
5. The gas account simulates and submits the claim. The contract can only transfer to the signed destination.

The login account is never placed onchain. The API never returns JWTs, RPC internals, or private-key material. A wallet-authenticated self-paid fallback returns a short-lived, destination-bound voucher (including its signature and packet nullifier) and the exact zero-value claim calldata; these are public authorization material, not server secrets.

## Wallet Gas fallback

When enabled with `SELF_PAID_VOUCHER_CLAIMS_ENABLED=true`, an authenticated wallet can claim using its own native Gas balance if the platform cannot preserve its Gas reserve plus the estimated claim cost. The normal button is `免 Gas 领取`; the fallback button is `领取`, with a separate notice that the wallet pays Gas. The recipient explicitly clicks again and confirms the transaction in their wallet. OIDC-only claims cannot use this fallback. V5 still rejects all unauthorised direct claim functions.

Fallback is offered only before the server broadcasts anything. A pending or ambiguous server transaction is never replaced with a client transaction. Production requires a shared transaction lock and durable `CLAIM_PENDING_STATE_FILE`; unresolved submissions remain blocked across restarts until chain state is reconciled.

## Security invariants

- Keep `CLAIM_AUTHORIZER_PRIVATE_KEY`, `RELAYER_PRIVATE_KEY`, and `IDENTITY_PEPPER` in a managed secret store. Never put them in the frontend, Git, a DeWEB bundle, logs, screenshots, or support tickets.
- Set `EXPECTED_RELAYER_ADDRESS` to the publicly funded gas account. Production startup rejects a relayer private key that derives to any other address.
- Use separate authorizer and gas accounts. Production startup rejects a shared account.
- Back up `IDENTITY_PEPPER` and keep it stable. Rotating it changes login nullifiers and weakens login-level duplicate protection.
- Run one service replica per relayer account. The process serializes submissions to avoid nonce races. For horizontal scale, give each replica a separate funded relayer account and add a shared distributed idempotency lock first.
- Set an explicit HTTPS CORS allowlist. Wildcard origins are rejected.
- Only opened TapeOut containers are accepted. Counterfactual/unopened names are rejected to prevent funds being sent to an unusable destination.
- Deploy and validate on X Layer testnet (1952) before mainnet (196). TapeOut name resolution is enabled only on X Layer mainnet because the pinned TapeKit registry constants are mainnet constants.

## Deploy

1. Register a public OIDC SPA client. Its redirect URI is the exact TapeFlow web page origin and path.
2. Put the server variables from `.env.production.example` into the hosting provider's configuration and secret manager. Only the three secret values belong in the secret manager; do not upload a `.env` file.
3. Build from the `tapeflow-x` directory:

   ```sh
   docker build -f Dockerfile.claim-relayer -t tapeflow-claim-relayer .
   ```

4. Expose port `8787` behind HTTPS. Configure `/health/live` as liveness and `/health/ready` as readiness.
5. Set the frontend's `claimRelayer`, `oidcIssuer`, `oidcClientId`, and `oidcAudience` public values. `oidcAudience` must exactly match the backend value.
6. Fund only the gas-relayer address with a small operational OKB balance. The authorizer account does not need funds.
7. Confirm `/health/ready` returns HTTP 200 and all four checks are `true` before exposing the feature.

The private key matching the Packet Hub's immutable `CLAIM_AUTHORIZER` must be configured privately by its owner. If that key is unavailable or should not be hosted, deploy a new Packet Hub with a dedicated managed authorizer; the existing immutable address cannot be rotated.

## API

- `GET /health/live` — process liveness only.
- `GET /health/ready` — RPC chain, contract bytecode, immutable authorizer, and minimum gas-balance checks.
- `GET /v1/capabilities` — public feature metadata.
- `POST /v1/packet/claim` — OIDC bearer token plus `{ "packetId": "1", "destination": "0x... or 1.2.247" }`. Password packets also send `passwordDigest`.

Known failures use stable codes such as `login_already_claimed`, `recipient_already_claimed`, `packet_expired`, `packet_fully_claimed`, and `tapeout_container_not_opened`. Unknown RPC details are never reflected to the browser.
