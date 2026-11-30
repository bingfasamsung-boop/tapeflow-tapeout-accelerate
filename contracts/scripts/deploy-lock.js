const hre = require("hardhat");

async function main() {
  const adapters = (process.env.LOCK_ADAPTERS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const lock = await (await hre.ethers.getContractFactory("TapeLockV1")).deploy(adapters);
  await lock.waitForDeployment();
  console.log("TapeLockV1", await lock.getAddress());
  console.log("Allowed adapters", adapters.length ? adapters.join(",") : "none (time locks only)");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
