window.TAPEFLOW_X_CONFIG = Object.freeze({
  version: "2.10.6-xlayer-packet-v5-bem",
  chainId: 196,
  chainHex: "0xc4",
  chainName: "X Layer Mainnet",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: ["https://rpc.xlayer.tech", "https://xlayerrpc.okx.com"],
  explorer: "https://www.oklink.com/xlayer",
  feeRecipient: "0x382e86E61b8C3aD6c32b8EEfdF81C5E9819703e6",
  fees: { packetBps: 10, escrowBps: 100, privacyBps: 100 },
  contracts: {
    hub: "0xD0FeCB3371d5DdCde9bfeF436D1E0DFBa8B8e074",
    escrow: "0x1913374b8B09C02eE1aC85d5215785aaeB99ca04",
    packetV2: "0xAEbAc1a120908E8E3a860b2f7a30b4052463C436",
    packetV5: "0x56eA6a3060Eb89D2E53F925dEfc37D0CC347C189",
    packetLegacyV3: "0x835013abde483776e80B8D1100935399b5DE7c0a",
    policy: "0xf3abe290C5086b39e7E25A8786A18Ce53E08e47A",
    circuitPolicy: "0x73Bebf28704e0D4e56eDD559291484c18C091Ed5",
    intent: "0xA0b0308bE0bD57700ac1C6Abdf0Df80Fa46cB479",
    lock: "0x83Fe48c687Da4557668a7DAb937B638DD75FdE2f",
    priceOracle: "0x6fE2CAcE8c8cD8D5f833aC6d9d479E6050e8549c",
    processor: "0x173b0C58d08e053ae6a2c2Ffe4bB51C37C03C9A3",
    circuit: "1.2.247",
    claimAuthorizer: "0xC4537A2e9401CB4425F06ac06A196a0A0A8f11a8",
    privacy: "0x9dD6EE0f62f7D6c5dEb6236973b7176cD0064f60",
    privacyPool: "0xc3848137D254716676FE71d7DB0324d7675090cE",
    privacyDeploymentBlock: 72109101
  },
  services: {
    claimRelayer: "https://api.tapeflow.world",
    claimRelayerV5: "https://api.tapeflow.world/xlayer-v5",
    oraclePublisherSigner: "0x1B6cF2Af00f3a2BF15D792DDf9a90b0411279D7b",
    oidcIssuer: "",
    oidcClientId: "",
    oidcAudience: "",
    oidcScope: "openid profile email",
    oidcTokenField: "access_token",
    privacyRelayer: "https://api.tapeflow.world/privacy-relayer",
    privacyAsp: "https://api.tapeflow.world/privacy",
    privacyRpc: "https://api.tapeflow.world/privacy/rpc"
  },
  tapeSend: {
    hub: "0xe61a9c7213a6aa616c246a2b569e555b417b25ee",
    implementation: "0xdcc57797089ebd9f26e686379a4323f353a3f9c6",
    sealed: false,
    sourceCommit: "f1831a44160e7a5a31385c05f1cdf64f25619516"
  },
  tokens: [{
    address: "0x60e62Efa9405d6873C5deaBD4E6CC91c25363952",
    name: "BEM", symbol: "BEM", decimals: 8
  }]
});

// Keep the two chains' addresses and browser state separate. The BSC contract
// addresses below have bytecode/role checks; BSC advanced services are configured.
if (new URLSearchParams(location.search).get("network") === "bsc") {
  const localPacketStaging = ["localhost", "127.0.0.1"].includes(location.hostname)
    && new URLSearchParams(location.search).get("staging") === "1";
  window.TAPEFLOW_X_CONFIG = Object.freeze({
    version: "2.11.3-bsc-advanced",
    lockPriceReady: false,
    chainId: 56,
    chainHex: "0x38",
    chainName: "BNB Smart Chain",
    nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
    rpcUrls: ["https://bsc-dataseed.bnbchain.org"],
    explorer: "https://bscscan.com",
    feeRecipient: "0x382e86E61b8C3aD6c32b8EEfdF81C5E9819703e6",
    fees: { packetBps: 10, escrowBps: 100, privacyBps: 100 },
    contracts: {
      hub: "0x2bc37ff242fcf0ac022E829ccB3b324B7cCefC08",
      budgetPolicy: "0x1855b71e4a9731F6C8Bff577cB3346643D8baBE9",
      escrow: "0xeb0aCc10951177E0947f5C1FfAb72d082eE5aafC",
      packetV2: "0x29Ce9fb40f65E90B4bA6DA3dA26Deb1e7A492c7C",
      packetV5: "0x1Da94525828ed486675630cB8ba8e21F7656e565",
      packetLegacyV3: "",
      policy: "0xA388e2DCeA84eb3d38e32c7AfbdfE112b4b61D34",
      circuitPolicy: "", intent: "0x25dFc86B58153d1061891dBCb14E0c7bcf6418c5",
      lock: "0x6a04a4ee4BF94aB64D5dAe5897503cfb0a8869D1",
      priceOracle: "0x864E5419b8395B7a6921ee77d02b7e9ED8491853",
      processor: "", circuit: "",
      claimAuthorizer: "0xD25609a9CfCdBAdc4Ff777B9dF18F01a4330bc08",
      privacy: "0xfA727693f382225371B57AA59d83Ac24633F63Ae", privacyPool: "0x196141485858E1061eb998d27f32d6aa745754E1", privacyDeploymentBlock: 126411203,
      privacyAsset: "0x5ce033B2bFCa3Af30b3e8C8457DeaF776A8b695a",
      privacyDecimals: 8
    },
    services: {
      claimRelayer: localPacketStaging ? `${location.origin}/bsc-api` : "https://api.tapeflow.world/bsc",
      claimRelayerV5: "https://api.tapeflow.world/bsc-v5",
      oraclePublisherSigner: "0x153C292D2d1c56644A3a9Aa79590927B01b54cC4", oidcIssuer: "",
      oidcClientId: "", oidcAudience: "", oidcScope: "openid profile email",
      oidcTokenField: "access_token", privacyRelayer: "https://api.tapeflow.world/bsc-privacy-relayer", privacyAsp: "https://api.tapeflow.world/bsc-privacy", privacyRpc: "https://api.tapeflow.world/bsc-privacy/rpc",
      privacyRelayerSigner: "0xB4e65c8c767186c456401f7079B4A894324deC76", merchantApi: "https://api.tapeflow.world/bsc-merchant"
    },
    tapeSend: {
      hub: "0xe61a9c7213a6aa616c246a2b569e555b417b25ee",
      implementation: "0x80afe7b77f2dfd08e9feab7675780bac34a7ee85",
      sealed: false,
      sourceCommit: ""
    },
    tokens: [{
      address: "0x5ce033B2bFCa3Af30b3e8C8457DeaF776A8b695a",
      name: "BEM", symbol: "BEM", decimals: 8
    }, {
      address: "0x55d398326f99059ff775485246999027b3197955",
      name: "Binance-Peg USDT", symbol: "USDT", decimals: 18
    }]
  });
}

