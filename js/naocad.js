/* Ethos Controle · Códigos sem cadastro (gestão). Cada código lido que não existe no cadastro chega aqui, agrupado,
   com as operações em que apareceu. Ligar ao produto põe o código de barras no cadastro e soma as leituras. */
'use strict';
let NC_N = LS.get('ncN', 0), NC = [], NC_ALVO = null;
const plT = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
function desenharNCBadge() {
  const b = $('nc-badge'); if (!b) return;
  b.hidden = !NC_N; b.textContent = NC_N;
  $('g-nc').textContent = NC_N ? NC_N + (NC_N === 1 ? ' código esperando vínculo' : ' códigos esperando vínculo') : 'Nenhum código pendente';
}
async function prepNC() {
  $('nc-lista').innerHTML = esqueleto(3); $('nc-sub').textContent = '';
  try { NC = (await api('ncListar')).itens || []; } catch (e) { $('nc-lista').innerHTML = '<li class="vazio">' + esc(e.message) + '</li>'; return; }
  NC_N = NC.length; LS.set('ncN', NC_N); desenharNC();
}
function desenharNC() {
  $('nc-sub').textContent = NC.length ? plT(NC.length, 'código', 'códigos') : '';
  const vinc = pode('produtos');
  $('nc-lista').innerHTML = NC.length ? NC.map(x => `<li class="nc-item"><div class="linha-info"><svg class="ic"><use href="#i-alerta"/></svg><span class="txt"><strong>${esc(x.codigo)}</strong><small>${plT(x.vezes, 'leitura', 'leituras')} · ${x.ops.map(o => esc(nomeTipo(o.tipo)) + ' ' + dataBR(o.data) + (o.status === 'cancelada' ? ' (cancelada)' : '')).join(', ')} · ${esc(x.pessoas.join(', '))}</small></span></div>
    <div class="nc-acoes">${vinc ? `<button class="btn pri" data-nc-v="${esc(x.codigo)}">Vincular</button>` : ''}<button class="btn neutro" data-nc-i="${esc(x.codigo)}">Ignorar</button></div></li>`).join('')
    : '<li class="vazio">Nenhum código sem cadastro. Tudo o que foi lido estava no cadastro.</li>';
}
$('nc-lista').onclick = async e => {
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
  $('ncv-busca').value = ''; $('ncv-res').innerHTML = ''; $('ncv-somar').checked = true;
  abrirFolha('ncv'); setTimeout(() => $('ncv-busca').focus(), 80);
}
$('ncv-busca').oninput = () => {
  const raw = $('ncv-busca').value.trim(), t = raw.toUpperCase().split(/\s+/).filter(Boolean);
  const r = t.length ? CAT.filter(p => t.every(w => p.n.toUpperCase().includes(w) || p.c === w)).slice(0, 25) : [];
  $('ncv-res').innerHTML = r.map(p => `<li><button data-p="${esc(p.c)}"><span class="txt"><strong>${esc(p.n)}</strong><small>Cód. ${esc(p.c)} · ${esc(p.gr)}${p.b && p.b.length ? ' · já tem ' + plT(p.b.length, 'código de barras', 'códigos de barras') : ''}</small></span></button></li>`).join('')
    || (raw ? '<li class="vazio">Nenhum produto encontrado.</li>' : '');
};
$('ncv-res').onclick = async e => {
  const b = e.target.closest('button[data-p]'); if (!b || !NC_ALVO) return;
  const p = CAT.find(q => q.c === b.dataset.p), x = NC_ALVO, somar = $('ncv-somar').checked;
  const ok = await dialogo({ titulo: 'Ligar ' + x.codigo + ' a ' + p.n + '?', texto: 'O código de barras entra no cadastro de ' + p.n + ' (' + p.c + ').' + (somar ? ' ' + plT(x.vezes, 'leitura soma', 'leituras somam') + ' nas operações em que apareceu.' : ' As leituras antigas não somam.') + ' Lembre de cadastrar o mesmo código no Cloudfy.', ok: 'Ligar' });
  if (!ok) return;
  ocupado(b, true);
  try {
    const j = await api('ncVincular', { codigo: x.codigo, produto: p.c, somar });
    if (!p.b) p.b = []; p.b.push(x.codigo); indexar(CAT);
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
