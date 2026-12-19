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
  // ícone de informação ao lado do rótulo: no celular não há mouse para a dica, então o toque abre a explicação
  const info = (el, t) => el.insertAdjacentHTML('beforeend', `<button type="button" class="info" data-dica="${esc(t)}" aria-label="Ajuda"><svg aria-hidden="true"><use href="#i-info"/></svg></button>`);
  for (const p of document.querySelectorAll('p.ajuda:not([id]), p.aviso-txt.fixo')) {
    // ajuda curta embaixo de um campo: sai da tela e vira dica do campo
    const ant = p.previousElementSibling, t = p.textContent.trim();
    if (t.length < 90 && ant && ant.matches('input, select, textarea, .balao, [data-balao]')) {
      const rot = ant.id && document.querySelector(`label[for="${ant.id}"]`);
      if (rot) { info(rot, t); ant.setAttribute('aria-description', t); } else ant.title = t;
      p.hidden = true; continue;
    }
    if (t.length < 70) { if (ant && ant.matches('h2, h3, label, .rot')) info(ant, t); else if (ant) ant.title = t; p.hidden = true; continue; }
    p.classList.add('longa'); p.tabIndex = 0; p.title = p.textContent.trim();
  }
}
document.addEventListener('click', e => { const p = e.target.closest('p.longa'); if (p) p.classList.toggle('aberta'); });
enxugar();
// versão de avaliação (ethos.grupocevar.com/teste): avisa na entrada e no título da aba
if (/\/teste\//.test(location.pathname)) { document.title = 'Ethos · Teste'; $('l-sub').textContent = 'Versão de teste'; document.documentElement.classList.add('versao-teste'); }
function iniciar() {
  // uma chamada só na abertura: o Início já traz as unidades da pessoa (acesso dado ou retirado em outro aparelho);
  // o envio de leituras pendentes começa logo depois, sem disputar o servidor com o Início
  indexar(LS.get('cat', [])); rota(); atualizarInicio().finally(() => agendarEnvio(0));
}
// aparelho parado há mais de 3 horas: volta para a entrada antes de mostrar qualquer tela
if (AUTH && AUTH.token && LSG.get('ativo', 0) && Date.now() - LSG.get('ativo', 0) >= INATIVO_MS) checarInatividade();
else if (!AUTH || !AUTH.token) telaLogin();
else if (UNIS.length > 1 && !LSG.get('unidade', '')) telaUnidades();
else iniciar();
// abrir sem internet: o service worker guarda o site no aparelho (sw.js). A versão vem do ?v= dos scripts,
// então cada publicação nova instala uma caixa nova e apaga a anterior.
if ('serviceWorker' in navigator && window.isSecureContext) {
  const v = (/[?&]v=([^&]+)/.exec((document.querySelector('script[src*="ethos.js"], script[src*="nucleo.js"]') || {}).src || '') || [])[1] || '';
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js?v=' + v).catch(e => console.error('service worker', e)));
}
