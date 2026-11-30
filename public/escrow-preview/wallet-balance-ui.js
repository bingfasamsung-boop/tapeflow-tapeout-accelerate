/* Read-only wallet display. No signing, approvals, transfers or stored balances. */
(() => {
  "use strict";
  function compactAmount(value, places = 5) {
    const [whole, fraction = ""] = String(value).split(".");
    const integer = BigInt(whole);
    for (const [scale, suffix] of [[12, "T"], [9, "B"], [6, "M"], [3, "K"]]) {
      if (integer >= 10n ** BigInt(scale)) {
        const divisor = 10n ** BigInt(scale);
        const tail = ((integer % divisor) * 100n / divisor).toString().padStart(2, "0").replace(/0+$/, "");
        return (integer / divisor).toString() + (tail ? "." + tail : "") + suffix;
      }
    }
    const tail = fraction.slice(0, places).replace(/0+$/, "");
    if (integer === 0n && !tail && /[1-9]/.test(fraction)) return "<0." + "0".repeat(places - 1) + "1";
    return whole + (tail ? "." + tail : "");
  }
  function create({config, ethers: E, getWallet, timeoutMs = 12000}) {
    const $ = id => document.getElementById(id);
    const bem = config.tokens.find(token => token.symbol === "BEM");
    const native = config.nativeCurrency;
    let revision = 0;
    const bounded = promise => {
      let timer;
      return Promise.race([promise, new Promise((_, reject) => {timer = setTimeout(() => reject(new Error("balance timeout")), timeoutMs)})]).finally(() => clearTimeout(timer));
    };
    function asset(kind, value) {
      const symbol = kind === "native" ? native.symbol : "BEM";
      const full = value === null ? "—" : E.formatUnits(value, kind === "native" ? native.decimals : bem.decimals);
      const header = $("wallet-" + kind + "-balance");
      header.textContent = (value === null ? full : compactAmount(full, kind === "native" ? 5 : 4)) + " " + symbol;
      header.title = full + " " + symbol;
      $("wallet-" + kind + "-full").textContent = full + " " + symbol;
      if (kind === "native") $("okb-balance").textContent = full + " " + symbol;
    }
    function busy(value) {
      $("wallet-header-balances").setAttribute("aria-busy", String(value));
      $("refresh-wallet-balances").disabled = value;
    }
    function status(text) {$("wallet-balance-status").textContent = text}
    function reset() {
      revision++;
      $("wallet-header-balances").hidden = !getWallet().account;
      $("wallet-account-address").textContent = getWallet().account || "";
      $("wallet-balance-network").textContent = config.chainName;
      asset("native", null);asset("bem", null);busy(false);status("");
    }
    async function refresh() {
      const snapshot = getWallet();
      if (!snapshot.account || !snapshot.provider) {reset();return}
      const request = ++revision;
      const current = () => request === revision && getWallet().account === snapshot.account && getWallet().provider === snapshot.provider;
      asset("native", null);asset("bem", null);busy(true);status("正在读取余额…");
      try {
        const network = await bounded(snapshot.provider.getNetwork());
        if (Number(network.chainId) !== config.chainId) throw new Error("wallet chain mismatch");
        const result = await Promise.allSettled([
          bounded(snapshot.provider.getBalance(snapshot.account)),
          bounded(bem ? new E.Contract(bem.address, ["function balanceOf(address) view returns (uint256)"], snapshot.provider).balanceOf(snapshot.account) : Promise.reject(new Error("BEM not configured")))
        ]);
        const after = await bounded(snapshot.provider.getNetwork());
        if (!current()) return;
        if (Number(after.chainId) !== config.chainId) throw new Error("wallet chain mismatch");
        result.forEach((item, index) => asset(index === 0 ? "native" : "bem", item.status === "fulfilled" ? item.value : null));
        status(result.some(item => item.status === "rejected") ? "余额读取失败，请刷新重试" : "");
      } catch {
        if (current()) {asset("native", null);asset("bem", null);status("余额读取失败，请刷新重试")}
      } finally {if (current()) busy(false)}
    }
    $("refresh-wallet-balances").onclick = refresh;
    reset();
    return Object.freeze({reset, refresh});
  }
  window.TapeFlowWalletBalances = Object.freeze({create, compactAmount});
})();
