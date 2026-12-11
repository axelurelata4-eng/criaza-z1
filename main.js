(async () => {
  try { await iniciar(); } catch (e) { console.error(e); S = bdVacia(null); }
  iniciarEventos(); montarCfg();
  renderApp();
})();
