/* Ethos Controle · Sugestão de compra: estoque atual (posição do Cloudfy) contra mínimo e máximo de cada item controlado,
   quantidade ajustável por item e texto de pedido por fornecedor, pronto para o WhatsApp. */
'use strict';

let CP = null;                  // { itens, fornecedores, parametros, pedidos, posicoes }
let CP_POS = null;              // posição escolhida: { posicao, itens }
let CP_VER = 'todos';
let CP_QTD = {};                // quantidade do pedido por código, editada à mão (guardada por posição)
let CP_ITEM = null;             // item aberto na folha de edição
let CP_FORN = null;             // fornecedor aberto na folha de pedido
let CP_PARAM_T = null;

const cpChaveQtd = () => 'pedQtd_' + (CP_POS ? CP_POS.posicao.id : '');

/* ---------- cálculo ---------- */
// mesmo cálculo da planilha antiga: mínimo e máximo pelo consumo médio e desvio, arredondados para cima
function cpCalcular(x, estoque) {
  const { lead, cobertura, z } = CP.parametros;
  const calc = dias => Math.ceil(x.cd * dias + z * x.dp * Math.sqrt(dias) - 1e-9);
  const min = x.minF != null ? x.minF : x.cd > 0 ? calc(lead) : 0;
  const max = x.maxF != null ? x.maxF : x.cd > 0 ? calc(cobertura) : min;
  const semPosicao = estoque === null;
  const falta = Math.max(0, max - (semPosicao ? 0 : estoque));
  const lote = x.lote > 1 ? x.lote : 1;
  const sugestao = falta > 0 ? Math.ceil(falta / lote) * lote : 0;
  return { min, max, falta, sugestao, lote, abaixo: !semPosicao && estoque < min, semPosicao };
}
function cpEstoques() {
  const e = {}, custo = {}, nomes = {};
  if (CP_POS) for (const i of CP_POS.itens) { e[i.c] = (e[i.c] || 0) + i.s; if (i.v != null) custo[i.c] = i.v; if (i.n) nomes[i.c] = i.n; }
  return { e, custo, nomes };
}
const SEM_F = 'SEM FORNECEDOR';
const semForn = f => !f || /^(SEM FORNECEDOR|A CONFIRMAR|N[AÃ]O ENCONTRADO)$/i.test(String(f).trim());
const rotuloForn = f => semForn(f) ? 'Sem fornecedor vinculado' : f;
// "FRANCINETE LOJA - FRANCINETE BARRO", "FRANCINETE BARRO" e "Barro" viram "BARRO"
const grupoChave = g => String(g || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()
  .replace(/^FRANCINETE LOJA - /, '').replace(/^FRANCINETE /, '').replace(/ - CASA FRANCINETE$/, '').trim();
let CP_GPOS = { pos: null, m: new Map() };
function cpGrupo(x) {
  if (CP_GPOS.pos !== CP_POS) CP_GPOS = { pos: CP_POS, m: new Map(CP_POS ? CP_POS.itens.map(i => [i.c, i.g]) : []) };
  return grupoChave((porCod[x.c] && porCod[x.c].gr) || CP_GPOS.m.get(x.c) || x.g) || 'SEM GRUPO';
}
// todos os produtos entram (os do cadastro de compras e qualquer outro da posição de estoque), menos os grupos deixados de fora
function cpItensAnalise() {
  const fora = new Set((CP.parametros.fora || []).map(grupoChave));
  return cpTodosItens().filter(x => !fora.has(cpGrupo(x)));
}
function cpTodosItens() {
  const tem = new Set(CP.itens.map(x => x.c)), extra = [];
  if (CP_POS) for (const i of CP_POS.itens) if (!tem.has(i.c)) {
    tem.add(i.c);
    extra.push({ c: i.c, n: i.n, g: i.g || '', f: SEM_F, fa: [], cd: 0, dp: 0, lote: null, minF: null, maxF: null, obs: '', ativo: true, fora: true });
  }
  return CP.itens.filter(x => x.ativo).map(x => semForn(x.f) && x.f !== SEM_F ? Object.assign({}, x, { f: SEM_F }) : x).concat(extra);
}
function cpLinhas() {
  const { e, custo, nomes } = cpEstoques();
  return cpItensAnalise().map(x => {
    const est = e[x.c] === undefined ? null : e[x.c];
    const r = cpCalcular(x, est);
    // a quantidade aprovada começa sempre em zero: só entra no pedido o que alguém digitou
    const q = CP_QTD[x.c] != null ? CP_QTD[x.c] : 0;
    return Object.assign({ x, est, q, custo: custo[x.c] == null ? null : custo[x.c], nome: (porCod[x.c] && porCod[x.c].n) || x.n || nomes[x.c] || 'Código ' + x.c }, r);
  });
}

/* ---------- tela ---------- */
async function prepCompras() {
  $('cp-msg').className = 'aviso-txt'; $('cp-msg').textContent = '';
  if (!CP) { $('cp-corpo').hidden = false; $('cp-vazio').hidden = true; $('cp-lista').innerHTML = '<ul class="lista-linhas">' + esqueleto(5) + '</ul>'; }
  try { CP = await api('compras'); }
  catch (e) { $('cp-msg').className = 'aviso-txt erro'; $('cp-msg').textContent = e.message; return; }
  $('cp-vazio').hidden = !!CP.itens.length; $('cp-corpo').hidden = !CP.itens.length;
  if (!CP.itens.length) return;
  $('cp-cob').value = CP.parametros.cobertura; $('cp-lead').value = CP.parametros.lead;
  $('cp-pos').innerHTML = CP.posicoes.length ? CP.posicoes.map((p, i) => `<option value="${esc(p.id)}">${esc(quandoBR(p.quando))}${i ? '' : ' (mais recente)'}</option>`).join('') : '<option value="">Nenhuma posição enviada</option>';
  const fs = [...new Set(CP.itens.filter(x => x.ativo && !semForn(x.f)).map(x => x.f))].sort((a, b) => a.localeCompare(b, 'pt'));
  const atualF = $('cp-forn').value;
  $('cp-forn').innerHTML = '<option value="">Todos os fornecedores</option>' + fs.map(f => `<option>${esc(f)}</option>`).join('') + `<option value="${SEM_F}">Sem fornecedor vinculado</option>`;
  if (fs.includes(atualF) || atualF === SEM_F) $('cp-forn').value = atualF;
  $('cif-fl').innerHTML = [...new Set(fs.concat(CP.itens.flatMap(x => x.fa || [])))].map(f => `<option value="${esc(f)}">`).join('');
  cpDesenharGrupos();
  $('cp-vendas-info').textContent = CP.parametros.vendas ? 'Consumo atual: vendas de ' + CP.parametros.vendas : 'Envie o Relatório de vendas por data do Cloudfy';
  $('cp-peds-b').hidden = !CP.pedidos.length;
  $('cp-peds').innerHTML = CP.pedidos.slice(0, 8).map(p => `<li><div class="linha-info"><span class="txt"><strong>${esc(p.fornecedor)}</strong><small>${esc(quandoBR(p.quando))} · ${p.unidades} unidades · por ${esc(p.quem)}</small></span></div></li>`).join('');
  await cpAbrirPosicao(CP_POS && CP.posicoes.some(p => p.id === CP_POS.posicao.id) ? CP_POS.posicao.id : (CP.posicoes[0] || {}).id);
}
async function cpAbrirPosicao(id) {
  if (!id) { CP_POS = null; CP_QTD = {}; cpDesenharGrupos(); cpDesenhar(); return; }
  $('cp-pos').value = id;
  try { CP_POS = await api('posicao', { id }); CP_QTD = LS.get(cpChaveQtd(), {}); }
  catch (e) { $('cp-msg').className = 'aviso-txt erro'; $('cp-msg').textContent = e.message; }
  cpDesenharGrupos(); cpDesenhar();
}
function cpDesenhar() {
  const P = CP.parametros;
  $('cp-sub').textContent = CP_POS ? 'Estoque de ' + quandoBR(CP_POS.posicao.quando) : 'Sem posição de estoque';
  $('cp-formula').textContent = (P.vendas ? 'Consumo pelas vendas de ' + P.vendas + '. ' : '') + `Máximo = consumo × ${P.cobertura} dias + ${String(P.z).replace('.', ',')} × desvio × √${P.cobertura}. Mínimo pelo mesmo cálculo com ${P.lead} dias. Pedido = máximo menos estoque, arredondado ao lote.`;
  for (const b of $('cp-ver').children) b.setAttribute('aria-selected', b.dataset.v === CP_VER);
  if (!CP_POS) {
    $('cp-kpis').innerHTML = '';
    $('cp-lista').innerHTML = '<div class="vazio-aba"><strong>Envie a Posição Geral de Estoque</strong><span>Exporte do Cloudfy e toque em Enviar Posição Geral, no alto da tela. A sugestão sai na hora, por fornecedor.</span></div>';
    return;
  }
  const todas = cpLinhas();
  const f = $('cp-forn').value, termos = $('cp-busca').value.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const vis = todas.filter(l => (CP_VER === 'todos' || (CP_VER === 'comprar' ? l.q > 0 || l.sugestao > 0 : l.abaixo || l.semPosicao)) && (!f || l.x.f === f) && termos.every(t => l.nome.toUpperCase().includes(t) || l.x.c === t));
  cpTotais(todas);
  const porF = {}; for (const l of vis) (porF[l.x.f] = porF[l.x.f] || []).push(l);
  // fornecedores em ordem alfabética; produtos sem fornecedor por último
  const nomesF = Object.keys(porF).sort((a, b) => (a === SEM_F) - (b === SEM_F) || a.localeCompare(b, 'pt'));
  if (!nomesF.length) { $('cp-lista').innerHTML = `<div class="vazio-aba"><strong>${CP_VER === 'comprar' ? 'Nada a comprar' : 'Nada com esse filtro'}</strong><span>${CP_POS ? 'Todos os itens estão acima do ponto de pedido.' : 'Envie a Posição Geral de Estoque para calcular.'}</span></div>`; return; }
  $('cp-lista').innerHTML = nomesF.map(nf => {
    // primeiro o que precisa de pedido, depois o resto; dentro de cada parte, por nome
    const ls = porF[nf].sort((a, b) => (b.sugestao > 0) - (a.sugestao > 0) || a.nome.localeCompare(b.nome, 'pt'));
    const sem = nf === SEM_F;
    return `<section class="cp-forn${sem ? ' sem' : ''}" data-f="${esc(nf)}"><div class="cp-cab"><span class="txt"><strong>${esc(rotuloForn(nf))}</strong><small class="cp-resumo"></small></span>${sem ? '' : `<button class="btn pri" data-gerar="${esc(nf)}">Pedido</button>`}</div><ul class="lista-linhas">${ls.map(l => `<li class="cp-item${l.abaixo ? ' abaixo' : ''}"><div class="cp-info" data-item="${esc(l.x.c)}"><strong>${esc(l.nome)}</strong><small>Estoque <b>${l.semPosicao ? 'sem registro' : l.est}</b>${cpDura(l)} · mín ${l.min} · máx ${l.max}${l.lote > 1 ? ' · lote ' + l.lote : ''}</small>${l.x.fa && l.x.fa.length ? `<small class="cp-alt">Também: ${esc(l.x.fa.join(', '))}</small>` : ''}</div>${l.sugestao ? `<button class="cp-sug" data-usar="${esc(l.x.c)}" data-dica="Usar a sugestão como quantidade aprovada">sugestão<b>${l.sugestao}</b></button>` : '<span class="cp-sug zero">sugestão<b>0</b></span>'}<input class="cp-qt${l.q > 0 ? ' mexido' : ''}" data-c="${esc(l.x.c)}" inputmode="numeric" enterkeyhint="next" value="${l.q || ''}" placeholder="0" aria-label="Quantidade aprovada de ${esc(l.nome)}"></li>`).join('')}</ul></section>`;
  }).join('');
  cpTotais(todas);
}
// para quantos dias o estoque atual dá, pelo consumo médio
function cpDura(l) {
  if (l.semPosicao || l.est <= 0) return ' · <b>em falta</b>';
  if (!(l.x.cd > 0)) return '';
  const d = Math.floor(l.est / l.x.cd);
  return ' · dura ' + (d > 365 ? 'mais de 1 ano' : d + (d === 1 ? ' dia' : ' dias'));
}
// indicadores e resumo de cada fornecedor, sem mexer nos campos
function cpTotais(todas) {
  todas = todas || cpLinhas();
  const pedir = todas.filter(l => l.q > 0 && l.x.f !== SEM_F);
  const valor = pedir.reduce((a, l) => a + (l.custo != null ? l.custo * l.q : 0), 0);
  const soltos = todas.filter(l => l.q > 0 && l.x.f === SEM_F).length;
  $('cp-kpis').innerHTML = `<div><b>${pedir.length}</b><span>itens no pedido</span></div><div><b>${new Set(pedir.map(l => l.x.f)).size}</b><span>fornecedores</span></div><div><b class="${todas.filter(l => l.abaixo).length ? 'neg' : ''}">${todas.filter(l => l.abaixo).length}</b><span data-dica="Estoque menor que o mínimo: consumo no prazo de entrega mais a margem de segurança">abaixo do mínimo</span></div><div><b style="font-size:20px">${valor ? brl(valor) : '–'}</b><span data-dica="Quantidade aprovada vezes o custo unitário da Posição Geral">custo estimado</span></div>`;
  for (const sec of document.querySelectorAll('#cp-lista .cp-forn')) {
    if (sec.dataset.f === SEM_F) { sec.querySelector('.cp-resumo').textContent = soltos ? `${soltos} com quantidade: toque no item e escolha o fornecedor para entrar num pedido` : 'Toque no item para escolher o fornecedor'; continue; }
    const noPedido = pedir.filter(l => l.x.f === sec.dataset.f), un = noPedido.reduce((a, l) => a + l.q, 0);
    sec.querySelector('.cp-resumo').textContent = noPedido.length ? `${noPedido.length} ${noPedido.length === 1 ? 'item' : 'itens'} · ${un} unidades aprovadas` : 'Nada aprovado';
    sec.querySelector('[data-gerar]').hidden = !noPedido.length;
  }
}

/* ---------- interações ---------- */
$('cp-pos').onchange = () => cpAbrirPosicao($('cp-pos').value);
$('cp-ver').onclick = e => { const b = e.target.closest('button[data-v]'); if (!b) return; CP_VER = b.dataset.v; cpDesenhar(); };
$('cp-forn').onchange = cpDesenhar;
$('cp-busca').oninput = cpDesenhar;
// parâmetros: recalcula na hora e grava depois de uma pausa
for (const id of ['cp-cob', 'cp-lead']) $(id).oninput = () => {
  const cob = parseInt($('cp-cob').value, 10), lead = parseInt($('cp-lead').value, 10);
  if (!(cob >= 1 && cob <= 180) || !(lead >= 0 && lead <= 60)) return;
  CP.parametros.cobertura = cob; CP.parametros.lead = lead; cpDesenhar();
  clearTimeout(CP_PARAM_T);
  cpSalvarParametros();
};
function cpSalvarParametros() {
  clearTimeout(CP_PARAM_T);
  CP_PARAM_T = setTimeout(() => api('comprasParametros', { cobertura: CP.parametros.cobertura, lead: CP.parametros.lead, z: CP.parametros.z, fora: CP.parametros.fora || [] }, true).catch(e => toast(e.message, { tipo: 'erro' })), 800);
}
// grupos: tocar tira ou devolve o grupo inteiro da análise
function cpDesenharGrupos() {
  const todos = cpTodosItens(), cont = {};
  for (const x of todos) { const g = cpGrupo(x); cont[g] = (cont[g] || 0) + 1; }
  const fora = new Set((CP.parametros.fora || []).map(grupoChave));
  $('cp-grupos').innerHTML = Object.keys(cont).sort((a, b) => a.localeCompare(b, 'pt')).map(g => `<button type="button" data-g="${esc(g)}" aria-pressed="${!fora.has(g)}">${esc(g.charAt(0) + g.slice(1).toLowerCase())}<small>${cont[g]}</small></button>`).join('');
  const an = cpItensAnalise();
  $('cp-total-itens').textContent = an.length + ' produtos na análise · ' + an.filter(x => semForn(x.f)).length + ' sem fornecedor';
}
$('cp-grupos').onclick = e => {
  const b = e.target.closest('button[data-g]'); if (!b) return;
  const g = b.dataset.g, fora = new Set((CP.parametros.fora || []).map(grupoChave));
  fora.has(g) ? fora.delete(g) : fora.add(g);
  const tirou = fora.has(g), antes = (CP.parametros.fora || []).slice();
  CP.parametros.fora = [...fora]; cpDesenharGrupos(); cpDesenhar(); cpSalvarParametros();
  const rot = g.charAt(0) + g.slice(1).toLowerCase();
  toast(tirou ? rot + ' saiu da análise.' : rot + ' voltou para a análise.', { acao: { texto: 'Desfazer', fn: () => { CP.parametros.fora = antes; cpDesenharGrupos(); cpDesenhar(); cpSalvarParametros(); } } });
};
// quantidade do pedido: Enter vai para o próximo item
$('cp-lista').addEventListener('input', e => {
  const i = e.target.closest('.cp-qt'); if (!i) return;
  i.value = i.value.replace(/\D/g, '').slice(0, 5);
  CP_QTD[i.dataset.c] = i.value === '' ? 0 : parseInt(i.value, 10); LS.set(cpChaveQtd(), CP_QTD);
  i.classList.toggle('mexido', CP_QTD[i.dataset.c] > 0); cpTotais();
});
$('cp-lista').addEventListener('keydown', e => {
  const i = e.target.closest('.cp-qt'); if (!i || e.key !== 'Enter') return; e.preventDefault();
  const todos = [...document.querySelectorAll('#cp-lista .cp-qt')], k = todos.indexOf(i);
  if (todos[k + 1]) { todos[k + 1].focus(); todos[k + 1].select(); } else i.blur();
});
// ao tocar no campo, o valor inteiro fica selecionado: digitar substitui a sugestão em vez de somar dígitos
$('cp-lista').addEventListener('focusin', e => { const i = e.target.closest('.cp-qt'); if (i) setTimeout(() => i.select(), 0); });
$('cp-lista').addEventListener('mouseup', e => { if (e.target.closest('.cp-qt')) e.preventDefault(); });
$('cp-lista').addEventListener('pointerup', e => { const i = e.target.closest('.cp-qt'); if (i) i.select(); });
$('cp-lista').addEventListener('click', e => {
  const g = e.target.closest('[data-gerar]'); if (g) { cpAbrirPedido(g.dataset.gerar); return; }
  // tocar na sugestão copia o número para a quantidade aprovada (só por escolha de quem aprova)
  const u = e.target.closest('[data-usar]');
  if (u) { const i = u.parentNode.querySelector('.cp-qt'); i.value = u.querySelector('b').textContent; CP_QTD[i.dataset.c] = parseInt(i.value, 10); LS.set(cpChaveQtd(), CP_QTD); i.classList.add('mexido'); cpTotais(); return; }
  const it = e.target.closest('[data-item]'); if (it) cpAbrirItem(cpItensAnalise().find(x => x.c === it.dataset.item));
});

/* ---------- envio da Posição Geral direto daqui ---------- */
$('cp-arq').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  $('cp-msg').className = 'aviso-txt'; $('cp-msg').innerHTML = '<span class="giro"></span> Lendo ' + esc(f.name) + '…';
  try {
    const d = Planilha.detectar(await lerArquivo(f), Planilha.CAMPOS_POSICAO);
    const m = Planilha.montarPosicao(d.dados, Object.assign({}, d.mapa, { local: -1 }));
    if (!m.itens.length) throw new Error('Não encontrei produtos com código e saldo no arquivo.');
    const j = await api('posicaoSalvar', { arquivo: f.name + ' · Posição geral', itens: m.itens.map(x => Object.assign({}, x, { l: 'Geral' })) });
    $('cp-msg').textContent = `Posição gravada: ${j.posicao.produtos} produtos${m.recusadas.length ? ', ' + m.recusadas.length + ' linhas ignoradas' : ''}.`;
    CP_POS = null; await prepCompras();
  } catch (err) { $('cp-msg').className = 'aviso-txt erro'; $('cp-msg').textContent = err.message; }
};

