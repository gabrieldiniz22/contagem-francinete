/* Ethos Controle: impressão de etiquetas.
   Loja (Casa Francinete): 33 x 22 mm, 3 por linha, com nome, preço e código de barras.
   Cozinha (Micale): 80 x 50 mm, com código, nome, código de barras, fabricação, validade, unidade e rodapé.
   Nome, preço e validade são buscados na hora, a cada abertura da tela e antes de imprimir. */
let ETQ = null, ETQ_POR = {}, ETQ_BAR = {}, ETQ_RES = [];
const ETQ_DIAS_AVISO = 7;
const etqChave = () => 'etqFila_' + UNI.id;
const etqFila = () => LS.get(etqChave(), []);
const etqSalvarFila = f => LS.set(etqChave(), f);
const etqAjuste = () => Object.assign({ x: 0, y: 0, gap: 0.77 }, LS.get('etqAjuste_' + UNI.id, {}));
const moeda = v => 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const hojeLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const dataCurta = iso => { const [a, m, d] = String(iso).split('-'); return d + '/' + m + '/' + a; };
const somarDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

async function carregarEtq() {
  const j = await api('etiquetas', {});
  ETQ = j; ETQ_POR = {}; ETQ_BAR = {};
  for (const p of j.itens) { ETQ_POR[p.c] = p; for (const b of p.b || []) ETQ_BAR[b] = p; }
  return j;
}
function precoVelho() { if (!ETQ || !ETQ.precosEm) return null; const dias = (Date.now() - new Date(ETQ.precosEm)) / 864e5; return dias > ETQ_DIAS_AVISO ? Math.floor(dias) : 0; }

