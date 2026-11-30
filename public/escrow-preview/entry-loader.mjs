// The legacy hosted origin must navigate before any API or wallet interaction.
if(!window.TAPEFLOW_CANONICAL_REDIRECT)await import('./app.mjs');
