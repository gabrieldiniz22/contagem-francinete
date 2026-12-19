/* Ethos Controle · Requisições: pedido da loja, detalhe e etapas. */
'use strict';
/* ---------- requisições ---------- */
let REQS = LS.get('reqs', []), REQ_ID = LS.get('reqId', ''), RQ = [];
function desenharReqs() {
  const vis = REQS.filter(q => q.status !== 'cancelada');
  const esperando = !CARREGADO && !vis.length;
  $('req-bloco').hidden = !vis.length && !esperando;
  if (esperando) { $('reqs').innerHTML = esqueleto(3); return; }
  const sub = q => q.status === 'pendente' ? 'pedida por ' + q.criadaPor : q.status === 'em_separacao' ? 'separando: ' + q.separadaPor : q.status === 'liberada' ? 'liberada por ' + q.separadaPor : 'recebida por ' + q.recebidaPor;
  $('reqs').innerHTML = vis.map(q => `<li class="${pode('gestao') ? 'com-mais' : ''}"><button data-req="${esc(q.id)}"><svg class="ic"><use href="#i-pedido"/></svg><span class="txt"><strong>Requisição ${q.numero}</strong><small>${q.itens.length} ${q.itens.length === 1 ? 'produto' : 'produtos'} · ${esc(sub(q))}</small>${reqPill(q)}</span>${pode('gestao') ? '' : '<svg class="seta"><use href="#i-seta"/></svg>'}</button>${botoesLinha('req', q)}</li>`).join('');
}
$('reqs').onclick = e => { const b = e.target.closest('button[data-req]'); if (!b) return; REQ_ID = b.dataset.req; LS.set('reqId', REQ_ID); location.hash = '#req'; };

/* nova requisição */
function prepReqNova() { RQ = LS.get('rqRascunho', []); $('rq-busca').value = ''; $('rq-res').innerHTML = ''; $('rq-msg').textContent = ''; desenharRQ(); setTimeout(() => $('rq-busca').focus(), 60); }
function desenharRQ(dest) {
  LS.set('rqRascunho', RQ);
  const un = RQ.reduce((a, i) => a + i.q, 0);
  $('rq-resumo').innerHTML = pl(RQ.length, 'produto', 'produtos') + ' · ' + pl(un, 'unidade', 'unidades');
  $('rq-itens').innerHTML = RQ.length ? RQ.map((i, k) => `<li class="${i.c === dest ? 'novo' : ''}"><div class="l-nome">${esc(nomeDe(i.c))}<small>${esc(i.c)}</small></div><button class="l-qt qt-btn" data-k="${k}" aria-label="Quantidade de ${esc(nomeDe(i.c))}">${i.q}</button><div class="l-aj"><button data-k="${k}" data-q="-1" aria-label="Menos um">−</button><button data-k="${k}" data-q="1" aria-label="Mais um">+</button></div></li>`).join('') : '<li class="vazio">Busque ou bipe os produtos que a loja precisa.</li>';
  $('rq-enviar').disabled = !RQ.length;
}
function addRQ(c) {
  const i = RQ.find(x => x.c === c);
  if (i) i.q++; else RQ.unshift({ c, q: 1 });
  som(true); $('rq-busca').value = ''; $('rq-res').innerHTML = ''; desenharRQ(c);
  abrirTecladoPara(nomeDe(c), (i || RQ[0]).q, n => { (i || RQ.find(x => x.c === c)).q = n; desenharRQ(c); }, 'Quantas unidades a loja precisa?');
}
$('rq-busca').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return; e.preventDefault(); e.stopPropagation();
  const v = e.target.value.trim(); const p = achar(v.replace(/\s+/g, ''));
  if (p) addRQ(p.c); else { const b = $('rq-res').querySelector('button[data-c]'); if (b) addRQ(b.dataset.c); else { som(false); $('rq-msg').textContent = 'Nenhum produto com esse código.'; } }
});
$('rq-busca').oninput = () => {
  $('rq-msg').textContent = '';
  const raw = $('rq-busca').value.trim(), t = termosBusca(raw); if (!t.length || /^\d{6,}$/.test(t[0])) { $('rq-res').innerHTML = ''; return; }
  const r = CAT.filter(p => p.c === raw || casaBusca(p.n, t)).slice(0, 40);
  // resultados separados pelo grupo do produto, na ordem alfabética dos grupos
  const grupos = {}; for (const p of r) (grupos[p.gr] = grupos[p.gr] || []).push(p);
  $('rq-res').innerHTML = Object.keys(grupos).sort((a, b) => a.localeCompare(b, 'pt')).map(g => `<li class="res-grupo" aria-hidden="true">${esc(g)}</li>` + grupos[g].sort((a, b) => a.n.localeCompare(b.n, 'pt')).map(p => `<li><button data-c="${esc(p.c)}">${esc(p.n)} <small>· ${esc(p.c)}</small></button></li>`).join('')).join('')
    || '<li class="res-grupo">Nenhum produto encontrado.</li>';
};
$('rq-res').onclick = e => { const b = e.target.closest('button[data-c]'); if (b) addRQ(b.dataset.c); };
$('rq-itens').onclick = e => {
  const b = e.target.closest('button[data-k]'); if (!b) return; const i = RQ[+b.dataset.k];
  if (b.classList.contains('qt-btn')) { abrirTecladoPara(nomeDe(i.c), i.q, n => { i.q = n; desenharRQ(i.c); }, 'Quantas unidades a loja precisa?'); return; }
  i.q += +b.dataset.q; if (i.q <= 0) RQ.splice(+b.dataset.k, 1); desenharRQ();
};
$('rq-enviar').onclick = async () => {
  if (!RQ.length) return; ocupado($('rq-enviar'), true); $('rq-msg').textContent = '';
  try {
    const j = await api('reqCriar', { itens: RQ, obs: $('rq-obs').value });
    RQ = []; LS.del('rqRascunho'); $('rq-obs').value = '';
    REQS.unshift(j.requisicao); LS.set('reqs', REQS);
    ocupado($('rq-enviar'), false); toast('Requisição ' + j.requisicao.numero + ' enviada ao estoque.'); location.hash = '#inicio';
  } catch (e) { $('rq-msg').textContent = e.message; ocupado($('rq-enviar'), false); }
};

