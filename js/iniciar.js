/* Ethos Controle · Partida do app. Carrega por último, depois de todos os módulos. */
'use strict';
function iniciar() {
  indexar(LS.get('cat', [])); rota(); atualizarInicio(); agendarEnvio(0);
  // unidades da pessoa sempre atualizadas (acesso dado ou retirado em outro aparelho)
  api('eu', {}, true).then(j => {
    if (!j.unidades) return;
    UNIS = j.unidades; LSG.set('unidades', UNIS);
    const x = UNIS.find(u => u.id === UNI_ID); if (x) { definirUnidade(x); AUTH.papel = x.papel; guardarAuth(); if (TELA === 'inicio') desenharInicio(); }
  }).catch(() => {});
}
if (!AUTH || !AUTH.token) telaLogin();
else if (UNIS.length > 1 && !LSG.get('unidade', '')) telaUnidades();
else iniciar();
