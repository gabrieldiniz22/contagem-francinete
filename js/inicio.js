/* Ethos Controle · Início: abas, tarefas, listas em andamento, histórico da gestão e botão Movimentar. */
'use strict';
/* ---------- início ---------- */
let ABERTAS = LS.get('abertas', []), PENDENTES = LS.get('pendentes', []), EXP_ALVO = '';
const ABAS_RAIZ = { inicio: 'Início', gestao: 'Gestão', conta: 'Conta' };
let ABA = 'inicio', CARREGADO = false;
// estoquista vê a aba como Histórico: lista de operações com txt, sem as ferramentas da gestão
const abaPermitida = a => a === 'inicio' || a === 'conta' || (a === 'gestao' && podeTxt()) || (a === 'etiquetas' && pode('etiquetas'));
// barra com três posições: Início, Movimentar e a terceira, que é Gestão para quem aprova e Conta para os demais.
// Conta continua sempre a um toque, no círculo com as iniciais.
const foraDaBarra = a => (a === 'gestao' && !podeTxt()) || (a === 'conta' && podeTxt());
const pl = (n, um, varios) => `<b>${n}</b> ${n === 1 ? um : varios}`;
const iniciais = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
function desenharInicio() {
  if (!abaPermitida(ABA)) ABA = 'inicio';
  const gest = pode('gestao');
  $('tit-aba').textContent = ABA === 'gestao' && !gest ? 'Histórico' : ABAS_RAIZ[ABA];
  $('aba-gestao-rot').textContent = gest ? 'Gestão' : 'Histórico';
  for (const li of document.querySelectorAll('#gestao .so-gestao')) li.hidden = !gest;
  $('gestao').hidden = !gest && !pode('etiquetas') && !(cozinha() && (pode('separar') || pode('lancar')));
  for (const p of document.querySelectorAll('.painel-aba')) p.hidden = p.dataset.aba !== ABA;
  for (const a of document.querySelectorAll('#abas a')) { a.hidden = !abaPermitida(a.dataset.aba) || foraDaBarra(a.dataset.aba); a.setAttribute('aria-current', a.dataset.aba === ABA ? 'page' : 'false'); }
  $('avatar-ini').textContent = iniciais(AUTH.nome); $('avatar-2').textContent = iniciais(AUTH.nome);
  $('avatar').hidden = ABA === 'conta';
  $('conta-nome').textContent = AUTH.nome; $('quem').textContent = nomePapel(AUTH.papel) + ' · ' + UNI.nome;
  $('unidade').textContent = UNI.nome; $('unidade').classList.toggle('trocavel', UNIS.length > 1);
  $('conta-uni-b').hidden = UNIS.length < 2; $('conta-uni').textContent = UNI.nome;
  desenharNCBadge();
  $('li-produtos').hidden = !pode('cadastro'); $('li-etiquetas').hidden = !pode('etiquetas'); $('li-pessoas').hidden = !pode('acessos');
  // estoquista e gerente da cozinha cuidam da lista da requisição por Insumos (o administrador, por Produtos)
  $('li-insumos').hidden = !(cozinha() && pode('insumos') && !pode('cadastro'));
  $('li-mov').hidden = !podeTxt(); $('li-tlote').hidden = !podeTxt();
  $('g-cad-tit').hidden = ['li-produtos', 'li-pessoas', 'li-insumos'].every(id => $(id).hidden);
  desenharNCBadge();
  if (cozinha()) desenharInicioCozinha(); else desenharReqs();
  const ab = ABERTAS.filter(s => !s.requisicao && (!pode('gestao') || s.status !== 'finalizada')).sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  const esperando = !CARREGADO && !ab.length;
  $('andamento-bloco').hidden = !ab.length && !esperando;
  $('andamento').innerHTML = esperando ? esqueleto(2) : ab.map(s => `<li class="${pode('gestao') ? 'com-mais' : ''}"><button data-ses="${esc(s.id)}"><svg class="ic"><use href="${ehTransf(s) ? '#i-transf' : '#i-contar'}"/></svg><span class="txt"><strong>${esc(nomeS(s))}</strong><small>${esc(dataBR(s.data))} · ${s.status === 'finalizada' ? 'por ' + esc(s.finalizadaPor) : 'aberta por ' + esc(s.abertaPor)}${ATUAL && ATUAL.sessao.id === s.id ? ' · neste aparelho' : ''}</small>${pill(s)}</span>${pode('gestao') ? '' : '<svg class="seta"><use href="#i-seta"/></svg>'}</button>${botoesLinha('ses', s)}</li>`).join('');
  const pd = PENDENTES.slice().sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  $('pend-bloco').hidden = !pode('gestao') || !pd.length;
  $('pendentes').innerHTML = pd.map(s => `<li class="com-mais"><button data-exp="${esc(s.id)}"><svg class="ic"><use href="${ehTransf(s) ? '#i-transf' : '#i-contar'}"/></svg><span class="txt"><strong>${esc(nomeS(s))}</strong><small>${esc(dataBR(s.data))} · finalizada por ${esc(s.finalizadaPor)}</small><span class="st st-parcial">Aguardando aprovação</span></span></button>${botoesLinha('ses', s)}</li>`).join('');
  desenharTarefas();
  statusSync();
  if (ABA === 'gestao') carregarHistorico();
}
/* histórico da gestão: requisições, transferências e contagens, cada uma abre a própria página */
let PIN_PED = LS.get('pinPed', []);
let HIST = LS.get('hist', null), HIST_F = LS.get('histF', ''), HIST_ST = LS.get('histSt', ''), HIST_PER = LS.get('histPer', '30'), HIST_N = 30, HIST_T = 0;
async function carregarHistorico(forcar) {
  desenharHistorico();
  if (!forcar && Date.now() - HIST_T < 8000) return;
  HIST_T = Date.now();
  try { HIST = await api('historico', {}, !!HIST); LS.set('hist', HIST); desenharHistorico(); } catch (e) { if (!HIST) $('historico').innerHTML = `<p class="ajuda">${esc(e.message)}</p>`; }
}
const isoLocal = d => { const x = new Date(d); return isNaN(x) ? '' : x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const GRUPO_ST = { aberta: 'andamento', pendente: 'andamento', em_separacao: 'andamento', enviada: 'andamento', finalizada: 'aguardando', liberada: 'aguardando', atendida: 'aguardando', aprovada: 'concluida', recebida: 'concluida', lancada: 'concluida', cancelada: 'cancelada' };
function rotuloDia(dia) {
  const hoje = isoLocal(new Date()), ontem = isoLocal(Date.now() - 864e5);
  const d = new Date(dia + 'T12:00:00'); if (isNaN(d)) return 'Sem data';
  const dm = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  return dia === hoje ? `Hoje <span>· ${dm}</span>` : dia === ontem ? `Ontem <span>· ${dm}</span>` : `${d.toLocaleDateString('pt-BR', { weekday: 'long' }).replace(/^./, c => c.toUpperCase())} <span>· ${dm}</span>`;
}
function desenharHistorico() {
  for (const b of $('hist-filtro').children) b.setAttribute('aria-selected', b.dataset.f === HIST_F);
  $('hist-st').value = HIST_ST; $('hist-per').value = HIST_PER;
  if (!HIST) { $('historico').innerHTML = '<ul class="lista-linhas" style="margin-top:12px">' + esqueleto(4) + '</ul>'; $('hist-cont').textContent = ''; return; }
  const limite = HIST_PER === 'hoje' ? isoLocal(new Date()) : HIST_PER ? isoLocal(Date.now() - (Number(HIST_PER) - 1) * 864e5) : '';
  const termos = termosBusca($('hist-busca').value);
  const passa = (st, dia, texto) => (!HIST_ST || GRUPO_ST[st] === HIST_ST) && (!limite || dia >= limite) && (!termos.length || casaBusca(texto, termos));
  const itens = [];
  if (!HIST_F || HIST_F === 'req') for (const q of HIST.requisicoes) {
    const dia = isoLocal(q.criadaEm), txt = (['requisicao', q.numero, q.criadaPor, q.separadaPor, q.recebidaPor, dataBR(dia), (REQST[q.status] || [''])[0]].join(' '));
    if (!passa(q.status, dia, txt)) continue;
    const mais = botoesLinha('req', q);
    itens.push({ dia, t: q.criadaEm, h: `<li class="${mais ? 'com-mais' : ''}"><button data-hreq="${esc(q.id)}"><svg class="ic"><use href="#i-pedido"/></svg><span class="txt"><strong>Requisição ${q.numero}</strong><small>pedida por ${esc(q.criadaPor)}${q.recebidaPor ? ' · recebida por ' + esc(q.recebidaPor) : ''}</small>${reqPill(q)}</span>${mais ? '' : '<svg class="seta"><use href="#i-seta"/></svg>'}</button>${mais}</li>` });
  }
  if (!HIST_F || HIST_F === 'req') for (const q of HIST.cozinha || []) {
    const dia = isoLocal(q.criadaEm), st = RZST[q.status] || [q.status, ''];
    const txt = (['requisicao', q.numero, q.setor, q.criadaPor, q.separadaPor, q.lancadaPor, dataBR(dia), st[0]].join(' '));
    if (!passa(q.status, dia, txt)) continue;
    const baixa = podeTxt() ? `<button class="linha-mais txt-b" data-txt-rz="${esc(q.id)}" aria-label="Baixar txt" data-dica="Baixar txt"><svg><use href="#i-baixar"/></svg></button>` : '';
    itens.push({ dia, t: q.criadaEm, h: `<li class="${baixa ? 'com-mais' : ''}"><button data-hrz="${esc(q.id)}"><svg class="ic"><use href="#i-pedido"/></svg><span class="txt"><strong>Requisição ${q.numero} · ${esc(q.setor || 'Cozinha')}</strong><small>pedida por ${esc(q.criadaPor)}${q.separadaPor ? ' · separada por ' + esc(q.separadaPor) : ''} · ${q.itens.length} ${q.itens.length === 1 ? 'item' : 'itens'}</small></span><span class="status ${st[1]}">${esc(st[0])}</span></button>${baixa}</li>` });
  }
  for (const s of HIST.sessoes) {
    if (HIST_F === 'req' || (HIST_F === 'transf' && !ehTransf(s)) || (HIST_F === 'inv' && ehTransf(s))) continue;
    const dia = s.data || isoLocal(s.abertaEm), txt = ([nomeS(s), s.abertaPor, s.finalizadaPor, s.aprovadaPor, dataBR(dia), 'lote ' + (s.lote || 1), ST[s.status] ? ST[s.status][0] : ''].join(' '));
    if (!passa(s.status, dia, txt)) continue;
    const mais = botoesLinha('ses', s);
    itens.push({ dia, t: s.abertaEm, h: `<li class="${mais ? 'com-mais' : ''}"><button data-hses="${esc(s.id)}"><svg class="ic"><use href="${ehTransf(s) ? '#i-transf' : '#i-contar'}"/></svg><span class="txt"><strong>${esc(nomeS(s))}</strong><small>aberta por ${esc(s.abertaPor)}${s.aprovadaPor ? ' · aprovada por ' + esc(s.aprovadaPor) : ''}</small>${pill(s)}</span>${mais ? '' : '<svg class="seta"><use href="#i-seta"/></svg>'}</button>${mais}</li>` });
  }
  itens.sort((a, b) => b.dia.localeCompare(a.dia) || String(b.t).localeCompare(String(a.t)));
  $('hist-cont').textContent = itens.length + (itens.length === 1 ? ' operação' : ' operações') + (HIST_PER === 'hoje' ? ' hoje' : HIST_PER ? ' nos últimos ' + HIST_PER + ' dias' : '');
  if (!itens.length) { $('historico').innerHTML = '<div class="vazio-aba"><strong>Nada com esses filtros</strong><span>Mude o período ou a situação.</span></div>'; return; }
  let html = '', dia = null;
  for (const x of itens.slice(0, HIST_N)) {
    if (x.dia !== dia) { if (dia !== null) html += '</ul>'; html += `<h3 class="dia">${rotuloDia(x.dia)}</h3><ul class="lista-linhas">`; dia = x.dia; }
    html += x.h;
  }
  $('historico').innerHTML = html + '</ul>' + (itens.length > HIST_N ? '<button class="hist-mais" data-mais="1">Mostrar mais</button>' : '');
}
$('hist-filtro').onclick = e => { const b = e.target.closest('button[data-f]'); if (!b) return; HIST_F = b.dataset.f; LS.set('histF', HIST_F); HIST_N = 30; desenharHistorico(); };
$('hist-st').onchange = () => { HIST_ST = $('hist-st').value; LS.set('histSt', HIST_ST); HIST_N = 30; desenharHistorico(); };
$('hist-per').onchange = () => { HIST_PER = $('hist-per').value; LS.set('histPer', HIST_PER); HIST_N = 30; desenharHistorico(); };
$('hist-busca').oninput = () => { HIST_N = 30; desenharHistorico(); };
$('historico').onclick = e => {
  if (e.target.closest('[data-mais]')) { HIST_N += 30; desenharHistorico(); return; }
  const z = e.target.closest('button[data-hrz]'); if (z) { abrirRz(z.dataset.hrz); return; }
  const r = e.target.closest('button[data-hreq]'); if (r) { REQ_ID = r.dataset.hreq; LS.set('reqId', REQ_ID); location.hash = '#req'; return; }
  const b = e.target.closest('button[data-hses]'); if (!b) return;
  const s = HIST.sessoes.find(x => x.id === b.dataset.hses); if (!s) return;
  ATUAL = { sessao: s, modo: LS.get('modo', 'pistola') }; LS.set('atual', ATUAL); location.hash = '#leitura';
};
function desenharTarefas() {
  const ts = [];
  const sep = REQS.filter(q => q.status === 'pendente' || (q.status === 'em_separacao' && q.separadaPor === AUTH.nome));
  const rec = REQS.filter(q => q.status === 'liberada');
  const dev = REQS.filter(q => q.status === 'em_separacao' && /Devolvida/.test(q.obs) && q.separadaPor === AUTH.nome);
  const irReq = l => l.length === 1 ? 'req:' + l[0].id : 'reqs';
  if (pode('separar') && sep.length) ts.push([irReq(sep), '#i-pedido', sep.length === 1 ? '1 requisição para separar' : sep.length + ' requisições para separar', dev.length ? dev.length + ' devolvida(s) pela loja para correção' : 'Pedidos da loja aguardando o estoque', sep.length]);
  if (pode('receber') && rec.length) ts.push([irReq(rec), '#i-caixa', rec.length === 1 ? '1 entrega para receber' : rec.length + ' entregas para receber', 'Confira o que chegou e confirme', rec.length]);
  if (pode('acessos') && PIN_PED.length) ts.push(['pin:' + (PIN_PED.length === 1 ? encodeURIComponent(PIN_PED[0].nome) : ''), '#i-grupo', PIN_PED.length === 1 ? PIN_PED[0].nome + ' esqueceu o PIN' : PIN_PED.length + ' pessoas esqueceram o PIN', 'Crie um PIN novo e entregue pessoalmente', PIN_PED.length]);
  if (pode('gestao') && PENDENTES.length) ts.push(['gestao', '#i-arquivo', PENDENTES.length === 1 ? '1 contagem para aprovar' : PENDENTES.length + ' contagens para aprovar', 'Finalizadas parcialmente pela equipe', PENDENTES.length]);
  const minhas = ABERTAS.filter(s => !s.requisicao && s.status === 'aberta' && ATUAL && ATUAL.sessao.id === s.id);
  if (minhas.length) ts.push(['continuar', '#i-contar', 'Continuar ' + titS(minhas[0]).toLowerCase(), dataBR(minhas[0].data) + ' · ' + subTipo(minhas[0].tipo), 0]);
  if (cozinha()) ts.unshift(...tarefasCozinha());
  $('tarefas').innerHTML = ts.length ? ts.map(x => `<li><button data-ir="${x[0]}"><svg class="ic"><use href="${x[1]}"/></svg><span class="txt"><strong>${esc(x[2])}</strong><small>${esc(x[3])}</small></span>${x[4] ? `<b class="contador">${x[4]}</b>` : ''}<svg class="seta"><use href="#i-seta"/></svg></button></li>`).join('')
    : !CARREGADO ? esqueleto(2)
    : '<li><div class="linha-info"><svg class="ic"><use href="#i-ok"/></svg><span class="txt"><strong>Tudo em dia</strong><small>Nada esperando por você. Para começar algo, toque em Movimentar.</small></span></div></li>';
  const badge = (aba, n) => { const b = document.querySelector(`#abas a[data-aba="${aba}"] .badge`); if (b) { b.hidden = !n; b.textContent = n; } };
  badge('gestao', pode('gestao') ? PENDENTES.length : 0);
  // títulos de seção da Gestão só aparecem quando a seção tem algum item para este perfil
  document.querySelectorAll('#gestao h2.sec').forEach(h => { const ul = h.nextElementSibling; h.hidden = !ul || ![...ul.children].some(li => !li.hidden && getComputedStyle(li).display !== 'none'); });
}
$('tarefas').onclick = e => {
  const b = e.target.closest('button[data-ir]'); if (!b) return; const ir = b.dataset.ir;
  if (ir === 'continuar') location.hash = '#leitura';
  else if (ir === 'reqs') $('req-bloco').scrollIntoView({ behavior: 'smooth', block: 'start' });
  else if (ir.indexOf('pin:') === 0) abrirPedidoPin(decodeURIComponent(ir.slice(4)));
  else if (ir.indexOf('req:') === 0) { REQ_ID = ir.slice(4); LS.set('reqId', REQ_ID); location.hash = '#req'; }
  else location.hash = '#' + ir;
};
$('pendentes').onclick = e => { const b = e.target.closest('button[data-exp]'); if (!b) return; const s = PENDENTES.find(x => x.id === b.dataset.exp); if (!s) return; ATUAL = { sessao: s, modo: LS.get('modo', 'pistola') }; LS.set('atual', ATUAL); location.hash = '#leitura'; };
$('andamento').onclick = e => {
  const b = e.target.closest('button[data-ses]'); if (!b) return;
  const s = ABERTAS.find(x => x.id === b.dataset.ses); if (!s) return;
  ATUAL = { sessao: s, modo: (ATUAL && ATUAL.sessao.id === s.id && ATUAL.modo) || LS.get('modo', 'pistola') }; LS.set('atual', ATUAL);
  location.hash = '#leitura';
};

/* Movimentar: o botão do centro abre as três ações, filtradas pelo perfil */
function abrirMov() {
  const ops = [];
  const locais = UNI.locais.map(l => l.nome);
  const lista = locais.length > 2 ? locais.slice(0, -1).join(', ') + ' ou ' + locais[locais.length - 1] : locais.join(' ou ');
  if (ATUAL && ATUAL.sessao && ATUAL.sessao.status === 'aberta') ops.push(['continuar', '#i-contar', 'Continuar ' + (ATUAL.req ? 'requisição ' + ATUAL.req.numero : titS(ATUAL.sessao).toLowerCase()), 'Voltar para a leitura em andamento']);
  if (pode('requisitar')) ops.push(cozinha() ? ['#rcz-nova', '#i-pedido', 'Requisição', 'Pedir insumos a ' + locais[0]] : ['requisicao', '#i-pedido', 'Requisição', 'Pedir produtos ao estoque']);
  if (pode('separar') && locais.length > 1) ops.push(['transferencia', '#i-transf', 'Transferência', locais.length > 2 ? 'Entre os locais de estoque' : 'Entre ' + locais.join(' e ')]);
  if (pode('contar')) ops.push(['contagem', '#i-contar', 'Contagem', lista]);
  $('mv-lista').innerHTML = ops.map(o => `<li class="mv-op"><button data-mv="${o[0]}" data-dica="${esc(o[3])}"><svg class="ic"><use href="${o[1]}"/></svg><span class="txt"><strong>${esc(o[2])}</strong><small>${esc(o[3])}</small></span><svg class="seta"><use href="#i-seta"/></svg></button></li>`).join('');
  $('mov').setAttribute('aria-expanded', 'true'); abrirFolha('mv');
}
function fecharMov() { $('mov').setAttribute('aria-expanded', 'false'); fecharFolha('mv'); }
$('mov').onclick = () => (folhaAberta('mv') ? fecharMov() : abrirMov());
$('mv-fechar').onclick = fecharMov;
$('mv').onclick = e => { if (e.target === $('mv')) fecharMov(); };
$('mv-lista').onclick = e => { const b = e.target.closest('button[data-mv]'); if (!b) return; fecharMov(); location.hash = b.dataset.mv === 'continuar' ? '#leitura' : b.dataset.mv[0] === '#' ? b.dataset.mv : '#novo-' + b.dataset.mv; };
$('unidade').onclick = () => { if (UNIS.length > 1) $('conta-trocar').click(); };
$('conta-trocar').onclick = () => { if (fila().length) { toast('Há leituras de ' + UNI.nome + ' ainda não enviadas. Aguarde o envio antes de trocar de unidade.'); agendarEnvio(0); return; } telaUnidades(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && folhaAberta('mv')) fecharMov(); });
