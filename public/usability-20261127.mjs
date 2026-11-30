// Display and navigation only. Reuse the app's existing routes and readiness gates.
const $ = id => document.getElementById(id);
const chain = Number(window.TAPEFLOW_X_CONFIG.chainId);
const network = chain === 56 ? 'BSC' : 'X Layer';
const copy = {
  'zh-CN': {
    more: '更多功能', close: '关闭', pending: '暂未开放',
    receive: '扫码收款', schedule: '定时付款', lock: '条件锁仓', veil: '隐私支付',
    merchant: '商户 / API', receipt: '履约消息', cross: '跨链支付', settings: '合约与设置',
    configuration: `默认使用 ${network} 主网配置；这里仅用于本机测试覆盖。`,
    lookup: '先输入任务编号并查询，再领取或取消。',
    loading: '正在查询链上任务，请稍候。',
    wallet: '任务已到期，连接钱包后可触发领取；款项只会进入固定收款地址。',
    waiting: '任务尚未到期；可取消的任务仅限付款人在到期前取消。',
    terminal: '任务已结束，无需再次操作。',
    ready: '款项只会支付给任务的固定收款地址。',
    checking: '正在核验服务，请稍候。',
    failed: '服务核验未通过，暂时无法存款。请稍后重新核验。',
    processing: '操作处理中，请稍候。', retry: '重新核验',
    withdrawal: '先导入恢复文件并读取余额，再生成转出证明。',
    withdrawalChecking: '等待服务核验完成后，再导入恢复文件并读取余额。'
  },
  en: {
    more: 'More features', close: 'Close', pending: 'Not available yet',
    receive: 'Receive QR', schedule: 'Scheduled payments', lock: 'Conditional locks', veil: 'Privacy payments',
    merchant: 'Merchant / API', receipt: 'Fulfillment messages', cross: 'Cross-chain pay', settings: 'Contracts & settings',
    configuration: `Uses the ${network} mainnet configuration by default. Overrides here apply only to this browser for testing.`,
    lookup: 'Enter a task ID and look it up before claiming or cancelling.',
    loading: 'Looking up the onchain task…',
    wallet: 'This task is due. Connect a wallet to trigger payment to its fixed recipient.',
    waiting: 'This task is not due yet. Only the payer can cancel a cancellable task before it is due.',
    terminal: 'This task has ended. No further action is needed.',
    ready: 'Funds are paid only to the task’s fixed recipient.',
    checking: 'Checking service readiness. Please wait.',
    failed: 'Service checks did not pass. Deposits are unavailable; try checking again later.',
    processing: 'Processing. Please wait.', retry: 'Check again',
    withdrawal: 'Import your recovery file and load the balance before generating a withdrawal proof.',
    withdrawalChecking: 'Wait for service checks, then import your recovery file and load the balance.'
  },
  ko: {
    more: '더 많은 기능', close: '닫기', pending: '아직 이용 불가',
    receive: 'QR 수금', schedule: '예약 결제', lock: '조건부 잠금', veil: '프라이빗 결제',
    merchant: '가맹점 / API', receipt: '이행 메시지', cross: '크로스체인 결제', settings: '컨트랙트 및 설정',
    configuration: `기본값은 ${network} 메인넷 설정입니다. 여기서 변경한 설정은 테스트를 위해 현재 브라우저에만 적용됩니다.`,
    lookup: '작업 번호를 입력하고 조회한 후 수령하거나 취소하세요.',
    loading: '온체인 작업 조회 중…',
    wallet: '지급 시간이 되었습니다. 지갑을 연결하면 고정된 수취 주소로 지급을 실행할 수 있습니다.',
    waiting: '아직 지급 시간이 아닙니다. 취소 가능한 작업은 지급 시간 전에 결제자만 취소할 수 있습니다.',
    terminal: '종료된 작업입니다. 추가 작업이 필요하지 않습니다.',
    ready: '자금은 작업에 지정된 고정 수취 주소로만 지급됩니다.',
    checking: '서비스 준비 상태 확인 중입니다. 잠시 기다려 주세요.',
    failed: '서비스 검증을 통과하지 못해 예치할 수 없습니다. 잠시 후 다시 확인해 주세요.',
    processing: '처리 중입니다. 잠시 기다려 주세요.', retry: '다시 확인',
    withdrawal: '복구 파일을 가져오고 잔액을 조회한 후 출금 증명을 생성하세요.',
    withdrawalChecking: '서비스 검증이 끝난 후 복구 파일을 가져오고 잔액을 조회하세요.'
  }
};
const dialog = $('more-functions-dialog');
const opener = $('more-functions-button');
const closer = $('more-functions-close');
function text(element, value) {
  if (element && element.textContent !== value) element.textContent = value;
}
function help(id, after) {
  const node = document.createElement('p');
  node.id = id;
  node.className = 'action-help';
  node.setAttribute('data-i18n-skip', '');
  node.setAttribute('role', 'status');
  node.setAttribute('aria-live', 'polite');
  after.after(node);
  return node;
}
const scheduleHelp = help('schedule-action-help', $('schedule-claim').parentElement);
const privacyHelp = help('privacy-action-help', $('shielded-deposit-submit'));
const privacyText = document.createElement('span');
const retry = document.createElement('button');
retry.id = 'privacy-action-retry';
retry.type = 'button';
retry.hidden = true;
privacyHelp.append(privacyText, retry);
const withdrawalHelp = help('privacy-withdrawal-help', $('shielded-withdraw-submit'));
for (const id of ['schedule-claim', 'schedule-cancel']) $(id).setAttribute('aria-describedby', scheduleHelp.id);
$('shielded-deposit-submit').setAttribute('aria-describedby', privacyHelp.id);
$('shielded-withdraw-submit').setAttribute('aria-describedby', withdrawalHelp.id);

