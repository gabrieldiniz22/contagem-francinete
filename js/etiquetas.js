/* Ethos Controle: impressão de etiquetas.
   Loja (Casa Francinete): 33 x 22 mm, 3 por linha, com nome, preço e código de barras.
   Cozinha (Micale): 80 x 50 mm, com código, nome, código de barras, fabricação, validade, unidade e rodapé.
   Nome, preço e validade são buscados na hora, a cada abertura da tela e antes de imprimir. */
let ETQ = null, ETQ_POR = {}, ETQ_BAR = {}, ETQ_RES = [], ETQ_SEL = new Set();
const ETQ_DIAS_AVISO = 7;
const etqChave = () => 'etqFila_' + UNI.id;
const etqFila = () => LS.get(etqChave(), []);
const etqSalvarFila = f => LS.set(etqChave(), f);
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
  $('et-sub').textContent = UNI.nome + ' · ' + (coz ? 'etiqueta 80 x 50 mm' : 'etiqueta 33 x 22 mm, 3 por linha');
  $('et-fab-bloco').hidden = !coz;
  if (!$('et-fab').value) $('et-fab').value = hojeLocal();
  $('et-aviso').innerHTML = '<span class="esq-l t"></span>';
  $('et-busca').value = ''; ETQ_RES = []; ETQ_SEL.clear(); desenharEtqRes();
  try { await carregarEtq(); } catch (e) { $('et-aviso').className = 'aviso-bloco erro'; $('et-aviso').textContent = e.message; return; }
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

// busca pelo nome ou pelo código do produto; código exato vem primeiro
function buscarEtq(t) {
  t = semAc(t.trim()); if (!t) return [];
  const pal = t.split(/\s+/);
  const r = ETQ.itens.filter(p => p.c === t || pal.every(w => semAc(p.n).includes(w) || p.c.startsWith(w)));
  r.sort((a, b) => (b.c === t) - (a.c === t) || a.n.localeCompare(b.n));
  return r.slice(0, 60);
}
// resultados com marcação: toque marca ou desmarca; Adicionar leva todos os marcados para a fila
function desenharEtqRes() {
  const f = Object.fromEntries(etqFila().map(x => [x.c, x.q]));
  $('et-res').innerHTML = ETQ_RES.map(p => { const semP = !cozinha() && p.p == null, on = ETQ_SEL.has(p.c);
    return `<li><label class="et-item${semP ? ' off' : ''}"><input type="checkbox" data-etq-sel="${esc(p.c)}"${on ? ' checked' : ''}${semP ? ' disabled' : ''}><span class="txt"><strong>${esc(p.n)}</strong><small>${esc(p.c)}${cozinha() ? (p.d ? ' · validade ' + p.d + ' dias' : '') : semP ? ' · sem preço' : ' · ' + moeda(p.p)}</small></span>${f[p.c] ? `<span class="etq">${f[p.c]} na fila</span>` : ''}</label></li>`; }).join('')
    || ($('et-busca').value.trim() ? '<li class="ajuda">Nenhum produto encontrado.</li>' : '');
  desenharEtqBarra();
}
function desenharEtqBarra() {
  const n = ETQ_SEL.size; $('et-sel-barra').hidden = !ETQ_RES.length && !n;
  $('et-add').disabled = !n; $('et-add').textContent = n ? 'Adicionar ' + plT(n, 'produto', 'produtos') : 'Adicionar';
  const marcaveis = ETQ_RES.filter(p => cozinha() || p.p != null);
  $('et-todos').textContent = marcaveis.length && marcaveis.every(p => ETQ_SEL.has(p.c)) ? 'Desmarcar todos' : 'Marcar todos';
}
function addSelecionados() {
  const cs = [...ETQ_SEL]; if (!cs.length) return;
  const f = etqFila();
  for (const c of cs) { const x = f.find(i => i.c === c); if (x) x.q = Math.min(999, x.q + 1); else f.push({ c, q: 1 }); }
  etqSalvarFila(f); ETQ_SEL.clear(); $('et-busca').value = ''; ETQ_RES = []; desenharEtqRes(); desenharEtqFila();
  toast(plT(cs.length, 'produto adicionado', 'produtos adicionados') + '. Ajuste a quantidade de etiquetas de cada um na lista.', { tipo: 'ok' });
}
function desenharEtqFila(destaque) {
  const f = etqFila().filter(x => ETQ_POR[x.c]); const total = f.reduce((a, x) => a + x.q, 0);
  $('et-fila').innerHTML = f.length ? f.map(x => { const p = ETQ_POR[x.c];
    const info = cozinha() ? (p.d ? 'validade ' + p.d + (p.d === 1 ? ' dia' : ' dias') : 'sem validade cadastrada') : p.p != null ? moeda(p.p) : 'sem preço';
    return `<li class="${x.c === destaque ? 'novo' : ''}"><div class="l-nome">${esc(p.n)}<small>${esc(p.c)} · ${esc(info)}</small></div><div class="l-qt">${x.q}</div><div class="l-aj"><button class="l-x" data-etq-x="${esc(x.c)}" aria-label="Tirar da fila"><svg><use href="#i-lixo"/></svg></button><button data-etq-c="${esc(x.c)}" data-q="-1" aria-label="Uma etiqueta a menos">−</button><button data-etq-c="${esc(x.c)}" data-q="1" aria-label="Uma etiqueta a mais">+</button></div></li>`; }).join('')
    : '<li class="vazio">Busque pelo nome ou código, marque os produtos e toque em Adicionar.</li>';
  $('et-resumo').innerHTML = f.length ? pl(f.length, 'produto', 'produtos') + ' · ' + pl(total, 'etiqueta', 'etiquetas') : '';
  $('et-imprimir').disabled = !total; $('et-imprimir').textContent = total ? 'Imprimir ' + plT(total, 'etiqueta', 'etiquetas') : 'Imprimir';
  $('et-limpar').hidden = !f.length;
  desenharEtqPrevia(f[0]);
}
function desenharEtqPrevia(x) {
  $('et-previa-bloco').hidden = !x; if (!x) return;
  $('et-previa').innerHTML = `<div class="etq-papel ${cozinha() ? 'etq-coz' : 'etq-loja'}">${htmlEtq(ETQ_POR[x.c])}</div>`;
}

