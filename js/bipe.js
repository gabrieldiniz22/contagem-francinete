/* Ethos Controle · Bipe no Início: a pistola lê um produto na tela inicial e o app oferece começar
   (ou continuar) uma operação já com esse produto lido. Nada é gravado até a pessoa escolher. */
'use strict';
let BIP_PEND = null;            // código que entra como primeira leitura da operação aberta
let BIP_P = null;               // produto reconhecido na folha
const BIP = { buf: '', t0: 0, tu: 0 };

// a pistola digita o código inteiro muito rápido e termina com Enter; uma pessoa não digita assim
document.addEventListener('keydown', e => {
  if (TELA !== 'inicio' || !AUTH) return;
  const alvo = e.target;
  if (alvo && (alvo.matches('input, textarea, select') || alvo.isContentEditable)) return;
  if (DLG || ['mv', 'tf', 'ger'].some(f => folhaAberta(f))) return;
  const agora = performance.now();
  if (e.key === 'Enter' || e.key === 'Tab') {
    const v = BIP.buf, ms = BIP.tu - BIP.t0; BIP.buf = '';
    if (v.length >= 4 && ms / (v.length - 1) < 45) { e.preventDefault(); bipouNoInicio(v); }
    return;
  }
  if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!BIP.buf || agora - BIP.tu > 80) { BIP.buf = ''; BIP.t0 = agora; }
  BIP.buf += e.key; BIP.tu = agora;
}, true);

function bipouNoInicio(valor) {
  const v = String(valor).replace(/\s+/g, '');
  const kit = kitDe(v), p = kit ? kit.p : achar(v);
  if (!p) {
    som(false);
    if (folhaAberta('bp')) fecharFolha('bp');
    toast('Código ' + v + ' não está cadastrado nesta unidade. Nada foi aberto.', { tipo: 'aviso' });
    return;
  }
  som(true);
  // atalho: abre direto a última operação usada
  const ult = LS.get('ultOp', '');
  if (LS.get('bipeDireto', false) && ult && tipoValido(ult)) { BIP_PEND = v; abrirOperacao(ult, isoLocal(new Date()), 'pistola').catch(err => { BIP_PEND = null; toast(err.message, { tipo: 'erro' }); }); return; }
  BIP_P = { p, v }; desenharBipe();
  if (!folhaAberta('bp')) abrirFolha('bp');
  else { const c = $('bp-prod'); c.classList.remove('pulso'); void c.offsetWidth; c.classList.add('pulso'); }
}
const tipoValido = t => { if (!t) return false; const i = tipoInfo(t), ids = UNI.locais.map(l => l.id); return i.tr ? ids.includes(i.de) && ids.includes(i.para) && i.de !== i.para : ids.includes(i.local); };
const mesmoTipo = (a, b) => JSON.stringify(tipoInfo(a)) === JSON.stringify(tipoInfo(b));