function render() {
  const t = copy[document.documentElement.lang] || copy['zh-CN'];
  opener.setAttribute('aria-label', t.more);
  opener.title = t.more;
  closer.setAttribute('aria-label', t.close);
  text($('more-functions-title'), t.more);
  dialog.querySelector('nav').setAttribute('aria-label', t.more);
  text($('more-functions-network'), `${network} · ${chain}`);
  dialog.querySelectorAll('[data-more-label]').forEach(node => text(node, t[node.dataset.moreLabel]));
  text($('more-functions-cross-note'), t.pending);
  $('more-functions-cross-note').hidden = chain !== 56;
  if (chain === 56) dialog.querySelector('[data-page-link="cross"]').title = t.pending;
  text($('settings-network-description'), t.configuration);

  const detail = $('schedule-detail');
  const state = detail.dataset.lookupState;
  const reason = state === 'loading' ? 'loading' : state === 'loaded' ? detail.dataset.actionHint || 'ready' : 'lookup';
  text(scheduleHelp, t[reason]);
  const status = $('privacy-health-status');
  const disabled = $('shielded-deposit-submit').disabled;
  const busy = $('privacy-asset-select').disabled;
  const failed = status.classList.contains('error');
  const passed = status.classList.contains('success');
  privacyHelp.hidden = !disabled;
  text(privacyText, failed ? t.failed : passed ? t.processing : t.checking);
  text(retry, t.retry);
  retry.hidden = !disabled || !failed || busy;
  withdrawalHelp.hidden = !$('shielded-withdraw-submit').disabled;
  text(withdrawalHelp, busy && passed ? t.processing : passed ? t.withdrawal : t.withdrawalChecking);
}

opener.addEventListener('click', () => {
  if (!window.TapeFlowX || dialog.open) return;
  render();
  dialog.showModal();
  opener.setAttribute('aria-expanded', 'true');
});
closer.addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});
dialog.addEventListener('click', event => {
  const link = event.target.closest('[data-page-link]');
  if (link && link.getAttribute('aria-disabled') !== 'true') dialog.close();
}, true);
dialog.addEventListener('close', () => opener.setAttribute('aria-expanded', 'false'));
matchMedia('(max-width: 940px)').addEventListener('change', event => {
  if (!event.matches && dialog.open) dialog.close();
});
retry.addEventListener('click', () => {
  // Explicit user retry through the existing verifier; no duplicate or bypassed checks.
  if (!$('privacy-asset-select').disabled) $('privacy-health-check').click();
});
const observer = new MutationObserver(render);
observer.observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
observer.observe($('schedule-detail'), {attributes: true, attributeFilter: ['data-lookup-state', 'data-action-hint']});
observer.observe($('privacy-health-status'), {attributes: true, childList: true, subtree: true, characterData: true});
for (const id of ['shielded-deposit-submit', 'shielded-withdraw-submit', 'privacy-asset-select']) {
  observer.observe($(id), {attributes: true, attributeFilter: ['disabled']});
}
render();