// rodapé fixo da unidade (empresa e endereço, como na etiqueta do Cloudfy)
const RODAPES = { micale: 'MICALE RESTAURANTE LTDA - RUA DURVAL GUIMARAES, 1298 - CEP 57035060 - MACEIO' };
const rodapeEtq = () => (ETQ && ETQ.rodape) || (/micale/i.test(UNI.id + ' ' + UNI.nome) ? RODAPES.micale : '');
// uma etiqueta
function htmlEtq(p) {
  if (cozinha()) {
    const cod = Barras.escolher(p, true), mod = Barras.caber(cod, 46, 0.375), bc = Barras.svg(cod, mod, 13);
    const fab = $('et-fab').value || hojeLocal();
    return `<div class="ec-nome">${esc(p.c)} - ${esc(p.n)}</div>
      <div class="ec-meio"><div class="ec-bc">${bc.html}<div class="ec-dig">${esc(cod.valor)}</div></div>
      <div class="ec-datas"><div>Fab. <b>${dataCurta(fab)}</b></div>${p.d ? `<div>Val. <b>${dataCurta(somarDias(fab, p.d))}</b></div>` : ''}${p.u ? `<div class="ec-un">${esc(p.u)}</div>` : ''}</div></div>
      ${rodapeEtq() ? `<div class="ec-rod">${esc(rodapeEtq())}</div>` : ''}`;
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
  const coz = cozinha();
  let paginas;
  if (coz) paginas = lista.map(p => `<div class="etq-pag"><div class="etq-papel etq-coz">${htmlEtq(p)}</div></div>`);
  else { paginas = []; for (let i = 0; i < lista.length; i += 3) paginas.push(`<div class="etq-pag etq-linha">${lista.slice(i, i + 3).map(p => `<div class="etq-papel etq-loja">${htmlEtq(p)}</div>`).join('')}</div>`); }
  // loja: a impressora está configurada como o Cloudfy imprime, papel quadrado de 285 pt (100,5 mm, perto de 4 x 4 pol.)
  // com a linha de 3 etiquetas encostada embaixo; cozinha: uma etiqueta de 80 x 50 mm por página
  const larg = coz ? 80 : 100.54, alt = coz ? 50 : 100.54, topo = coz ? 0 : alt - 22;
  let st = $('etq-estilo'); if (!st) { st = document.createElement('style'); st.id = 'etq-estilo'; document.head.appendChild(st); }
  st.textContent = `@page{size:${larg}mm ${alt}mm;margin:0}#etq-print .etq-pag{width:${larg}mm;height:${alt}mm;padding-top:${topo}mm}#etq-print .etq-linha{gap:0.77mm}`;
  let el = $('etq-print'); if (!el) { el = document.createElement('div'); el.id = 'etq-print'; document.body.appendChild(el); }
  el.innerHTML = paginas.join('');
  document.body.classList.add('imprimindo-etq');
  const fim = () => { document.body.classList.remove('imprimindo-etq'); window.removeEventListener('afterprint', fim); };
  window.addEventListener('afterprint', fim);
  setTimeout(() => { window.print(); setTimeout(fim, 1000); }, 50);
}

$('et-busca').addEventListener('input', () => { if (!ETQ) return; ETQ_RES = buscarEtq($('et-busca').value); desenharEtqRes(); });
// Enter com um código exato: marca e adiciona na hora
$('et-busca').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !ETQ) return; e.preventDefault();
  const t = $('et-busca').value.trim(), p = ETQ_POR[t] || (ETQ_RES.length === 1 ? ETQ_RES[0] : null);
  if (p && (cozinha() || p.p != null)) { ETQ_SEL.add(p.c); addSelecionados(); }
  else if (ETQ_SEL.size) addSelecionados();
});
$('et-res').addEventListener('change', e => {
  const c = e.target.dataset && e.target.dataset.etqSel; if (!c) return;
  if (e.target.checked) ETQ_SEL.add(c); else ETQ_SEL.delete(c); desenharEtqBarra();
});
$('et-todos').onclick = () => {
  const m = ETQ_RES.filter(p => cozinha() || p.p != null), todos = m.length && m.every(p => ETQ_SEL.has(p.c));
  for (const p of m) todos ? ETQ_SEL.delete(p.c) : ETQ_SEL.add(p.c); desenharEtqRes();
};
$('et-add').onclick = addSelecionados;
document.addEventListener('click', e => {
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