/* ---------- texto do pedido ---------- */
const PALAVRAS_MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'em', 'c/', 's/', 'p/']);
// "BOLO DE ROLO   FRANCINETE" vira "Bolo de Rolo"; medidas ficam em minúsculas (300ml)
function nomeParaPedido(n) {
  const limpo = String(n || '').replace(/\s+/g, ' ').trim().replace(/\s*-?\s*(FRANCINETE|FRAN)$/i, '').trim();
  return limpo.toLowerCase().split(' ').map((w, i) => /\d/.test(w) ? w : PALAVRAS_MINUSCULAS.has(w) && i ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}
// nome de pessoa vira "Marcilio"; razão social não vira saudação
function contatoPadrao(forn) {
  if (/\b(LTDA|ME|EIRELI|S\/?A|CIA|IND|INDUSTRIA|COMERCIO|DISTRIBUIDORA|FAZENDA|ENGENHO|DESTILARIA|CACHACA|BEBIDAS)\b/i.test(forn)) return '';
  const p = String(forn).trim().split(/\s+/)[0] || '';
  return /^[A-Za-zÀ-ÿ]{3,}$/.test(p) ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : '';
}
function cpTextoPedido(forn, linhas, contato) {
  const un = linhas.reduce((a, l) => a + l.q, 0);
  const itens = linhas.map(l => `${l.q} un · ${nomeParaPedido(l.nome)}${l.lote > 1 && l.q % l.lote === 0 ? ` (${l.q / l.lote} ${l.q / l.lote === 1 ? 'caixa' : 'caixas'} de ${l.lote})` : ''}`);
  return [
    `Olá${contato ? ', ' + contato : ''}, tudo bem?`, '',
    'Segue o pedido da *Casa Francinete Diniz*:', '',
    ...itens, '',
    `*Total:* ${linhas.length} ${linhas.length === 1 ? 'item' : 'itens'}, ${un} unidades.`, '',
    'Pode confirmar o recebimento do pedido e a previsão de entrega, por favor?', '',
    'Obrigado,', AUTH.nome
  ].join('\n');
}
function cpAbrirPedido(forn) {
  CP_FORN = forn;
  const linhas = cpLinhas().filter(l => l.x.f === forn && l.q > 0).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
  const cad = (CP.fornecedores.find(x => x.nome === forn) || {});
  $('pdf-tit').textContent = forn; $('pdf-sub').textContent = linhas.length + (linhas.length === 1 ? ' item' : ' itens') + ' · ' + linhas.reduce((a, l) => a + l.q, 0) + ' unidades';
  $('pdf-contato').value = cad.contato || contatoPadrao(forn); $('pdf-tel').value = cad.telefone || '';
  $('pdf-txt').value = cpTextoPedido(forn, linhas, $('pdf-contato').value.trim());
  $('pdf-msg').textContent = ''; CP_FORN_REG = false; CP_FORN_LINHAS = linhas;
  abrirFolha('pdf');
}
let CP_FORN_REG = false, CP_FORN_LINHAS = [];
$('pdf-contato').oninput = () => { $('pdf-txt').value = cpTextoPedido(CP_FORN, CP_FORN_LINHAS, $('pdf-contato').value.trim()); };
async function cpSalvarContatoERegistrar() {
  const contato = $('pdf-contato').value.trim(), tel = $('pdf-tel').value.replace(/\D/g, '');
  const cad = CP.fornecedores.find(x => x.nome === CP_FORN) || {};
  if (contato !== (cad.contato || '') || tel !== (cad.telefone || '')) {
    await api('fornecedorSalvar', { nome: CP_FORN, contato, telefone: tel }, true);
    CP.fornecedores = CP.fornecedores.filter(x => x.nome !== CP_FORN).concat([{ nome: CP_FORN, contato, telefone: tel }]);
  }
  if (!CP_FORN_REG) {
    const j = await api('pedidoRegistrar', { fornecedor: CP_FORN, itens: CP_FORN_LINHAS.map(l => ({ c: l.x.c, q: l.q })), texto: $('pdf-txt').value, posicao: CP_POS ? CP_POS.posicao.id : '' }, true);
    CP_FORN_REG = true;
    CP.pedidos.unshift({ id: j.pedido.id, quando: new Date().toISOString(), quem: AUTH.nome, fornecedor: CP_FORN, unidades: j.pedido.unidades });
    $('cp-peds-b').hidden = false;
    $('cp-peds').innerHTML = CP.pedidos.slice(0, 8).map(p => `<li><div class="linha-info"><span class="txt"><strong>${esc(p.fornecedor)}</strong><small>${esc(quandoBR(p.quando))} · ${p.unidades} unidades · por ${esc(p.quem)}</small></span></div></li>`).join('');
  }
}
$('pdf-copiar').onclick = async () => {
  const t = $('pdf-txt').value;
  try { await navigator.clipboard.writeText(t); } catch (e) { $('pdf-txt').select(); document.execCommand && document.execCommand('copy'); }
  $('pdf-msg').textContent = 'Texto copiado. Cole na conversa do fornecedor.';
  try { await cpSalvarContatoERegistrar(); $('pdf-msg').textContent += ' Pedido registrado.'; } catch (e) { $('pdf-msg').textContent += ' ' + e.message; }
};
$('pdf-wa').onclick = async () => {
  let tel = $('pdf-tel').value.replace(/\D/g, '');
  if (tel && tel.length <= 11) tel = '55' + tel;
  const url = 'https://wa.me/' + (tel || '') + '?text=' + encodeURIComponent($('pdf-txt').value);
  window.open(url, '_blank', 'noopener');
  try { await cpSalvarContatoERegistrar(); $('pdf-msg').textContent = 'Pedido registrado.'; } catch (e) { $('pdf-msg').textContent = e.message; }
};
$('pdf-fechar').onclick = () => fecharFolha('pdf');
$('pdf').onclick = e => { if (e.target === $('pdf')) fecharFolha('pdf'); };

/* ---------- cadastro: editar, adicionar, tirar, importar ---------- */
const numOuVazio = v => { const t = String(v == null ? '' : v).trim().replace(',', '.'); return t === '' ? '' : Number(t); };
function cpAbrirItem(x) {
  if (!x) return; CP_ITEM = x;
  $('cif-tit').textContent = (porCod[x.c] && porCod[x.c].n) || x.n || 'Código ' + x.c; $('cif-sub').textContent = 'Código ' + x.c + (x.obs ? ' · ' + x.obs : '');
  $('cif-f').value = semForn(x.f) ? '' : x.f;
  const opcoes = [...new Set([x.f].concat(x.fa || []).filter(f => !semForn(f)))];
  $('cif-fs').innerHTML = opcoes.length > 1 ? opcoes.map(f => `<button type="button" data-f="${esc(f)}" aria-pressed="${f === x.f}">${esc(f)}</button>`).join('') : '';
  $('cif-cd').value = x.cd ? String(+x.cd.toFixed(3)).replace('.', ',') : '0'; $('cif-dp').value = x.dp ? String(+x.dp.toFixed(3)).replace('.', ',') : '0';
  $('cif-lote').value = x.lote || ''; $('cif-min').value = x.minF != null ? x.minF : ''; $('cif-max').value = x.maxF != null ? x.maxF : '';
  $('cif-rem').hidden = !CP.itens.some(i => i.c === x.c && i.ativo); $('cif-msg').textContent = '';
  abrirFolha('cif');
}
$('cif-fs').onclick = e => { const b = e.target.closest('button[data-f]'); if (!b) return; $('cif-f').value = b.dataset.f; for (const o of $('cif-fs').children) o.setAttribute('aria-pressed', o === b); };
$('cif-f').oninput = () => { for (const o of $('cif-fs').children) o.setAttribute('aria-pressed', o.dataset.f === $('cif-f').value.trim()); };
$('cif-ok').onclick = async () => {
  const novoF = $('cif-f').value.trim() || SEM_F;
  // trocar o principal não apaga o anterior: ele fica entre os outros fornecedores do produto
  const fa = [CP_ITEM.f].concat(CP_ITEM.fa || []).filter(f => f !== novoF && !semForn(f));
  const item = Object.assign({}, CP_ITEM, { n: CP_ITEM.n || (porCod[CP_ITEM.c] || {}).n || '', ativo: true, fa, f: novoF, cd: numOuVazio($('cif-cd').value), dp: numOuVazio($('cif-dp').value), lote: numOuVazio($('cif-lote').value), minF: numOuVazio($('cif-min').value), maxF: numOuVazio($('cif-max').value) });
  if ([item.cd, item.dp, item.lote, item.minF, item.maxF].some(v => v !== '' && !(v >= 0))) { $('cif-msg').textContent = 'Use só números (vírgula para decimais).'; return; }
  ocupado($('cif-ok'), true);
  try { CP.itens = (await api('comprasItem', { item })).itens; fecharFolha('cif'); toast('Item salvo.'); await prepCompras(); }
  catch (e) { $('cif-msg').textContent = e.message; }
  ocupado($('cif-ok'), false);
};
$('cif-rem').onclick = async () => {
  if (!confirmarDuplo($('cif-rem'), 'Toque de novo para tirar')) return;
  try { CP.itens = (await api('comprasRemover', { c: CP_ITEM.c })).itens; fecharFolha('cif'); toast('Item tirado do controle de compras.'); cpDesenhar(); }
  catch (e) { $('cif-msg').textContent = e.message; }
};
$('cif-fechar').onclick = () => fecharFolha('cif');
$('cif').onclick = e => { if (e.target === $('cif')) fecharFolha('cif'); };
$('cp-add').onclick = () => { $('cp-busca-add').hidden = false; $('cp-add-q').focus(); };
$('cp-add-q').oninput = () => {
  const t = $('cp-add-q').value.trim().toUpperCase().split(/\s+/).filter(Boolean); if (!t.length) { $('cp-add-res').innerHTML = ''; return; }
  $('cp-add-res').innerHTML = CAT.filter(p => t.every(w => p.n.toUpperCase().includes(w) || p.c === w)).slice(0, 15).map(p => { const i = CP.itens.find(x => x.c === p.c); return `<li><button data-c="${esc(p.c)}">${esc(p.n)} <small>· ${esc(p.c)}${i ? (i.ativo ? ' · já na análise' : ' · fora da análise, toque para voltar') : ''}</small></button></li>`; }).join('');
};
$('cp-add-res').onclick = e => {
  const b = e.target.closest('button[data-c]'); if (!b) return; const p = porCod[b.dataset.c];
  $('cp-add-q').value = ''; $('cp-add-res').innerHTML = ''; $('cp-busca-add').hidden = true;
  cpAbrirItem(CP.itens.find(i => i.c === p.c) || { c: p.c, n: p.n, g: p.gr, f: SEM_F, fa: [], cd: 0, dp: 0, lote: null, minF: null, maxF: null, obs: '', ativo: true });
};
// Cadastro de compras: aceita o CSV do modelo (codigo; produto; grupo; fornecedor; consumo_dia; desvio_dia; lote; minimo_fixo; maximo_fixo; obs)
// ou a planilha antiga Estoque_Min_Max (aba Cálculos). Procura, em todas as abas, a linha de títulos com código e fornecedor.
async function cpLerCadastro(f) {
  let tabelas;
  if (/\.xlsx?$/i.test(f.name)) {
    await carregarXls();
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
    // raw: números com todas as casas decimais (o texto formatado arredonda o consumo)
    tabelas = wb.SheetNames.map(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }).map(r => r.map(c => typeof c === 'string' ? c.trim() : c)));
  } else tabelas = [await lerArquivo(f)];
  const norm = t => semAcentoTxt(String(t)).replace(/\s+/g, ' ').trim();
  for (const linhas of tabelas) {
    const iCab = linhas.slice(0, 30).findIndex(l => l.some(c => /^cod/.test(norm(c))) && l.some(c => /fornecedor/.test(norm(c))));
    if (iCab < 0) continue;
    const cab = linhas[iCab].map(norm);
    const col = re => cab.findIndex(t => re.test(t));
    const k = { c: col(/^cod/), n: col(/^(produto|nome|descricao)/), g: col(/^grupo/), f: col(/fornecedor/), cd: col(/consumo/), dp: col(/desvio/), lote: col(/^lote|pedido minimo/), minF: col(/minimo_fixo|minimo fixo/), maxF: col(/maximo_fixo|maximo fixo/), min: col(/estoque minimo|^minimo$/), max: col(/estoque maximo|^maximo$/), obs: col(/^obs/) };
    const itens = [];
    for (const l of linhas.slice(iCab + 1)) {
      const c = Planilha.limparCodigo(l[k.c]);
      if (!/^[A-Za-z0-9._-]{1,30}$/.test(c) || !String(l[k.f] || '').trim()) continue; // pula notas e linhas de rodapé
      const cd = k.cd >= 0 ? numOuVazio(l[k.cd]) : '';
      // planilha antiga: mínimo e máximo só viram fixos para itens sem venda (com venda, o app calcula)
      const semVenda = !(cd > 0);
      itens.push({ c, n: k.n >= 0 ? l[k.n] : '', g: k.g >= 0 ? l[k.g] : '', f: String(l[k.f]).trim(), cd: cd === '' ? 0 : cd, dp: k.dp >= 0 ? (numOuVazio(l[k.dp]) || 0) : 0, lote: k.lote >= 0 ? numOuVazio(l[k.lote]) : '',
        minF: k.minF >= 0 ? numOuVazio(l[k.minF]) : (semVenda && k.min >= 0 ? numOuVazio(l[k.min]) : ''), maxF: k.maxF >= 0 ? numOuVazio(l[k.maxF]) : (semVenda && k.max >= 0 ? numOuVazio(l[k.max]) : ''), obs: k.obs >= 0 ? String(l[k.obs] || '') : '' });
    }
    if (itens.length) return itens;
  }
  throw new Error('Não encontrei a tabela do cadastro no arquivo. Use o cadastro-compras-inicial.csv ou a planilha Estoque_Min_Max com a aba Cálculos (colunas Código e Fornecedor).');
}
async function cpImportar(e) {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  $('cp-msg').className = 'aviso-txt'; $('cp-msg').innerHTML = '<span class="giro"></span> Lendo ' + esc(f.name) + '…';
  try {
    const itens = await cpLerCadastro(f);
    const jaTem = CP && CP.itens.length;
    if (jaTem && !(await dialogo({ titulo: 'Substituir o cadastro de compras?', texto: 'O cadastro atual fica guardado na aba Compras_anterior.', itens: [['Cadastro atual', CP.itens.length + ' itens'], ['Arquivo ' + f.name, itens.length + ' itens']], ok: 'Substituir', perigo: true }))) { $('cp-msg').textContent = ''; return; }
    $('cp-msg').innerHTML = '<span class="giro"></span> Gravando ' + itens.length + ' itens…';
    const j = await api('comprasImportar', { itens });
    $('cp-msg').textContent = j.itens.length + ' itens no cadastro de compras.'; toast(j.itens.length + ' itens no cadastro de compras.');
    CP = null; await prepCompras();
  } catch (err) { $('cp-msg').className = 'aviso-txt erro'; $('cp-msg').textContent = err.message; }
}
$('cp-imp').onchange = cpImportar;
$('cp-imp-1').onchange = cpImportar;

