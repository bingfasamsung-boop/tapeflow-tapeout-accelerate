import fs from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const envFile = process.env.TAPEFLOW_ENV_FILE || "/etc/tapeflow-claim-relayer/env";
const current = fs.readFileSync(envFile, "utf8");
if (/^RELAYER_PRIVATE_KEY=/m.test(current) && !process.argv.includes("--rotate")) {
  throw new Error("RELAYER_PRIVATE_KEY already exists; refusing to rotate without --rotate");
}

const privateKey = generatePrivateKey();
const account = privateKeyToAccount(privateKey);
const kept = current
  .split(/\r?\n/)
  .filter((line) => line && !line.startsWith("RELAYER_PRIVATE_KEY=") && !line.startsWith("EXPECTED_RELAYER_ADDRESS="));
kept.push(`EXPECTED_RELAYER_ADDRESS=${account.address}`);
kept.push(`RELAYER_PRIVATE_KEY=${privateKey}`);

const temporary = `${envFile}.new`;
fs.writeFileSync(temporary, `${kept.join("\n")}\n`, { mode: 0o600 });
fs.chmodSync(temporary, 0o600);
fs.renameSync(temporary, envFile);
privateKey.fill?.(0);

console.log(`Generated dedicated Gas Relayer address: ${account.address}`);
console.log("The private key was written only to the root-owned server environment file.");