async function prepEtiquetas() {
  const coz = cozinha();
  $('et-sub').textContent = coz ? 'Etiqueta 80 x 50 mm' : 'Etiqueta 33 x 22 mm, 3 por linha, papel 4 x 4';
  $('et-fab-bloco').hidden = !coz; $('et-rod-bloco').hidden = !coz;
  if (!$('et-fab').value) $('et-fab').value = hojeLocal();
  const aj = etqAjuste(); $('et-ax').value = aj.x; $('et-ay').value = aj.y; $('et-agap').value = aj.gap; $('et-gap-bloco').hidden = coz;
  $('et-aviso').innerHTML = '<span class="esq-l t"></span>';
  $('et-busca').value = ''; ETQ_RES = []; desenharEtqRes();
  try { await carregarEtq(); } catch (e) { $('et-aviso').className = 'aviso-bloco erro'; $('et-aviso').textContent = e.message; return; }
  $('et-rodape').value = ETQ.rodape || ''; $('et-rodape').disabled = !pode('produtos');
  desenharEtqAviso(); desenharEtqFila();
  setTimeout(() => $('et-busca').focus(), 50);
}
function desenharEtqAviso() {
  const a = $('et-aviso');
  if (cozinha()) { a.className = 'aviso-bloco'; a.textContent = 'Nome e validade lidos agora do cadastro. A validade de cada produto se ajusta na ficha do produto, em Produtos.'; return; }
  if (!ETQ.precosEm) { a.className = 'aviso-bloco erro'; a.innerHTML = '<b>Nenhum preço enviado ainda.</b> Em Gestão, Produtos, envie a exportação do Cloudfy com a coluna de preço de venda.'; return; }
  const v = precoVelho(), quando = new Date(ETQ.precosEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  a.className = 'aviso-bloco' + (v ? ' alerta' : '');
  a.innerHTML = v ? `<b>Preços enviados há ${v} dias</b> (${quando}). Se algum preço mudou no Cloudfy, envie a lista de produtos de novo antes de imprimir.` : `Preços do Cloudfy enviados em ${quando}.`;
}

// busca por nome, código ou código de barras (a pistola digita e dá Enter)
function buscarEtq(t) {
  t = semAc(t.trim()); if (!t) return [];
  const pal = t.split(/\s+/);
  return ETQ.itens.filter(p => p.c === t || pal.every(w => semAc(p.n).includes(w) || p.c.startsWith(w))).slice(0, 30);
}
function acharEtq(v) {
  v = String(v).replace(/\s+/g, '');
  if (ETQ_BAR[v]) return ETQ_BAR[v];
  const p = achar(v); return p ? ETQ_POR[p.c] || null : ETQ_POR[v] || null;
}
function desenharEtqRes() {
  const f = Object.fromEntries(etqFila().map(x => [x.c, x.q]));
  $('et-res').innerHTML = ETQ_RES.map(p => `<li><button data-etq-add="${esc(p.c)}"><span class="txt"><strong>${esc(p.n)}</strong><small>${esc(p.c)}${cozinha() ? (p.d ? ' · validade ' + p.d + ' dias' : '') : p.p != null ? ' · ' + moeda(p.p) : ' · sem preço'}</small></span>${f[p.c] ? `<span class="etq">${f[p.c]} na fila</span>` : ''}</button></li>`).join('')
    || ($('et-busca').value.trim() ? '<li class="ajuda">Nenhum produto encontrado.</li>' : '');
}
function addEtq(c, q) {
  const p = ETQ_POR[c]; if (!p) return;
  if (!cozinha() && p.p == null) { som(false); toast(p.n + ' está sem preço. Envie a exportação do Cloudfy com o preço antes de imprimir.', { tipo: 'erro' }); return; }
  const f = etqFila(), x = f.find(i => i.c === c);
  if (x) x.q = Math.min(999, x.q + (q || 1)); else f.unshift({ c, q: q || 1 });
  etqSalvarFila(f); som(true); desenharEtqFila(c); desenharEtqRes();
}
function desenharEtqFila(destaque) {
  const f = etqFila().filter(x => ETQ_POR[x.c]); const total = f.reduce((a, x) => a + x.q, 0);
  $('et-fila').innerHTML = f.length ? f.map(x => { const p = ETQ_POR[x.c];
    const info = cozinha() ? (p.d ? 'validade ' + p.d + (p.d === 1 ? ' dia' : ' dias') : 'sem validade cadastrada') : p.p != null ? moeda(p.p) : 'sem preço';
    return `<li class="${x.c === destaque ? 'novo' : ''}"><div class="l-nome">${esc(p.n)}<small>${esc(p.c)} · ${esc(info)}</small></div><div class="l-qt">${x.q}</div><div class="l-aj"><button class="l-x" data-etq-x="${esc(x.c)}" aria-label="Tirar da fila"><svg><use href="#i-lixo"/></svg></button><button data-etq-c="${esc(x.c)}" data-q="-1" aria-label="Uma etiqueta a menos">−</button><button data-etq-c="${esc(x.c)}" data-q="1" aria-label="Uma etiqueta a mais">+</button></div></li>`; }).join('')
    : '<li class="vazio">Bipe ou busque os produtos. Cada bipe soma uma etiqueta.</li>';
  $('et-resumo').innerHTML = f.length ? pl(f.length, 'produto', 'produtos') + ' · ' + pl(total, 'etiqueta', 'etiquetas') : '';
  $('et-imprimir').disabled = !total; $('et-imprimir').textContent = total ? 'Imprimir ' + plT(total, 'etiqueta', 'etiquetas') : 'Imprimir';
  $('et-limpar').hidden = !f.length;
  desenharEtqPrevia(f[0]);
}
function desenharEtqPrevia(x) {
  $('et-previa-bloco').hidden = !x; if (!x) return;
  $('et-previa').innerHTML = `<div class="etq-papel ${cozinha() ? 'etq-coz' : 'etq-loja'}">${htmlEtq(ETQ_POR[x.c])}</div>`;
}

// uma etiqueta
function htmlEtq(p) {
  if (cozinha()) {
    const cod = Barras.escolher(p, true), mod = Barras.caber(cod, 46, 0.375), bc = Barras.svg(cod, mod, 13);
    const fab = $('et-fab').value || hojeLocal();
    return `<div class="ec-nome">${esc(p.c)} - ${esc(p.n)}</div>
      <div class="ec-meio"><div class="ec-bc">${bc.html}<div class="ec-dig">${esc(cod.valor)}</div></div>
      <div class="ec-datas"><div>Fab. <b>${dataCurta(fab)}</b></div>${p.d ? `<div>Val. <b>${dataCurta(somarDias(fab, p.d))}</b></div>` : ''}${p.u ? `<div class="ec-un">${esc(p.u)}</div>` : ''}</div></div>
      ${ETQ.rodape ? `<div class="ec-rod">${esc(ETQ.rodape)}</div>` : ''}`;
  }
  // padrão da Casa Francinete (o mesmo do Cloudfy): nome, código e preço na mesma linha, código de barras do código do produto
  const cod = Barras.escolher(p, 'loja'), mod = Barras.caber(cod, 32, 0.375), bc = Barras.svg(cod, mod, 7.5);
  return `<div class="el-nome">${esc(p.n)}</div><div class="el-linha"><span>${esc(p.c)}</span><span>${moeda(p.p)}</span></div><div class="el-bc">${bc.html}</div>`;
}

async function imprimirEtq() {
  const b = $('et-imprimir'); ocupado(b, true);
  // nome, preço e validade lidos de novo na hora da impressão
  try { await carregarEtq(); } catch (e) { ocupado(b, false); toast('Sem conexão para conferir os preços. Nada foi impresso: ' + e.message, { tipo: 'erro' }); return; }
  ocupado(b, false); desenharEtqAviso();
  const f = etqFila().filter(x => ETQ_POR[x.c]);
  const sem = cozinha() ? [] : f.filter(x => ETQ_POR[x.c].p == null);
  if (sem.length) { toast(plT(sem.length, 'produto', 'produtos') + ' da fila ficou sem preço. Tire da fila ou envie os preços.', { tipo: 'erro' }); desenharEtqFila(); return; }
  const lista = []; for (const x of f) for (let i = 0; i < x.q; i++) lista.push(ETQ_POR[x.c]);
  if (!lista.length) return;
  const aj = etqAjuste(), coz = cozinha();
  let paginas;
  if (coz) paginas = lista.map(p => `<div class="etq-pag"><div class="etq-papel etq-coz">${htmlEtq(p)}</div></div>`);
  else { paginas = []; for (let i = 0; i < lista.length; i += 3) paginas.push(`<div class="etq-pag etq-linha">${lista.slice(i, i + 3).map(p => `<div class="etq-papel etq-loja">${htmlEtq(p)}</div>`).join('')}</div>`); }
  // loja: a impressora está configurada como o Cloudfy imprime, papel quadrado de 285 pt (100,5 mm, perto de 4 x 4 pol.)
  // com a linha de 3 etiquetas encostada embaixo; cozinha: uma etiqueta de 80 x 50 mm por página
  const larg = coz ? 80 : 100.54, alt = coz ? 50 : 100.54, topo = coz ? aj.y : alt - 22 + aj.y;
  let st = $('etq-estilo'); if (!st) { st = document.createElement('style'); st.id = 'etq-estilo'; document.head.appendChild(st); }
  st.textContent = `@page{size:${larg}mm ${alt}mm;margin:0}#etq-print .etq-pag{width:${larg}mm;height:${alt}mm;padding-left:${aj.x}mm;padding-top:${topo}mm}#etq-print .etq-linha{gap:${aj.gap}mm}`;
  let el = $('etq-print'); if (!el) { el = document.createElement('div'); el.id = 'etq-print'; document.body.appendChild(el); }
  el.innerHTML = paginas.join('');
  document.body.classList.add('imprimindo-etq');
  const fim = () => { document.body.classList.remove('imprimindo-etq'); window.removeEventListener('afterprint', fim); };
  window.addEventListener('afterprint', fim);
  setTimeout(() => { window.print(); setTimeout(fim, 1000); }, 50);
}

$('et-busca').addEventListener('input', () => { if (!ETQ) return; ETQ_RES = buscarEtq($('et-busca').value); desenharEtqRes(); });
$('et-busca').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !ETQ) return; e.preventDefault();
  const v = $('et-busca').value.trim(); if (!v) return;
  const p = acharEtq(v) || (ETQ_RES.length === 1 ? ETQ_RES[0] : null);
  if (p) { addEtq(p.c); $('et-busca').value = ''; ETQ_RES = []; desenharEtqRes(); }
  else { som(false); toast('Código ' + v + ' não encontrado no cadastro.', { tipo: 'erro' }); $('et-busca').select(); }
});
document.addEventListener('click', e => {
  const a = e.target.closest('[data-etq-add]'); if (a) { addEtq(a.dataset.etqAdd); $('et-busca').value = ''; ETQ_RES = []; desenharEtqRes(); $('et-busca').focus(); return; }
  const c = e.target.closest('[data-etq-c]');
  if (c) { const f = etqFila(), x = f.find(i => i.c === c.dataset.etqC); if (x) { x.q = Math.max(1, Math.min(999, x.q + Number(c.dataset.q))); etqSalvarFila(f); desenharEtqFila(); } return; }
  const d = e.target.closest('[data-etq-x]'); if (d) { etqSalvarFila(etqFila().filter(i => i.c !== d.dataset.etqX)); desenharEtqFila(); desenharEtqRes(); }
});
// tocar no número: escrever quantas etiquetas
$('et-fila').addEventListener('click', e => {
  const q = e.target.closest('.l-qt'); if (!q) return;
  const c = q.closest('li').querySelector('[data-etq-x]').dataset.etqX, p = ETQ_POR[c];
  abrirTecladoPara(p.n, null, n => { const f = etqFila(), x = f.find(i => i.c === c); if (x && n >= 1) { x.q = Math.min(999, Math.round(n)); etqSalvarFila(f); desenharEtqFila(); } }, 'Quantas etiquetas?');
});
$('et-limpar').onclick = () => { const f = etqFila(); etqSalvarFila([]); desenharEtqFila(); desenharEtqRes(); toast('Fila limpa.', { acao: { texto: 'Desfazer', fn: () => { etqSalvarFila(f); desenharEtqFila(); } }, ms: 6000 }); };
$('et-imprimir').onclick = imprimirEtq;
$('et-fab').onchange = () => desenharEtqFila();
$('et-rodape').onchange = async () => {
  try { const j = await api('rodapeSalvar', { texto: $('et-rodape').value }); ETQ.rodape = j.rodape; $('et-rodape').value = j.rodape; desenharEtqFila(); toast('Rodapé salvo.', { tipo: 'ok' }); }
  catch (e) { toast(e.message, { tipo: 'erro' }); }
};
for (const id of ['et-ax', 'et-ay', 'et-agap']) $(id).onchange = () => {
  const n = v => { const x = Number(String(v).replace(',', '.')); return isNaN(x) ? 0 : Math.max(-10, Math.min(10, x)); };
  LS.set('etqAjuste_' + UNI.id, { x: n($('et-ax').value), y: n($('et-ay').value), gap: Math.max(0, n($('et-agap').value)) });
};
// pistola com o foco fora da busca: o código lido entra mesmo assim
const ETQ_BIP = { buf: '', t0: 0, tu: 0 };
document.addEventListener('keydown', e => {
  if (TELA !== 'etiquetas' || !ETQ) return;
  const alvo = e.target; if (alvo && (alvo.matches('input, textarea, select') || alvo.isContentEditable)) return;
  if (['tf'].some(f => folhaAberta(f))) return;
  const agora = performance.now();
  if (e.key === 'Enter' || e.key === 'Tab') {
    const v = ETQ_BIP.buf, ms = ETQ_BIP.tu - ETQ_BIP.t0; ETQ_BIP.buf = '';
    if (v.length >= 4 && ms / (v.length - 1) < 45) { e.preventDefault(); const p = acharEtq(v); if (p) addEtq(p.c); else { som(false); toast('Código ' + v + ' não encontrado no cadastro.', { tipo: 'erro' }); } }
    return;
  }
  if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!ETQ_BIP.buf || agora - ETQ_BIP.tu > 80) { ETQ_BIP.buf = ''; ETQ_BIP.t0 = agora; }
  ETQ_BIP.buf += e.key; ETQ_BIP.tu = agora;
}, true);