/* ---------- opção B: consumo e desvio recalculados pelo Relatório de vendas por data ---------- */
let VD = null;
$('cp-vendas').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  $('cp-msg').className = 'aviso-txt'; $('cp-msg').innerHTML = '<span class="giro"></span> Lendo ' + esc(f.name) + '…';
  try {
    const v = Planilha.lerVendas(await lerArquivo(f));
    const { e: est } = cpEstoques(), P = CP.parametros, mudancas = [], novos = [];
    let comVenda = 0, semVenda = 0;
    const analise = cpItensAnalise();
    for (const x of analise) {
      const s = v.itens[x.c], antes = cpCalcular(x, null).max;
      const autoFixo = /^Sem venda/.test(x.obs || '');
      let n;
      if (s) {
        comVenda++;
        const obs = s.curta ? `Base curta: ${s.base} dias desde a primeira venda.` : '';
        // fixos que vieram da regra "sem venda" saem; fixos postos à mão continuam
        n = { c: x.c, n: x.n, g: x.g, f: x.f, fa: x.fa, cd: s.cd, dp: s.dp, minF: autoFixo ? '' : (x.minF == null ? '' : x.minF), maxF: autoFixo ? '' : (x.maxF == null ? '' : x.maxF), obs: obs || (autoFixo ? '' : x.obs) };
      } else {
        semVenda++;
        const e0 = est[x.c] === undefined ? null : est[x.c];
        // sem venda e sem estoque, mas com reposição antes: possível ruptura, mantém o mínimo e o máximo que tinha;
        // sem venda com estoque: não repõe; nunca teve reposição: segue sem
        const atual = cpCalcular(x, null);
        const ruptura = (e0 === null || e0 <= 0) && atual.max > 0;
        n = { c: x.c, n: x.n, g: x.g, f: x.f, fa: x.fa, cd: 0, dp: 0, minF: ruptura ? (x.minF != null ? x.minF : atual.min) : (x.minF != null && !autoFixo ? x.minF : ''), maxF: ruptura ? (x.maxF != null ? x.maxF : atual.max) : (x.maxF != null && !autoFixo ? x.maxF : ''), obs: ruptura ? `Sem venda no período e estoque zerado ou sem registro: mínimo e máximo anteriores mantidos (possível ruptura).` : (autoFixo ? 'Sem venda no período, com estoque: não repor.' : (x.maxF != null || x.cd > 0 ? x.obs : '')) };
      }
      const depois = cpCalcular({ cd: n.cd, dp: n.dp, minF: n.minF === '' ? null : n.minF, maxF: n.maxF === '' ? null : n.maxF }, null).max;
      if (depois !== antes) mudancas.push({ nome: porCod[x.c] ? porCod[x.c].n : x.n, antes, depois });
      novos.push(n);
    }
    const fora = Object.keys(v.itens).filter(c => !analise.some(x => x.c === c) && v.itens[c].total >= 10).sort((a, b) => v.itens[b].total - v.itens[a].total);
    const foraControle = fora.length;
    const br = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
    VD = { tipo: 'vendas', itens: novos, periodo: `${br(v.inicio)} a ${br(v.fim)} (${v.dias} dias)` };
    $('vdf-tit').textContent = 'Atualizar consumo'; $('vdf-ok').textContent = 'Atualizar o cadastro'; $('vdf-leg').textContent = 'Maiores mudanças no máximo (com a cobertura atual):';
    $('vdf-sub').textContent = f.name.replace(/^[0-9a-f]{8}-/, '') + ' · ' + VD.periodo;
    $('vdf-kpis').innerHTML = `<div><b>${comVenda}</b><span>itens com venda</span></div><div><b>${semVenda}</b><span>sem venda no período</span></div><div><b>${mudancas.length}</b><span>máximos mudam</span></div><div><b>${foraControle}</b><span>vendidos fora do controle</span></div>`;
    mudancas.sort((a, b) => Math.abs(b.depois - b.antes) - Math.abs(a.depois - a.antes));
    $('vdf-lista').innerHTML = mudancas.slice(0, 12).map(m => `<li><div class="linha-info"><span class="txt"><strong>${esc(m.nome)}</strong><small>máximo ${m.antes} → <b class="${m.depois > m.antes ? 'pos' : 'neg'}">${m.depois}</b></small></span></div></li>`).join('') || '<li><div class="linha-info"><span class="txt"><small>Nenhum máximo muda.</small></span></div></li>';
    $('vdf-nota').textContent = foraControle ? `${foraControle} produto(s) venderam 10 ou mais unidades no período e não estão na análise. Os que mais venderam: ${fora.slice(0, 6).map(c => nomeParaPedido(porCod[c] ? porCod[c].n : v.itens[c].n) + ' (' + v.itens[c].total + ')').join(', ')}. Envie uma Posição Geral atualizada para eles entrarem.` : '';
    $('vdf-msg').textContent = ''; $('cp-msg').textContent = '';
    abrirFolha('vdf');
  } catch (err) { $('cp-msg').className = 'aviso-txt erro'; $('cp-msg').textContent = err.message; }
};
$('vdf-ok').onclick = async () => {
  if (!VD) return; ocupado($('vdf-ok'), true);
  if (VD.tipo === 'vinc') {
    try { const j = await api('comprasVincular', { vinculos: VD.vinculos }); fecharFolha('vdf'); toast(`${j.vinculados + j.novos} produtos ligados a fornecedor.`, 5000); VD = null; CP = null; await prepCompras(); }
    catch (e) { $('vdf-msg').textContent = e.message; }
    ocupado($('vdf-ok'), false); return;
  }
  try { const j = await api('comprasConsumo', VD); CP.itens = j.itens; CP.parametros = j.parametros; fecharFolha('vdf'); toast(j.atualizados + ' itens atualizados com as vendas de ' + VD.periodo + '.', 5000); VD = null; await prepCompras(); }
  catch (e) { $('vdf-msg').textContent = e.message; }
  ocupado($('vdf-ok'), false);
};
$('vdf-fechar').onclick = () => fecharFolha('vdf');
$('vdf').onclick = e => { if (e.target === $('vdf')) fecharFolha('vdf'); };

