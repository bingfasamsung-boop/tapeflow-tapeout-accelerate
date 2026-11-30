# TapeFlow P3 privacy operator

Production-side Association Set Provider for the X Layer Privacy Pools deployment. It never receives a mnemonic, nullifier, secret, recovery password, or unencrypted recovery file.

## Fail-closed contract

- Rebuilds the pool state from finalized `Deposited` and `Withdrawn` logs.
- Applies the mounted `blocked-labels.json` policy to public deposit labels.
- Pins the full association-set snapshot to IPFS before the independent Postman account publishes its root on-chain. Production can use a host-local Kubo API (default) or an authenticated Pinata API; the Kubo API must never listen on a public interface.
- Bootstraps an empty pool with one documented sentinel field element so the operator can be healthy before accepting the first deposit; the sentinel is never treated as a user label.
- Holds an ASP-root lease while a browser generates a proof, preventing an immediately stale withdrawal proof.
- Obtains a short-lived signed fee commitment from the relayer and returns only public Merkle data to the browser.
- `/health` is HTTP 200 only when RPC sync is fresh, the persisted root equals `latestRoot()`, the Postman role is still present, the relayer is online, and both service wallets meet `MIN_SERVICE_BALANCE_WEI`.

`POSTMAN_PRIVATE_KEY` and any remote-provider `IPFS_API_TOKEN` must come from the host secret manager. Do not write either into this repository, an image, frontend configuration, shell history, or a support ticket. For local Kubo, set `IPFS_PROVIDER=kubo`, keep the API bound to `127.0.0.1:5001`, and leave the token empty.

## Policy file

Mount `/data/blocked-labels.json` read-write only for the compliance/operator process. The public service reads it but exposes no administration endpoint. A malformed policy makes sync and health fail closed.

## Local verification

```powershell
pnpm install --ignore-scripts
pnpm test
```

Production launch requires the deployed EntryPoint, native pool, deployment block, funded Postman/relayer accounts, IPFS credentials, TLS reverse proxies, alerting and a successful canary deposit-withdraw-ragequit drill. The service intentionally cannot satisfy these requirements with placeholder addresses.
