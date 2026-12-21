/* Ethos Controle · Cadastro de produtos (gestão). Uma lista só: busca, filtros e a ficha de cada produto,
   com códigos de barras, embalagens e, na cozinha, se pode ser pedido na requisição (o antigo Insumos). */
'use strict';
let PROD_F = 'todos';
const ehIns = c => INS.find(i => i.c === c);
function filtrosProd() {
  const nov = LS.get('prodNovos', []).filter(c => porCod[c] && !ehIns(c)).length;
  const f = [['todos', 'Todos', CAT.length]];
  if (cozinha()) { const r = INS.filter(i => i.ativo).length; f.push(['req', 'Na requisição', r], ['fora', 'Fora da requisição', CAT.length - INS.filter(i => i.ativo && porCod[i.c]).length]); if (nov) f.push(['novos', 'Novos no último envio', nov]); }
  const sc = CAT.filter(p => p.x).length; if (sc) f.push(['semctl', 'Estoque não controlado', sc]);
  if (!f.some(x => x[0] === PROD_F)) PROD_F = 'todos';
  $('p-filtro').innerHTML = f.map(([k, t, n]) => `<button type="button" data-f="${k}" aria-pressed="${k === PROD_F}">${esc(t)} <b>${n}</b></button>`).join('');
}
function desenharProdLista() {
  if (!$('p-lista')) return;
  filtrosProd();
  const raw = $('p-busca').value.trim(), t = termosBusca(raw), exato = raw ? achar(raw) : null;
  const novos = new Set(LS.get('prodNovos', []));
  let l = CAT.filter(p => {
    const i = ehIns(p.c);
    if (PROD_F === 'req' && !(i && i.ativo)) return false;
    if (PROD_F === 'fora' && i && i.ativo) return false;
    if (PROD_F === 'novos' && !(novos.has(p.c) && !i)) return false;
    if (PROD_F === 'semctl' && !p.x) return false;
    if (!t.length) return true;
    return p === exato || (t.length === 1 && p.c === raw) || casaBusca(p.n + ' ' + (i ? i.n : '') + ' ' + p.c, t);
  });
  if (PROD_F === 'req') l.sort((a, b) => (ehIns(a.c).cat || '').localeCompare(ehIns(b.c).cat || '', 'pt') || a.n.localeCompare(b.n, 'pt'));
  const tot = l.length; l = l.slice(0, 60);
  $('p-lista').innerHTML = l.map(p => {
    const i = ehIns(p.c), req = i && i.ativo;
    return `<li><button data-prod="${esc(p.c)}">${cozinha() ? miniIns(p.c, p.n) : ''}<span class="txt"><strong>${esc(p.n)}</strong><small>Cód. ${esc(p.c)}${req && apelidoIns(p.c, i.n) ? ' · ' + esc(i.n) : ''} · ${esc(p.gr)}${p.b.length ? ' · ' + p.b.length + (p.b.length === 1 ? ' cód. de barras' : ' cód. de barras') : ''}${req ? ' · requisição: ' + esc(i.cat) : ''}${p.x ? ' · sem controle' : ''}${p.v ? ' · embalagem de ' + esc(porCod[p.v[0]] ? porCod[p.v[0]].n : p.v[0]) : ''}</small></span><svg class="seta"><use href="#i-seta"/></svg></button></li>`;
  }).join('') || '<li class="vazio">Nenhum produto encontrado.</li>';
  $('p-lista-nota').textContent = tot > 60 ? `Mostrando 60 de ${tot}. Busque para achar os outros.` : '';
}
function abrirProduto(c) {
  const p = porCod[c]; if (!p) return;
  const i = ehIns(c);
  const u = /\bKG\b/i.test(p.n) ? 'KG' : /\b(L|LT|LITRO)\b/i.test(p.n) ? 'L' : 'UN';
  INS_ALVO = i || { c, n: titulo(p.n.replace(/^[BPC]\.\s*/, '')), cat: '', u, f: 1, ativo: true, novo: true };
  abrirFichaIns(INS_ALVO);
}
aoDigitar($('p-busca'), desenharProdLista);
$('p-busca').onkeydown = e => { if (e.key === 'Enter') { const p = achar($('p-busca').value.trim()); if (p) { e.preventDefault(); abrirProduto(p.c); } } };
$('p-filtro').onclick = e => { const b = e.target.closest('button[data-f]'); if (!b) return; PROD_F = b.dataset.f; desenharProdLista(); };
$('p-lista').onclick = e => { const b = e.target.closest('button[data-prod]'); if (b) abrirProduto(b.dataset.prod); };
$('p-imp-req').onclick = () => { location.hash = '#insumos'; };
// o antigo atalho Insumos e a pergunta depois do envio de produtos abrem aqui, no filtro certo
function irProdutos(f) { PROD_F = f; if (location.hash === '#produtos') desenharProdLista(); else location.hash = '#produtos'; }
