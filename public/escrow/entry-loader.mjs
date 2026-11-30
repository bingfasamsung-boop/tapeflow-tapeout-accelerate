// The legacy hosted origin must navigate before any API or wallet interaction.
if(!window.TAPEFLOW_CANONICAL_REDIRECT){
  const {initModeUI}=await import('../mode-ui.mjs');initModeUI();
  if(window.TapeFlowMode?.isDemoMode)await import('../demo-escrow.mjs');
  else if(window.TapeFlowMode?.isWatchMode)await import('../watch-escrow.mjs');
  else await import('./app.mjs');
}