/* detalhe da requisição */
async function prepReq() {
  let q = REQS.find(x => x.id === REQ_ID);
  if (q) desenharReq(q); else { $('rd-itens').innerHTML = esqueleto(3); $('rd-acao').hidden = $('rd-dev').hidden = $('rd-cancel').hidden = true; }
  try { const j = await api('reqObter', { req: REQ_ID }); q = j.requisicao; REQ_ATUAL = q; if (REQS.some(x => x.id === q.id)) { REQS = REQS.map(x => x.id === q.id ? q : x); LS.set('reqs', REQS); } desenharReq(q); }
  catch (e) { if (!q) { toast(e.message, { tipo: 'erro' }); location.hash = '#inicio'; } }
}
let REQ_ATUAL = null;
function desenharReq(q) {
  REQ_ATUAL = q;
  $('rd-ger').hidden = !pode('gestao') || q.status === 'excluida';
  // txt em qualquer situação para gestão e estoque; revisar quantidades só a gestão, com separação começada
  const rev = pode('gestao') && !!q.sessao && !['cancelada', 'excluida', 'pendente'].includes(q.status);
  $('rd-txt').hidden = !podeTxt() || q.status === 'excluida'; $('rd-rev').hidden = !rev;
  $('rd-adm').hidden = $('rd-txt').hidden && !rev;
  $('rd-tit').textContent = 'Requisição ' + q.numero; $('rd-sub').textContent = 'Pedida por ' + q.criadaPor + ' · ' + new Date(q.criadaEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const ordem = ['pendente', 'em_separacao', 'liberada', 'recebida'], pos = ordem.indexOf(q.status);
  for (const li of $('rd-etapas').children) { const k = ordem.indexOf(li.dataset.st); li.className = k < pos ? 'feita' : k === pos ? 'atual' : ''; }
  const env = q.status === 'liberada' || q.status === 'recebida';
  const falta = {}; for (const f of q.faltas || []) falta[f.c] = f;
  $('rd-cab').textContent = env ? 'Pedido e enviado' : 'Itens pedidos';
  const un = q.itens.reduce((a, i) => a + i.q, 0);
  $('rd-resumo').innerHTML = pl(q.itens.length, 'produto', 'produtos') + ' · ' + pl(un, 'unidade', 'unidades');
  $('rd-itens').innerHTML = q.itens.map(i => { const f = falta[i.c]; const envd = f ? f.enviado : i.q; return `<li><div class="l-nome">${esc(nomeDe(i.c))}<small>${esc(i.c)}${env ? ' · pedido ' + i.q : ''}</small></div><div class="l-qt ${env && f ? 'neg' : ''}">${env ? envd : i.q}</div><div></div></li>`; }).join('');
  const fl = q.faltas || [];
  $('rd-faltas').hidden = !(env && fl.length);
  $('rd-faltas').innerHTML = fl.length ? '<strong>Faltou no estoque</strong><span>' + fl.map(f => esc(nomeDe(f.c)) + ': pedido ' + f.pedido + ', enviado ' + f.enviado).join('<br>') + '</span>' : '';
  $('rd-obs').textContent = q.obs ? 'Observação: ' + q.obs : '';
  const info = { cancelada: 'Cancelada' + (q.canceladaPor ? ' por ' + q.canceladaPor : '') + '.', excluida: 'Excluída' + (q.canceladaPor ? ' por ' + q.canceladaPor : '') + '. Não aparece mais nas listas.', pendente: 'Aguardando o estoque começar a separar.', em_separacao: q.separadaPor + ' está separando.', liberada: 'Liberada por ' + q.separadaPor + '. Confira o que chegou na loja e confirme o recebimento.', recebida: 'Recebida por ' + q.recebidaPor + '. Transferência totalmente finalizada.' };
  $('rd-info').textContent = info[q.status] || '';
  const b = $('rd-acao'); b.hidden = true; $('rd-dev').hidden = true; $('rd-devolver').hidden = true; $('rd-msg').textContent = '';
  if (q.status === 'pendente' && pode('separar')) { b.hidden = false; b.textContent = 'Começar separação'; b.dataset.a = 'iniciar'; }
  if (q.status === 'em_separacao' && pode('separar')) { b.hidden = false; b.textContent = 'Continuar separação'; b.dataset.a = 'iniciar'; }
  if (q.status === 'liberada' && pode('receber')) { b.hidden = false; b.textContent = 'Confirmar recebimento'; b.dataset.a = 'receber'; $('rd-dev').hidden = false; }
  $('rd-cancel').hidden = pode('gestao') || !(q.status === 'pendente' && q.criadaPor === AUTH.nome);
}
$('rd-acao').onclick = async () => {
  const a = $('rd-acao').dataset.a;
  if (a === 'receber' && !confirmarDuplo($('rd-acao'), 'Toque de novo para confirmar')) return;
  ocupado($('rd-acao'), true);
  try {
    if (a === 'iniciar') {
      const j = await api('reqIniciar', { req: REQ_ID });
      ATUAL = { sessao: j.sessao, modo: LS.get('modo', 'pistola'), req: j.requisicao }; LS.set('atual', ATUAL);
      if (!LS.get('meus_' + j.sessao.id, null)) LS.set('meus_' + j.sessao.id, j.minhas || {});
      location.hash = '#leitura';
    } else if (a === 'receber') {
      const j = await api('reqReceber', { req: REQ_ID }); atualizarReq(j.requisicao); toast('Recebimento confirmado. Transferência totalmente finalizada.');
    }
  } catch (e) { $('rd-msg').textContent = e.message; }
  ocupado($('rd-acao'), false);
};
$('rd-dev').onclick = async () => {
  if ($('rd-devolver').hidden) { $('rd-devolver').hidden = false; $('rd-motivo').focus(); $('rd-dev').textContent = 'Enviar devolução'; return; }
  const m = $('rd-motivo').value.trim(); if (!m) { $('rd-msg').textContent = 'Escreva o que precisa ser corrigido.'; return; }
  ocupado($('rd-dev'), true);
  try { const j = await api('reqDevolver', { req: REQ_ID, motivo: m }); $('rd-motivo').value = ''; $('rd-dev').textContent = 'Devolver para correção'; atualizarReq(j.requisicao); toast('Devolvida ao estoque para correção.'); } catch (e) { $('rd-msg').textContent = e.message; }
  ocupado($('rd-dev'), false);
};
$('rd-cancel').onclick = async () => {
  if (!confirmarDuplo($('rd-cancel'), 'Toque de novo para cancelar')) return;
  try { await api('reqCancelar', { req: REQ_ID }); REQS = REQS.filter(x => x.id !== REQ_ID); LS.set('reqs', REQS); toast('Requisição cancelada.'); location.hash = '#inicio'; } catch (e) { $('rd-msg').textContent = e.message; }
};
function atualizarReq(q) { const k = REQS.findIndex(x => x.id === q.id); if (k >= 0) REQS[k] = q; else REQS.unshift(q); LS.set('reqs', REQS); desenharReq(q); }

/* trocar PIN. Administrador e gerente usam 6 números; quem da gestão entrar com PIN curto cai aqui e só sai com o novo. */
const pinMin = () => AUTH && (AUTH.trocar || pode('gestao')) ? 6 : 4;
function prepPin() {
  for (const k of ['pn-atual', 'pn-novo', 'pn-conf']) $(k).value = '';
  const forcado = !!(AUTH && AUTH.trocar);
  $('pn-msg').textContent = ''; $('pn-aviso').hidden = !forcado; $('pn-voltar').hidden = forcado; $('pn-sair').hidden = !forcado;
  $('pn-rot-novo').textContent = pinMin() === 6 ? 'Novo PIN (6 números)' : 'Novo PIN (4 a 6 números)';
  if (forcado) setTimeout(() => $('pn-atual').focus(), 300);
}
$('pn-ok').onclick = async () => {
  const a = $('pn-atual').value, n = $('pn-novo').value, c = $('pn-conf').value, min = pinMin();
  if (!a) { $('pn-msg').textContent = 'Digite o PIN atual.'; return; }
  if (!new RegExp('^\\d{' + min + ',6}$').test(n)) { $('pn-msg').textContent = min === 6 ? 'O novo PIN precisa ter 6 números.' : 'O novo PIN precisa ter de 4 a 6 números.'; return; }
  if (n !== c) { $('pn-msg').textContent = 'A repetição não confere com o novo PIN.'; return; }
  ocupado($('pn-ok'), true);
  try {
    const j = await api('trocarPin', { atual: a, novo: n });
    const forcado = AUTH.trocar;
    if (j.token) AUTH.token = j.token;
    delete AUTH.trocar; guardarAuth();
    toast('PIN alterado.', { tipo: 'ok' });
    if (forcado) { location.hash = '#inicio'; atualizarInicio().finally(() => agendarEnvio(0)); } else location.hash = '#conta';
  } catch (e) { $('pn-msg').textContent = e.message; }
  ocupado($('pn-ok'), false);
};
$('pn-sair').onclick = () => sair();
let ULT_ATUAL = 0;
// o servidor só devolve o que mudou: catálogo e insumos por versão; sessões e requisições somente se algo
// foi gravado na unidade desde a última consulta. A cada 10 minutos a consulta é completa, por segurança.
async function atualizarInicio() {
  ULT_ATUAL = Date.now();
  if (AUTH && AUTH.trocar) return; // troca de PIN pendente: o servidor só aceita a troca
  try {
    const completa = Date.now() - LS.get('ultCompleta', 0) > 600000;
    const j = await api('inicio', {
      versaoCat: CAT.length ? LS.get('versaoCat', '') : '',
      versaoIns: INS.length ? LS.get('versaoIns', '') : '',
      mudouEm: completa ? '' : LS.get('mudouEm', '')
    });
    if (j.produtos) { LS.set('cat', j.produtos); indexar(j.produtos); }
    LS.set('versaoCat', j.versaoCat); AUTH.papel = j.papel; guardarAuth();
    if (j.unidades) { UNIS = j.unidades; LSG.set('unidades', UNIS); const x = UNIS.find(u => u.id === UNI_ID); if (x) AUTH.papel = x.papel; }
    if (j.unidade) definirUnidade(j.unidade);
    PIN_PED = j.pinPedidos || []; LS.set('pinPed', PIN_PED);
    if (j.insumos) { INS = j.insumos; LS.set('ins', INS); if (TELA === 'rcznova') prepRczNova(); }
    if (j.versaoIns) LS.set('versaoIns', j.versaoIns);
    if (!j.semMudanca) {
      ABERTAS = j.abertas || []; LS.set('abertas', ABERTAS);
      PENDENTES = j.pendentes || []; LS.set('pendentes', PENDENTES); if (j.nc !== undefined) { NC_N = j.nc; LS.set('ncN', NC_N); }
      REQS = j.requisicoes || []; LS.set('reqs', REQS);
      if (j.rcz) { RCZ = j.rcz; LS.set('rcz', RCZ); }
      LS.set('ultCompleta', Date.now());
    }
    LS.set('mudouEm', j.mudouEm || '');
    CARREGADO = true;
    if (!$('v-inicio').hidden) desenharInicio();
  } catch (e) { CARREGADO = true; if (AUTH) { if (!$('v-inicio').hidden) desenharInicio(); toast(/demorou/.test(e.message) ? e.message : 'Sem conexão. As leituras ficam guardadas no aparelho.', { tipo: 'aviso' }); } }
}

// volta ao Início, app reaberto ou um minuto parado no Início: busca novidades (novas requisições, separações)
function talvezAtualizar(ms) { if (AUTH && AUTH.token && Date.now() - ULT_ATUAL > ms) atualizarInicio(); }
window.addEventListener('hashchange', () => { if (TELA === 'inicio') talvezAtualizar(15000); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') talvezAtualizar(5000); });
setInterval(() => { if (document.visibilityState === 'visible' && TELA === 'inicio') talvezAtualizar(55000); }, 60000);
