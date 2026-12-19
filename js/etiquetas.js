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
  // PDF do Cloudfy só na loja; na cozinha a tela abre direto em Escolher produtos
  $('et-modo').hidden = coz;
  trocarModoEtq(coz ? 'produtos' : ETQ_MODO);
  if (!$('et-fab').value) $('et-fab').value = hojeLocal();
  $('et-aviso').innerHTML = '<span class="esq-l t"></span>'; $('et-aviso').hidden = coz;
  $('et-busca').value = ''; ETQ_RES = []; ETQ_SEL.clear(); desenharEtqRes();
  try { await carregarEtq(); } catch (e) { $('et-aviso').className = 'aviso-bloco erro'; $('et-aviso').textContent = e.message; return; }
  desenharEtqAviso(); desenharEtqDados(); desenharEtqFila();
  if (ETQ_MODO === 'produtos') setTimeout(() => $('et-busca').focus(), 50);
}
function desenharEtqAviso() {
  const a = $('et-aviso');
  a.hidden = cozinha(); if (cozinha()) return;
  if (!ETQ.precosEm) { a.className = 'aviso-bloco erro'; a.innerHTML = '<b>Nenhum preço enviado ainda.</b> ' + (pode('produtos') ? 'Em Preços, no fim da tela, baixe a planilha, preencha o preço de venda e envie.' : 'Peça ao administrador para enviar a planilha de preços.'); return; }
  const v = precoVelho(), quando = new Date(ETQ.precosEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  a.className = 'aviso-bloco' + (v ? ' alerta' : '');
  a.innerHTML = v ? `<b>Preços enviados há ${v} dias</b> (${quando}). Se algum preço mudou no Cloudfy, envie a planilha de preços de novo antes de imprimir.` : `Preços enviados em ${quando}.`;
}

// busca pelo nome ou pelo código do produto; código exato vem primeiro
function buscarEtq(t) {
  t = t.trim(); if (!t) return [];
  const pal = termosBusca(t), ins = typeof INS !== 'undefined' ? INS : [];
  const nomeIns = c => { const i = ins.find(x => x.c === c); return i ? ' ' + i.n : ''; };
  const r = ETQ.itens.filter(p => p.c === t || pal.every(w => p.c.startsWith(w)) || casaBusca(p.n + nomeIns(p.c), pal));
  // código exato primeiro; depois quem tem o termo escrito igual; depois os parecidos
  const igual = p => pal.every(w => normBusca(p.n).includes(w));
  r.sort((a, b) => (b.c === t) - (a.c === t) || igual(b) - igual(a) || a.n.localeCompare(b.n));
  return r.slice(0, 60);
}
// resultados com marcação: toque marca ou desmarca; Adicionar leva todos os marcados para a fila
function desenharEtqRes() {
  const f = Object.fromEntries(etqFila().map(x => [x.c, x.q]));
  $('et-res').innerHTML = ETQ_RES.map(p => { const semP = !cozinha() && p.p == null, on = ETQ_SEL.has(p.c);
    return `<li><label class="et-item${semP ? ' off' : ''}"><input type="checkbox" data-etq-sel="${esc(p.c)}"${on ? ' checked' : ''}${semP ? ' disabled' : ''}><span class="txt"><strong>${esc(p.n)}</strong><small>${esc(p.c)}${cozinha() ? (diasEtq(p) ? ' · validade ' + diasEtq(p) + ' dias' : '') : semP ? ' · sem preço' : ' · ' + moeda(p.p)}</small></span>${f[p.c] ? `<span class="etq">${f[p.c]} na fila</span>` : ''}</label></li>`; }).join('')
    || ($('et-busca').value.trim() ? '<li class="ajuda">Nenhum produto encontrado.</li>' : '');
  desenharEtqBarra();
}
function desenharEtqBarra() {
  const n = ETQ_SEL.size; $('et-sel-barra').hidden = !ETQ_RES.length && !n;
  $('et-add').disabled = !n; $('et-add').textContent = n ? 'Adicionar ' + plT(n, 'produto', 'produtos') : 'Adicionar';
  const marcaveis = ETQ_RES.filter(p => cozinha() || p.p != null);
  $('et-todos').textContent = marcaveis.length && marcaveis.every(p => ETQ_SEL.has(p.c)) ? 'Desmarcar todos' : 'Marcar todos';
}
// saco (produto embalagem, ex.: SACO COM 10 PORÇÕES): a etiqueta do saco usa a validade da porção de dentro
const sacoDe = c => { const p = porCod[c]; return p && p.v && ETQ_POR[p.v[0]] ? { dentro: p.v[0], q: p.v[1] } : null; };
const diasEtq = p => { const s = sacoDe(p.c), d = s && ETQ_POR[s.dentro].d; return d || p.d || 0; };
function mudarQtd(f, c, delta) {
  const x = f.find(i => i.c === c);
  if (x) x.q = Math.max(1, Math.min(999, x.q + delta)); else if (delta > 0) f.push({ c, q: Math.min(999, delta) });
}
function addSelecionados() {
  const cs = [...ETQ_SEL]; if (!cs.length) return;
  const f = etqFila();
  for (const c of cs) mudarQtd(f, c, 1);
  etqSalvarFila(f); ETQ_SEL.clear(); $('et-busca').value = ''; ETQ_RES = []; desenharEtqRes(); desenharEtqFila();
  toast(plT(cs.length, 'produto adicionado', 'produtos adicionados') + '.', { tipo: 'ok' });
}
function desenharEtqFila(destaque) {
  const f = etqFila().filter(x => ETQ_POR[x.c]); const total = f.reduce((a, x) => a + x.q, 0);
  $('et-fila').innerHTML = f.length ? f.map(x => { const p = ETQ_POR[x.c];
    const sc = sacoDe(x.c), dd = diasEtq(p), info = cozinha() ? (dd ? 'validade ' + dd + (dd === 1 ? ' dia' : ' dias') + (sc && ETQ_POR[sc.dentro].d ? ' (da porção ' + ETQ_POR[sc.dentro].n + ')' : '') : 'sem validade cadastrada') : p.p != null ? moeda(p.p) : 'sem preço';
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
      <div class="ec-datas"><div><b>Fab. ${dataCurta(fab)}</b></div>${diasEtq(p) ? `<div><b>Val. ${dataCurta(somarDias(fab, diasEtq(p)))}</b></div>` : ''}${p.u ? `<div class="ec-un">${esc(p.u)}</div>` : ''}</div></div>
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

aoDigitar($('et-busca'), () => { if (!ETQ) return; ETQ_RES = buscarEtq($('et-busca').value); desenharEtqRes(); });
// Enter com um código exato: marca e adiciona na hora
$('et-busca').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !ETQ) return; e.preventDefault();
  ETQ_RES = buscarEtq($('et-busca').value); // Enter logo depois de digitar (ou bipar): a lista pode não ter sido redesenhada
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
  if (c) { const f = etqFila(); if (f.some(i => i.c === c.dataset.etqC)) { mudarQtd(f, c.dataset.etqC, Number(c.dataset.q)); etqSalvarFila(f); desenharEtqFila(); } return; }
  const d = e.target.closest('[data-etq-x]'); if (d) { const f = etqFila(), x = f.find(i => i.c === d.dataset.etqX); if (x) f.splice(f.indexOf(x), 1); etqSalvarFila(f); desenharEtqFila(); desenharEtqRes(); }
});
// tocar no número: escrever quantas etiquetas
$('et-fila').addEventListener('click', e => {
  const q = e.target.closest('.l-qt'); if (!q) return;
  const c = q.closest('li').querySelector('[data-etq-x]').dataset.etqX, p = ETQ_POR[c];
  abrirTecladoPara(p.n, null, n => { const f = etqFila(), x = f.find(i => i.c === c); if (x && n >= 1) { mudarQtd(f, c, Math.min(999, Math.round(n)) - x.q); etqSalvarFila(f); desenharEtqFila(); } }, 'Quantas etiquetas?');
});
$('et-limpar').onclick = () => { const f = etqFila(); etqSalvarFila([]); desenharEtqFila(); desenharEtqRes(); toast('Fila limpa.', { acao: { texto: 'Desfazer', fn: () => { etqSalvarFila(f); desenharEtqFila(); } }, ms: 6000 }); };
$('et-imprimir').onclick = imprimirEtq;
$('et-fab').onchange = () => desenharEtqFila();

// preços (loja) e validades (cozinha) por planilha própria: código + valor. Não mexe no cadastro de produtos.
function desenharEtqDados() {
  const coz = cozinha();
  $('et-dados').hidden = !pode('produtos');
  $('et-dados-tit').textContent = coz ? 'Validades' : 'Preços';
  $('et-dados-txt').textContent = coz
    ? 'Envie a exportação Alteração de produtos em lote do Cloudfy, que já traz a coluna Validade em dias; os produtos inativos ficam de fora. Ou baixe a planilha daqui, preencha a validade e envie. Em branco ou zero, o produto fica sem validade.'
    : 'Baixe a planilha com todos os produtos e o preço atual, preencha a coluna Preço de venda e envie. Linha sem preço não muda nada. O cadastro de produtos e a leitura dos códigos não são afetados.';
}
$('et-modelo').onclick = () => {
  if (!ETQ) return; const coz = cozinha();
  const cel = v => /[;"\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
  const linhas = [['Código', 'Produto', coz ? 'Validade (dias)' : 'Preço de venda']].concat(ETQ.itens.slice().sort((a, b) => a.n.localeCompare(b.n))
    .map(p => [p.c, p.n, coz ? (p.d || '') : p.p != null ? String(p.p.toFixed(2)).replace('.', ',') : '']));
  baixarTxt((coz ? 'validades_' : 'precos_') + UNI.id + '_' + hojeLocal() + '.csv', '\ufeff' + linhas.map(l => l.map(cel).join(';')).join('\r\n'));
};
$('et-arq').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const coz = cozinha(), campo = coz ? 'validade' : 'preco';
  try {
    const linhas = await lerArquivo(f);
    const d = Planilha.detectar(linhas, ['codigo', 'nome', 'preco', 'validade', 'situacao']);
    if (!(d.mapa.codigo >= 0)) throw new Error('Não achei a coluna do código do produto.');
    if (!(d.mapa[campo] >= 0)) throw new Error(coz ? 'Não achei a coluna da validade. O título da coluna precisa ter a palavra Validade.' : 'Não achei a coluna do preço. O título da coluna precisa ter Preço, Venda ou Valor.');
    const itens = [], vistos = new Set(); let vazios = 0, invalidos = 0, inativos = 0;
    for (const l of d.dados) {
      const c = Planilha.limparCodigo(l[d.mapa.codigo]); if (!c || vistos.has(c)) continue; vistos.add(c);
      if (d.mapa.situacao >= 0 && Planilha.inativo(l[d.mapa.situacao])) { inativos++; continue; }
      const bruto = String(l[d.mapa[campo]] == null ? '' : l[d.mapa[campo]]).trim();
      if (!bruto) { if (coz && ETQ_POR[c] && ETQ_POR[c].d) itens.push({ c, d: 0 }); else vazios++; continue; }
      const n = Planilha.numero(bruto);
      if (n === null || n < 0 || (coz && (n > 3650 || Math.round(n) !== n))) { invalidos++; continue; }
      itens.push(coz ? { c, d: n } : { c, p: n });
    }
    const noCad = itens.filter(x => ETQ_POR[x.c]), fora = itens.length - noCad.length;
    const mudam = noCad.filter(x => coz ? (ETQ_POR[x.c].d || 0) !== x.d : ETQ_POR[x.c].p !== x.p).length;
    if (!noCad.length) throw new Error('Nenhuma linha com ' + (coz ? 'validade' : 'preço') + ' para produtos do cadastro.');
    const ok = await dialogo({ titulo: 'Enviar ' + (coz ? 'validades' : 'preços') + '?', texto: f.name,
      itens: [[coz ? 'Com validade na planilha' : 'Com preço na planilha', String(noCad.length)], ['Mudam agora', String(mudam)]]
        .concat(vazios ? [[coz ? 'Sem validade (ficam como estão)' : 'Sem preço (ficam como estão)', String(vazios)]] : [])
        .concat(inativos ? [['Produtos inativos no Cloudfy (ignorados)', String(inativos)]] : [])
        .concat(invalidos ? [['Valores que não entendi (ignorados)', String(invalidos)]] : [])
        .concat(fora ? [['Códigos fora do cadastro (ignorados)', String(fora)]] : []),
      ok: 'Enviar' });
    if (!ok) return;
    const j = await api('etiquetaDadosSalvar', { itens: noCad });
    toast(coz ? j.validades + ' validades gravadas.' : j.precos + ' preços gravados.', { tipo: 'ok' });
    LS.del('versaoCat');
    await carregarEtq(); desenharEtqAviso(); desenharEtqFila(); ETQ_RES = buscarEtq($('et-busca').value); desenharEtqRes();
  } catch (err) { toast(err.message, { tipo: 'erro' }); }
};

/* PDF do Cloudfy: enviar para a fila da unidade e abrir para imprimir em qualquer aparelho */
let ETQ_MODO = LS.get('etqModo', 'produtos'), PDFS = [];
function trocarModoEtq(m) {
  if (cozinha()) m = 'produtos'; else { ETQ_MODO = m; LS.set('etqModo', m); }
  for (const b of $('et-modo').querySelectorAll('button')) b.setAttribute('aria-selected', b.dataset.m === m ? 'true' : 'false');
  $('et-p-pdf').hidden = m !== 'pdf'; $('et-p-prod').hidden = m === 'pdf'; $('et-rodape-bar').hidden = m === 'pdf';
  if (m === 'pdf') carregarPdfs();
}
$('et-modo').onclick = e => { const b = e.target.closest('button[data-m]'); if (b) trocarModoEtq(b.dataset.m); };
const tamanho = n => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const quandoCurto = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); };
async function carregarPdfs() {
  if (!PDFS.length) $('et-pdfs').innerHTML = esqueleto(2);
  try { PDFS = (await api('pdfListar', {}, true)).pdfs; desenharPdfs(); }
  catch (e) { $('et-pdfs').innerHTML = `<li class="ajuda">${esc(e.message)}</li>`; }
}
function desenharPdfs() {
  $('et-pdfs').innerHTML = PDFS.length ? PDFS.map(p => `<li class="et-pdf ${p.status === 'impresso' ? 'feito' : ''}"><button data-pdf="${esc(p.id)}"><svg class="ic"><use href="#i-arquivo"/></svg><span class="txt"><strong>${esc(p.nome)}</strong><small>${esc(p.por)} · ${esc(quandoCurto(p.em))} · ${tamanho(p.bytes)}${p.status === 'impresso' ? ' · aberto para imprimir por ' + esc(p.impressoPor) + ' em ' + esc(quandoCurto(p.impressoEm)) : ''}</small></span><span class="etq">${p.status === 'impresso' ? 'Imprimir de novo' : 'Imprimir'}</span></button><button class="linha-mais" data-pdf-x="${esc(p.id)}" aria-label="Tirar da lista" data-dica="Tirar da lista"><svg><use href="#i-lixo"/></svg></button></li>`).join('')
    : '<li class="vazio">Nenhum PDF na fila. Gere as etiquetas no Cloudfy e envie o PDF aqui.</li>';
}
$('et-pdf-arq').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { toast('Escolha um arquivo PDF.', { tipo: 'erro' }); return; }
  if (f.size > 2 * 1024 * 1024) { toast('PDF grande demais (limite de 2 MB). Gere as etiquetas em partes no Cloudfy.', { tipo: 'erro' }); return; }
  const lb = $('et-pdf-env'); lb.classList.add('carregando');
  try {
    const dados = await new Promise((ok, err) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => err(new Error('Não foi possível ler o arquivo.')); r.readAsDataURL(f); });
    PDFS = (await api('pdfEnviar', { nome: f.name, dados })).pdfs; desenharPdfs();
    toast(f.name + ' enviado. Já pode ser impresso em qualquer aparelho.', { tipo: 'ok' });
  } catch (err) { toast(err.message, { tipo: 'erro' }); }
  lb.classList.remove('carregando');
};
document.addEventListener('click', async e => {
  const x = e.target.closest('[data-pdf-x]');
  if (x) { const p = PDFS.find(i => i.id === x.dataset.pdfX); try { PDFS = (await api('pdfTirar', { id: x.dataset.pdfX })).pdfs; desenharPdfs(); toast((p ? p.nome : 'PDF') + ' saiu da lista.'); } catch (err) { toast(err.message, { tipo: 'erro' }); } return; }
  const b = e.target.closest('[data-pdf]'); if (!b) return;
  // a aba é aberta já no toque, para o navegador não bloquear; o PDF entra nela quando chega
  const janela = window.open('', '_blank');
  try {
    const j = await api('pdfBaixar', { id: b.dataset.pdf });
    const bin = atob(j.dados), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([u8], { type: 'application/pdf' }));
    if (janela && !janela.closed) janela.location.href = url;
    else { const a = document.createElement('a'); a.href = url; a.download = j.nome; document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    toast('PDF aberto. Use Imprimir do navegador, com a impressora de etiquetas.', { tipo: 'ok' });
    // só agora, com o PDF aberto no aparelho, a fila registra quem abriu
    try { PDFS = (await api('pdfAberto', { id: b.dataset.pdf }, true)).pdfs; desenharPdfs(); } catch (e2) { carregarPdfs(); }
  } catch (err) { if (janela) janela.close(); toast(err.message, { tipo: 'erro' }); }
});