// PRIVACY_ASSETS_V1: verified pools only; existing contract/service settings preserved.
window.TAPEFLOW_X_CONFIG=Object.freeze({...window.TAPEFLOW_X_CONFIG,privacyAssets:({"56":[{"pool":"0x196141485858E1061eb998d27f32d6aa745754E1","asset":"0x5ce033B2bFCa3Af30b3e8C8457DeaF776A8b695a","deploymentBlock":126411203,"symbol":"BEM","decimals":8,"minimum":"1","minimumDeposit":"100000000","withdrawFeeBps":100,"feeMode":"fixed-platform-gas"},{"pool":"0x95d56E127a0A6f8b0d18447b89Fe965B29ceDce9","asset":"0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE","deploymentBlock":126848734,"symbol":"BNB","decimals":18,"minimum":"0.001","minimumDeposit":"1000000000000000","withdrawFeeBps":100,"feeMode":"fixed-platform-gas"},{"pool":"0x2af7b3868D42554B3F7ab9407702b9B1d7d6D70b","asset":"0x55d398326f99059fF775485246999027B3197955","deploymentBlock":126849154,"symbol":"USDT","decimals":18,"minimum":"1","minimumDeposit":"1000000000000000000","withdrawFeeBps":100,"feeMode":"fixed-platform-gas"}],"196":[{"pool":"0xc3848137D254716676FE71d7DB0324d7675090cE","asset":"0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE","deploymentBlock":72109101,"symbol":"OKB","decimals":18,"minimum":"0.0005","minimumDeposit":"500000000000000","feeMode":"dynamic"},{"pool":"0x4F07bfcda3D55cf801d8FB180100ad52dC7CF4F1","asset":"0x1E4a5963aBFD975d8c9021ce480b42188849D41d","deploymentBlock":72876559,"symbol":"USDT","decimals":6,"minimum":"1","minimumDeposit":"1000000","withdrawFeeBps":100,"feeMode":"fixed-platform-gas"},{"pool":"0x462aEaC1f7F788bF6a8a2370b7d8B5B17208887f","asset":"0x60e62Efa9405d6873C5deaBD4E6CC91c25363952","deploymentBlock":72876858,"symbol":"BEM","decimals":8,"minimum":"1","minimumDeposit":"100000000","withdrawFeeBps":100,"feeMode":"fixed-platform-gas"}]})[window.TAPEFLOW_X_CONFIG.chainId],services:{...window.TAPEFLOW_X_CONFIG.services,privacyRelayerSigner:window.TAPEFLOW_X_CONFIG.chainId===56?window.TAPEFLOW_X_CONFIG.services.privacyRelayerSigner:"0x94084A5CD4A6752093c67d85372F4c2846341fab"}});

// PACKET_V6_MAINNET: immutable deployments verified through two nodes per chain.
window.TAPEFLOW_X_CONFIG=Object.freeze({...window.TAPEFLOW_X_CONFIG,contracts:{...window.TAPEFLOW_X_CONFIG.contracts,packetV6:window.TAPEFLOW_X_CONFIG.chainId===56?"0xf5Fa7390B61075637Af2Ea061b5924188aC7682f":"0xf980aA362DDE7371c0178F99a22C92431e0E6B51"},services:{...window.TAPEFLOW_X_CONFIG.services,claimRelayerV6:"https://api.tapeflow.world/"+(window.TAPEFLOW_X_CONFIG.chainId===56?"bsc-v6":"xlayer-v6")}});