function desenharBipe() {
  const { p } = BIP_P, ops = [], ids = UNI.locais.map(l => l.id);
  $('bp-prod').innerHTML = `<strong>${esc(p.n)}</strong><small>Cód. ${esc(p.c)} · ${esc(p.gr)}</small>`;
  // operação já aberta neste aparelho: continuar nela
  const a = ATUAL && ATUAL.sessao;
  if (a && a.status === 'aberta' && !ATUAL.req && (ehTransf(a) ? pode('separar') : pode('contar'))) ops.push(['continuar', '#i-contar', 'Continuar ' + titS(a).toLowerCase(), nomeS(a)]);
  if (pode('separar') && ids.length > 1) {
    let t = LS.get('ultTr', ''); if (!tipoValido(t) || !t.startsWith('tr:')) t = 'tr:' + ids[0] + '>' + ids[1];
    if (!(a && a.status === 'aberta' && mesmoTipo(a.tipo, t))) ops.push(['op:' + t, '#i-transf', 'Transferência', nomeLocal(tipoInfo(t).de) + ' para ' + nomeLocal(tipoInfo(t).para)]);
    ops.push(['outra:transferencia', '#i-transf', 'Transferência com outro trajeto', 'Escolher origem e destino']);
  }
  if (pode('contar')) {
    const t = LS.get('ultInv', '');
    if (tipoValido(t) && t.startsWith('inv:')) { if (!(a && a.status === 'aberta' && mesmoTipo(a.tipo, t))) ops.push(['op:' + t, '#i-contar', 'Contagem', nomeLocal(tipoInfo(t).local)]); ops.push(['outra:contagem', '#i-contar', 'Contagem em outro local', 'Escolher o local']); }
    else ops.push(['outra:contagem', '#i-contar', 'Contagem', 'Escolher o local']);
  }
  let nota = '';
  if (pode('requisitar')) {
    if (!cozinha()) ops.push(['req', '#i-pedido', 'Requisição', 'Pedir este produto ao estoque']);
    else if (porIns()[p.c]) ops.push(['req', '#i-pedido', 'Requisição', 'Pedir este insumo ao estoque']);
    else nota = 'Este produto não está na lista de insumos, por isso não aparece a opção de requisição.';
  }
  $('bp-lista').innerHTML = ops.map(o => `<li class="mv-op"><button data-bp="${esc(o[0])}" data-dica="${esc(o[3])}"><svg class="ic"><use href="${o[1]}"/></svg><span class="txt"><strong>${esc(o[2])}</strong><small>${esc(o[3])}</small></span><svg class="seta"><use href="#i-seta"/></svg></button></li>`).join('')
    || '<li><div class="linha-info"><span class="txt"><strong>Nenhuma operação disponível</strong><small>O seu perfil nesta unidade não movimenta estoque.</small></span></div></li>';
  $('bp-nota').textContent = nota; $('bp-nota').hidden = !nota;
}

$('bp-lista').onclick = async e => {
  const b = e.target.closest('button[data-bp]'); if (!b || !BIP_P) return;
  const k = b.dataset.bp, { p, v } = BIP_P;
  if (k.startsWith('op:')) {
    ocupado(b, true); BIP_PEND = v;
    try { await abrirOperacao(k.slice(3), isoLocal(new Date()), 'pistola'); fecharFolha('bp'); }
    catch (err) { BIP_PEND = null; toast(err.message, { tipo: 'erro' }); }
    ocupado(b, false); return;
  }
  fecharFolha('bp');
  if (k === 'continuar') { BIP_PEND = v; ATUAL.modo = 'pistola'; LS.set('atual', ATUAL); location.hash = '#leitura'; return; }
  if (k.startsWith('outra:')) {
    // a leitura fica guardada e entra assim que a operação for aberta na tela Nova
    BIP_PEND = v; location.hash = '#novo-' + k.slice(6);
    return;
  }
  if (k === 'req') {
    if (cozinha()) { RN[p.c] = arred((RN[p.c] || 0) + 1); LS.set('rnRasc', RN); location.hash = '#rcz-nova'; toast(p.n + ' entrou no pedido.', { tipo: 'ok' }); }
    else { const r = LS.get('rqRascunho', []); const i = r.find(x => x.c === p.c); if (i) i.q++; else r.unshift({ c: p.c, q: 1 }); LS.set('rqRascunho', r); location.hash = '#novo-requisicao'; toast(p.n + ' entrou no pedido.', { tipo: 'ok' }); }
  }
};
$('bp-fechar').onclick = () => { BIP_P = null; fecharFolha('bp'); };
$('bp').onclick = e => { if (e.target === $('bp')) { BIP_P = null; fecharFolha('bp'); } };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && folhaAberta('bp')) { BIP_P = null; fecharFolha('bp'); } });

// atalho de dias corridos: bipar no Início abre direto a última operação usada neste aparelho
$('bipe-direto').checked = !!LS.get('bipeDireto', false);
$('bipe-direto').onchange = e => {
  LS.set('bipeDireto', e.target.checked);
  toast(e.target.checked ? (LS.get('ultOp', '') ? 'Ao bipar no Início, a última operação abre direto.' : 'Ligado. Vale a partir da primeira operação que você abrir.') : 'Ao bipar no Início, o app volta a perguntar o que fazer.');
};
