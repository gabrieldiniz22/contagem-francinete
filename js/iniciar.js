/* Ethos Controle · Partida do app. Carrega por último, depois de todos os módulos. */
'use strict';
/* Visual mais limpo: as explicações fixas das telas saem da vista.
   Descrição de item de menu e de interruptor vira dica (aparece ao passar o mouse);
   texto de ajuda longo fica numa linha só e abre inteiro ao tocar. */
function enxugar() {
  for (const sm of document.querySelectorAll('.lista-linhas small:not([id]), label.chave small:not([id])')) {
    const alvo = sm.closest('a, button, label'); if (!alvo) continue;
    if (!alvo.dataset.dica) alvo.dataset.dica = sm.textContent.trim().replace(/^./, c => c.toUpperCase());
    sm.classList.add('desc');
  }
  for (const p of document.querySelectorAll('p.ajuda:not([id]), p.aviso-txt.fixo')) {
    // ajuda curta embaixo de um campo: sai da tela e vira dica do campo
    const ant = p.previousElementSibling;
    if (p.textContent.trim().length < 90 && ant && ant.matches('input, select, textarea, .balao, [data-balao]')) { ant.title = p.textContent.trim(); p.hidden = true; continue; }
    if (p.textContent.trim().length < 70) { if (ant) ant.title = p.textContent.trim(); p.hidden = true; continue; }
    p.classList.add('longa'); p.tabIndex = 0; p.title = p.textContent.trim();
  }
}
document.addEventListener('click', e => { const p = e.target.closest('p.longa'); if (p) p.classList.toggle('aberta'); });
enxugar();
function iniciar() {
  indexar(LS.get('cat', [])); rota(); atualizarInicio(); agendarEnvio(0);
  // unidades da pessoa sempre atualizadas (acesso dado ou retirado em outro aparelho)
  api('eu', {}, true).then(j => {
    if (!j.unidades) return;
    UNIS = j.unidades; LSG.set('unidades', UNIS);
    const x = UNIS.find(u => u.id === UNI_ID); if (x) { definirUnidade(x); AUTH.papel = x.papel; guardarAuth(); if (TELA === 'inicio') desenharInicio(); }
  }).catch(() => {});
}
// aparelho parado há mais de 3 horas: volta para a entrada antes de mostrar qualquer tela
if (AUTH && AUTH.token && LSG.get('ativo', 0) && Date.now() - LSG.get('ativo', 0) >= INATIVO_MS) checarInatividade();
else if (!AUTH || !AUTH.token) telaLogin();
else if (UNIS.length > 1 && !LSG.get('unidade', '')) telaUnidades();
else iniciar();
