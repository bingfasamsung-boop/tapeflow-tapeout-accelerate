import { spawn } from "node:child_process";

// The V4 and V5 services may share one gas account. Keep the lock until the
// transaction has a receipt, so a second process cannot reuse its nonce.
export async function withSharedTransactionLock(lockFile, task) {
  if (!lockFile) return task();

  const holder = spawn("/usr/bin/flock", [
    "-x", "-w", "180", lockFile,
    "/bin/sh", "-c", "printf 'LOCKED\\n'; IFS= read -r _"
  ], { stdio: ["pipe", "pipe", "pipe"] });

  try {
    await new Promise((resolve, reject) => {
      let output = "";
      let settled = false;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        reject(error);
      };
      holder.on("error", fail);
      holder.on("exit", (code) => fail(new Error(`Shared transaction lock exited before acquisition (${code})`)));
      holder.stdout.on("data", (chunk) => {
        if (settled) return;
        output += chunk.toString("utf8");
        if (output.includes("LOCKED\n")) {
          settled = true;
          resolve();
        }
      });
    });

    if (holder.exitCode !== null) throw new Error("Shared transaction lock was lost");
    return await task();
  } finally {
    if (holder.exitCode === null) {
      holder.stdin.end("\n");
      await new Promise((resolve) => holder.once("close", resolve));
    }
  }
}
