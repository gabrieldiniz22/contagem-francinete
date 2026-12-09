/* Ethos Controle · Códigos sem cadastro (gestão). Cada código lido que não existe no cadastro chega aqui, agrupado,
   com as operações em que apareceu. Ligar ao produto põe o código de barras no cadastro e soma as leituras. */
'use strict';
let NC_N = LS.get('ncN', 0), NC = [], NC_ALVO = null, NC_SEL = new Set();
const plT = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
function desenharNCBadge() {
  const t = NC_N ? NC_N + (NC_N === 1 ? ' código lido sem cadastro' : ' códigos lidos sem cadastro') : '';
  if ($('p-nc-li')) { $('p-nc-li').hidden = !NC_N; $('p-nc-t').textContent = t; }
  if ($('g-prod')) $('g-prod').textContent = NC_N ? t + ' para ligar' : 'Cadastro, códigos de barras, requisição e controle de estoque';
}
async function prepNC() {
  $('nc-lista').innerHTML = esqueleto(3); $('nc-sub').textContent = '';
  try { NC = (await api('ncListar')).itens || []; } catch (e) { $('nc-lista').innerHTML = '<li class="vazio">' + esc(e.message) + '</li>'; return; }
  NC_N = NC.length; LS.set('ncN', NC_N); desenharNC();
}
function desenharNC() {
  for (const c of [...NC_SEL]) if (!NC.some(x => x.codigo === c)) NC_SEL.delete(c);
  $('nc-sub').textContent = NC.length ? plT(NC.length, 'código', 'códigos') : '';
  $('nc-sel').hidden = NC.length < 2; selNC();
  const vinc = pode('produtos');
  $('nc-lista').innerHTML = NC.length ? NC.map(x => `<li class="nc-item${NC_SEL.has(x.codigo) ? ' sel' : ''}"><div class="linha-info"><label class="nc-chk" aria-label="Selecionar ${esc(x.codigo)}"><input type="checkbox" data-nc-s="${esc(x.codigo)}"${NC_SEL.has(x.codigo) ? ' checked' : ''}></label><span class="txt"><strong>${esc(x.codigo)}</strong><small>${plT(x.vezes, 'leitura', 'leituras')} · ${x.ops.map(o => esc(nomeTipo(o.tipo)) + ' ' + dataBR(o.data) + (o.status === 'cancelada' ? ' (cancelada)' : '')).join(', ')} · ${esc(x.pessoas.join(', '))}</small></span></div>
    <div class="nc-acoes">${vinc ? `<button class="btn pri" data-nc-v="${esc(x.codigo)}">Vincular</button>` : ''}<button class="btn neutro" data-nc-i="${esc(x.codigo)}">Ignorar</button></div></li>`).join('')
    : '<li class="vazio">Nenhum código sem cadastro. Tudo o que foi lido estava no cadastro.</li>';
}
// seleção em lote: marcar vários e ignorar de uma vez
function selNC() {
  const n = NC_SEL.size;
  $('nc-ign-sel').disabled = !n; $('nc-ign-sel').textContent = n ? 'Ignorar ' + plT(n, 'selecionado', 'selecionados') : 'Ignorar selecionados';
  $('nc-todos').checked = !!NC.length && n === NC.length;
}
$('nc-lista').onchange = e => {
  const c = e.target.dataset && e.target.dataset.ncS; if (!c) return;
  if (e.target.checked) NC_SEL.add(c); else NC_SEL.delete(c);
  e.target.closest('li').classList.toggle('sel', e.target.checked); selNC();
};
$('nc-todos').onchange = e => { NC_SEL = new Set(e.target.checked ? NC.map(x => x.codigo) : []); desenharNC(); };
$('nc-ign-sel').onclick = async () => {
  const cods = [...NC_SEL]; if (!cods.length) return;
  if (!(await dialogo({ titulo: 'Ignorar ' + plT(cods.length, 'código', 'códigos') + '?', texto: 'Saem da lista sem entrar no cadastro. As leituras deles continuam fora das contagens.', itens: cods.slice(0, 8).map(c => [c, plT((NC.find(x => x.codigo === c) || {}).vezes || 1, 'leitura', 'leituras')]).concat(cods.length > 8 ? [['e mais', String(cods.length - 8)]] : []), ok: 'Ignorar', perigo: true }))) return;
  const b = $('nc-ign-sel'); ocupado(b, true);
  try {
    await api('ncIgnorar', { codigos: cods });
    NC = NC.filter(x => !NC_SEL.has(x.codigo)); NC_SEL.clear(); NC_N = NC.length; LS.set('ncN', NC_N);
    desenharNC(); toast(plT(cods.length, 'código ignorado.', 'códigos ignorados.'), { tipo: 'ok' });
  } catch (err) { toast(err.message, { tipo: 'erro' }); }
  ocupado(b, false); selNC();
};
$('nc-lista').onclick = async e => {
  if (e.target.closest('.nc-chk')) return;
  const v = e.target.closest('[data-nc-v]'), ig = e.target.closest('[data-nc-i]');
  if (v) { NC_ALVO = NC.find(x => x.codigo === v.dataset.ncV); abrirVinculo(); return; }
  if (ig) {
    const c = ig.dataset.ncI;
    if (!(await dialogo({ titulo: 'Ignorar ' + c + '?', texto: 'Sai da lista sem entrar no cadastro. As leituras dele continuam fora das contagens.', ok: 'Ignorar', perigo: true }))) return;
    ocupado(ig, true);
    try { await api('ncIgnorar', { codigo: c }); NC = NC.filter(x => x.codigo !== c); NC_N = NC.length; LS.set('ncN', NC_N); desenharNC(); toast('Código ' + c + ' ignorado.'); }
    catch (err) { toast(err.message, { tipo: 'erro' }); ocupado(ig, false); }
  }
};
function abrirVinculo() {
  const x = NC_ALVO; if (!x) return;
  $('ncv-tit').textContent = 'Ligar ' + x.codigo;
  $('ncv-sub').textContent = 'Escolha o produto que tem este código de barras. ' + plT(x.vezes, 'leitura', 'leituras') + ' em ' + x.ops.length + (x.ops.length === 1 ? ' operação.' : ' operações.');
  $('ncv-busca').value = ''; $('ncv-res').innerHTML = ''; $('ncv-somar').checked = true; $('ncv-qtd').value = '1';
  abrirFolha('ncv'); setTimeout(() => $('ncv-busca').focus(), 80);
}
$('ncv-busca').oninput = () => {
  const raw = $('ncv-busca').value.trim(), t = semAc(raw).split(/\s+/).filter(Boolean);
  const r = t.length ? CAT.filter(p => { const n = semAc(p.n); return t.every(w => n.includes(w) || p.c === w); }).slice(0, 25) : [];
  $('ncv-res').innerHTML = r.map(p => `<li><button data-p="${esc(p.c)}"><span class="txt"><strong>${esc(p.n)}</strong><small>Cód. ${esc(p.c)} · ${esc(p.gr)}${p.b && p.b.length ? ' · já tem ' + plT(p.b.length, 'código de barras', 'códigos de barras') : ''}</small></span></button></li>`).join('')
    || (raw ? '<li class="vazio">Nenhum produto encontrado.</li>' : '');
};
$('ncv-res').onclick = async e => {
  const b = e.target.closest('button[data-p]'); if (!b || !NC_ALVO) return;
  const p = CAT.find(q => q.c === b.dataset.p), x = NC_ALVO, somar = $('ncv-somar').checked;
  const mult = Math.max(1, Math.min(9999, Math.round(Number($('ncv-qtd').value) || 1)));
  const txt = mult > 1
    ? 'Vira embalagem de ' + p.n + ' (' + p.c + '): cada leitura soma ' + mult + ' unidades.' + (somar ? ' ' + plT(x.vezes, 'leitura', 'leituras') + ' viram ' + (x.vezes * mult) + ' unidades nas operações em que apareceu.' : ' As leituras antigas não somam.')
    : 'O código de barras entra no cadastro de ' + p.n + ' (' + p.c + ').' + (somar ? ' ' + plT(x.vezes, 'leitura soma', 'leituras somam') + ' nas operações em que apareceu.' : ' As leituras antigas não somam.') + ' Lembre de cadastrar o mesmo código no Cloudfy.';
  const ok = await dialogo({ titulo: 'Ligar ' + x.codigo + ' a ' + p.n + '?', texto: txt, ok: 'Ligar' });
  if (!ok) return;
  ocupado(b, true);
  try {
    const j = await api('ncVincular', { codigo: x.codigo, produto: p.c, somar, quantidade: mult });
    if (mult > 1) { p.k = (p.k || []).concat([[x.codigo, mult]]); } else { if (!p.b) p.b = []; p.b.push(x.codigo); }
    indexar(CAT); LS.set('cat', CAT); LS.del('versaoCat');
    NC = NC.filter(y => y.codigo !== x.codigo); NC_N = NC.length; LS.set('ncN', NC_N);
    fecharFolha('ncv'); desenharNC();
    toast(x.codigo + ' ligado a ' + p.n + '.' + (j.somadas.length ? ' Somado em ' + plT(j.somadas.length, 'operação', 'operações') + '.' : ''), { tipo: 'ok' });
  } catch (err) { toast(err.message, { tipo: 'erro' }); ocupado(b, false); }
};
$('ncv-fechar').onclick = () => fecharFolha('ncv');
$('ncv').onclick = e => { if (e.target === $('ncv')) fecharFolha('ncv'); };
$('nc-copiar').onclick = async () => {
  if (!NC.length) { toast('A lista está vazia.'); return; }
  const t = 'Códigos sem cadastro (' + UNI.nome + ')\n' + NC.map(x => x.codigo + ' · ' + plT(x.vezes, 'leitura', 'leituras') + ' · ' + x.ops.map(o => nomeTipo(o.tipo) + ' ' + dataBR(o.data)).join(', ')).join('\n');
  try { await navigator.clipboard.writeText(t); toast('Lista copiada.', { tipo: 'ok' }); } catch (e) { dialogo({ titulo: 'Códigos sem cadastro', texto: t, ok: 'Fechar', copiar: t }); }
};