/* ---------- fornecedores pelo Relatório de compras por período e fornecedor ---------- */
$('cp-vinc').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  $('cp-msg').className = 'aviso-txt'; $('cp-msg').innerHTML = '<span class="giro"></span> Lendo ' + esc(f.name) + '…';
  try {
    const r = Planilha.lerComprasFornecedor(await lerArquivo(f));
    // nomes do mesmo fornecedor (ex.: cadastro "NÃO USAR" no Cloudfy) viram um só antes da prévia
    const al = CP.alias || {};
    for (const it of Object.values(r.itens)) {
      const q = {}; for (const [n, v] of Object.entries(it.q)) { const k = al[n] || n; q[k] = (q[k] || 0) + v; }
      it.q = q; it.f = Object.keys(q).sort((a, b) => q[b] - q[a]);
    }
    const porC = new Map(CP.itens.map(x => [x.c, x])), vinculos = {};
    let ganham = 0, novos = 0, varios = 0, mantidos = 0;
    const exemplos = [];
    for (const [c, it] of Object.entries(r.itens)) {
      vinculos[c] = { n: it.n, g: it.g, f: it.f };
      const x = porC.get(c);
      if (!x) novos++; else if (semForn(x.f)) ganham++; else mantidos++;
      if (it.f.length > 1) { varios++; if (exemplos.length < 12) exemplos.push({ n: (porCod[c] || {}).n || it.n, fs: it.f.map(n => `${n} (${it.q[n]} un)`) }); }
    }
    VD = { tipo: 'vinc', vinculos };
    $('vdf-tit').textContent = 'Ligar fornecedores'; $('vdf-ok').textContent = 'Ligar fornecedores';
    $('vdf-sub').textContent = f.name.replace(/^[0-9a-f]{8}-/, '') + ' · ' + Object.keys(r.itens).length + ' produtos comprados';
    $('vdf-kpis').innerHTML = `<div><b>${ganham + novos}</b><span>passam a ter fornecedor</span></div><div><b>${mantidos}</b><span>já tinham (continua o escolhido)</span></div><div><b>${varios}</b><span>com mais de um fornecedor</span></div><div><b>${CP.itens.filter(x => x.ativo && semForn(x.f) && !r.itens[x.c]).length}</b><span>seguem sem fornecedor</span></div>`;
    $('vdf-leg').textContent = exemplos.length ? 'Comprados de mais de um fornecedor (o primeiro vira o principal se o produto ainda não tiver um; os outros ficam como alternativos):' : '';
    $('vdf-lista').innerHTML = exemplos.map(x => `<li><div class="linha-info"><span class="txt"><strong>${esc(x.n)}</strong><small>${esc(x.fs.join(' · '))}</small></span></div></li>`).join('');
    $('vdf-nota').textContent = 'Fornecedor já escolhido não muda. Para trocar o principal de um produto, toque nele na lista de compras.';
    $('vdf-msg').textContent = ''; $('cp-msg').textContent = '';
    abrirFolha('vdf');
  } catch (err) { $('cp-msg').className = 'aviso-txt erro'; $('cp-msg').textContent = err.message; }
};
