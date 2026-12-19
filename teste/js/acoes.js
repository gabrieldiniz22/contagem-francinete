/* Ethos Controle · Ações da gestão nas páginas e listas, e revisão de quantidades. */
'use strict';
/* ---------- gerenciar: ações da gestão direto na página ---------- */
let GER_OPS = [], GER_ARM = null;
function abrirGer(tit, sub, ops) {
  GER_OPS = ops; $('ger-tit').textContent = tit; $('ger-sub').textContent = sub; $('ger-msg').textContent = ''; $('ger-lista').classList.remove('ocupada');
  $('ger-lista').innerHTML = ops.map((o, k) => `<li class="ger-op mv-op${o.perigo ? ' perigo' : ''}"><button data-k="${k}" data-dica="${esc(o.s)}"><svg class="ic"><use href="${o.ic}"/></svg><span class="txt"><strong>${esc(o.t)}</strong><small>${esc(o.s)}</small></span></button></li>`).join('');
  abrirFolha('ger');
}
function fecharGer() { fecharFolha('ger'); }
$('ger-fechar').onclick = fecharGer;
$('ger').onclick = e => { if (e.target === $('ger')) fecharGer(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && folhaAberta('ger')) fecharGer(); });
$('ger-lista').onclick = async e => {
  const b = e.target.closest('button[data-k]'); if (!b) return; const o = GER_OPS[+b.dataset.k], li = b.parentNode;
  if (o.confirmar && !li.classList.contains('armada')) {
    for (const x of $('ger-lista').children) { x.classList.remove('armada'); const k = +x.firstChild.dataset.k; x.querySelector('small').textContent = GER_OPS[k].s; }
    li.classList.add('armada'); li.querySelector('small').textContent = o.confirmar; clearTimeout(GER_ARM);
    GER_ARM = setTimeout(() => { li.classList.remove('armada'); li.querySelector('small').textContent = o.s; }, 4000); return;
  }
  clearTimeout(GER_ARM); li.classList.add('indo'); $('ger-lista').classList.add('ocupada'); $('ger-msg').textContent = '';
  try { await o.fn(); fecharGer(); } catch (err) { $('ger-msg').textContent = err.message; }
  li.classList.remove('indo', 'armada'); $('ger-lista').classList.remove('ocupada');
};
function baixarTxt(nome, texto) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: 'text/plain' })); a.download = nome; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
// nomes dos arquivos: transferencia_estoque_loja_lote2_2026-12-03.txt, inventario_bar_2026-12-03.txt
const arqTipo = t => { const i = tipoInfo(t); return i.tr ? 'transferencia_' + i.de + '_' + i.para : 'inventario_' + i.local; };
const arqSessao = s => (UNI_ID !== 'francinete' ? UNI_ID + '_' : '') + arqTipo(s.tipo) + (ehTransf(s) ? '_lote' + (s.lote || 1) : '') + '_' + (s.data || s.id) + '.txt';
// o txt sai em qualquer situação; fora da final, o aviso diz o que o arquivo contém
const AVISO_TXT = { aberta: 'Ainda em aberto: o arquivo tem o que foi lido até agora.', finalizada: 'Ainda não aprovada: confira antes de importar.', cancelada: 'Operação cancelada: importe só se tiver certeza.' };
async function txtSessao(s, nome) {
  const j = await api('exportar', { sessao: s.id });
  if (!j.texto) throw new Error(ehTransf(s.tipo ? s : (acharSes(s.id) || s)) ? 'Nada para exportar: nenhum produto lido dos grupos controlados.' : 'Nada para exportar: nenhum produto lido.');
  const st = s.status || (acharSes(s.id) || {}).status;
  avisoTxt(nome || arqSessao(s), j.texto, AVISO_TXT[st]);
}
const AVISO_REQ = { pendente: 'Ainda não separada: o arquivo tem o que foi pedido.', em_separacao: 'Separação em andamento: o arquivo tem o que foi separado até agora.', liberada: 'Ainda não recebida pela loja.', cancelada: 'Requisição cancelada: importe só se tiver certeza.' };
async function txtReq(q) {
  const j = await api('reqTxt', { req: q.id });
  if (!j.texto) throw new Error('Nada para exportar: nenhum produto nesta requisição.');
  avisoTxt(arqReq(q), j.texto, AVISO_REQ[q.status]);
}
function avisoTxt(nome, texto, aviso) {
  baixarTxt(nome, texto);
  const n = texto.split('\r\n').length;
  toast('Arquivo ' + nome + ' baixado, ' + n + (n === 1 ? ' linha.' : ' linhas.') + (aviso ? ' ' + aviso : ''), { tipo: aviso ? 'aviso' : 'ok', ms: aviso ? 7000 : 5000 });
}
const arqReq = q => 'requisicao_' + q.numero + '_' + String(q.recebidaEm || q.criadaEm).slice(0, 10) + '.txt';
function atualizarCaches(s) {
  ABERTAS = ABERTAS.filter(x => x.id !== s.id); if (s.status === 'aberta' || s.status === 'finalizada') ABERTAS.push(s); LS.set('abertas', ABERTAS);
  PENDENTES = PENDENTES.filter(x => x.id !== s.id); if (s.status === 'finalizada' && !s.requisicao) PENDENTES.push(s); LS.set('pendentes', PENDENTES);
  HIST_T = 0; if (HIST) { HIST.sessoes = HIST.sessoes.map(x => x.id === s.id ? s : x).filter(x => x.status !== 'excluida'); LS.set('hist', HIST); }
  if (ATUAL && ATUAL.sessao.id === s.id) { if (s.status === 'excluida') { ATUAL = null; LS.del('atual'); } else { ATUAL.sessao = s; LS.set('atual', ATUAL); } }
}
function atualizarCacheReq(q) {
  REQS = REQS.map(x => x.id === q.id ? q : x).filter(x => x.status !== 'excluida' && x.status !== 'cancelada'); LS.set('reqs', REQS);
  HIST_T = 0; if (HIST) { HIST.requisicoes = HIST.requisicoes.map(x => x.id === q.id ? q : x).filter(x => x.status !== 'excluida'); LS.set('hist', HIST); }
}
// na página da operação
function aplicarSessao(s, msg) {
  atualizarCaches(s); toast(msg);
  if (s.status === 'excluida') { location.hash = '#gestao'; return; }
  aplicarTrava(); atualizarCancelar();
}
// numa lista (Início, Gestão, Histórico)
function aplicarNaLista(s, msg) { atualizarCaches(s); toast(msg); desenharInicio(); }
function abrirRevisao(alvo) { REV = Object.assign({ volta: location.hash || '#inicio' }, alvo); location.hash = '#revisar'; }

function opsSessao(s, aplicar) {
  const adm = pode('acessos'), ops = [];
  const garantirEnvio = async () => { if (fila().some(l => minha(l) && l.s === s.id)) { await enviar(); if (fila().some(l => minha(l) && l.s === s.id)) throw new Error('Há leituras deste aparelho ainda não enviadas. Verifique a internet e tente de novo.'); } };
  ops.push({ ic: '#i-baixar', t: 'Baixar txt para o Cloudfy', s: s.status === 'aprovada' ? 'Uma linha por produto: código;quantidade' : 'Com o que foi lido até agora: código;quantidade', fn: () => txtSessao(s) });
  if (s.status === 'aberta') {
    ops.push({ ic: '#i-ok', t: 'Finalizar parcialmente', s: 'Bloqueia e aguarda aprovação', fn: async () => { await garantirEnvio(); aplicar((await api('finalizar', { sessao: s.id })).sessao, 'Finalizado parcialmente.'); } });
    ops.push({ ic: '#i-ok', t: 'Finalizar e aprovar', s: 'Fica totalmente finalizada, pronta para o txt', confirmar: 'Toque de novo para finalizar e aprovar', fn: async () => { await garantirEnvio(); await api('finalizar', { sessao: s.id }); aplicar((await api('aprovar', { sessao: s.id })).sessao, 'Totalmente finalizada.'); } });
  }
  if (s.status === 'finalizada') ops.push({ ic: '#i-ok', t: 'Aprovar', s: 'Fica totalmente finalizada, pronta para o txt', fn: async () => aplicar((await api('aprovar', { sessao: s.id })).sessao, 'Totalmente finalizada.') });
  if (s.status !== 'cancelada') ops.push({ ic: '#i-contar', t: 'Revisar e alterar quantidades', s: 'Corrige o total de cada produto sem reabrir', fn: async () => { setTimeout(() => abrirRevisao({ tipo: 'ses', s }), 50); } });
  if (s.status === 'finalizada' || s.status === 'aprovada') ops.push({ ic: '#i-voltar-c', t: 'Reabrir', s: 'Volta para Em aberto e libera as leituras', confirmar: 'Toque de novo para reabrir', fn: async () => aplicar((await api('reabrir', { sessao: s.id })).sessao, 'Reaberta.') });
  if (s.status === 'cancelada') ops.push({ ic: '#i-voltar-c', t: 'Restaurar', s: 'Volta para Em aberto com as leituras que tinha', fn: async () => aplicar((await api('reabrir', { sessao: s.id })).sessao, 'Restaurada.') });
  if (s.status !== 'cancelada') ops.push({ ic: '#i-x', t: 'Cancelar', s: 'Sai das listas e do txt; dá para restaurar', perigo: true, confirmar: 'Toque de novo para cancelar', fn: async () => aplicar((await api('cancelar', { sessao: s.id })).sessao, 'Cancelada.') });
  if (adm) ops.push({ ic: '#i-lixo', t: 'Excluir', s: 'Some do app de vez; o registro fica na planilha', perigo: true, confirmar: 'Toque de novo para excluir de vez', fn: async () => aplicar((await api('excluir', { sessao: s.id })).sessao, 'Excluída.') });
  return ops;
}
function opsReq(q, feito) {
  const adm = pode('acessos'), ops = [];
  ops.push({ ic: '#i-baixar', t: 'Baixar txt para o Cloudfy', s: q.sessao ? 'O que foi separado: código;quantidade' : 'O que foi pedido: código;quantidade', fn: () => txtReq(q) });
  if (q.status === 'em_separacao' || q.status === 'liberada') ops.push({ ic: '#i-caixa', t: 'Marcar como recebida', s: q.status === 'em_separacao' ? 'Libera o que foi separado e dá como recebido na loja' : 'Dá como recebida na loja, sem esperar a vendedora', confirmar: 'Toque de novo para marcar como recebida', fn: async () => feito(await api('reqReceber', { req: q.id }), 'Requisição ' + q.numero + ' recebida. Transferência totalmente finalizada.') });
  if (q.sessao && q.status !== 'cancelada') ops.push({ ic: '#i-contar', t: 'Revisar e alterar quantidades', s: 'Corrige o que foi enviado sem reabrir', fn: async () => { setTimeout(() => abrirRevisao({ tipo: 'req', q }), 50); } });
  if (q.status === 'recebida') ops.push({ ic: '#i-voltar-c', t: 'Reabrir', s: 'Volta para A caminho da loja', confirmar: 'Toque de novo para reabrir', fn: async () => feito(await api('reqReabrir', { req: q.id }), 'Requisição reaberta: a caminho da loja.') });
  if (q.status === 'liberada') ops.push({ ic: '#i-voltar-c', t: 'Reabrir separação', s: 'Volta para o estoque corrigir', fn: async () => feito(await api('reqReabrir', { req: q.id }), 'Separação reaberta.') });
  if (q.status === 'cancelada') ops.push({ ic: '#i-voltar-c', t: 'Restaurar', s: q.sessao ? 'Volta para Em separação' : 'Volta para Pedida', fn: async () => feito(await api('reqReabrir', { req: q.id }), 'Requisição restaurada.') });
  if (q.status !== 'cancelada') ops.push({ ic: '#i-x', t: 'Cancelar', s: 'Sai das listas e do txt; dá para restaurar', perigo: true, confirmar: 'Toque de novo para cancelar', fn: async () => feito(await api('reqCancelar', { req: q.id }), 'Requisição cancelada.') });
  if (adm) ops.push({ ic: '#i-lixo', t: 'Excluir', s: 'Some do app de vez; o registro fica na planilha', perigo: true, confirmar: 'Toque de novo para excluir de vez', fn: async () => feito(await api('reqExcluir', { req: q.id }), 'Requisição excluída.') });
  return ops;
}
$('r-ger').onclick = () => { const s = ATUAL && ATUAL.sessao; if (s) abrirGer(nomeS(s), dataBR(s.data) + ' · ' + ST[s.status][0], opsSessao(s, aplicarSessao)); };
$('rd-ger').onclick = () => {
  const q = REQ_ATUAL; if (!q) return;
  abrirGer('Requisição ' + q.numero, (REQST[q.status] || [q.status])[0], opsReq(q, (j, msg) => { atualizarReq(j.requisicao); atualizarCacheReq(j.requisicao); toast(msg); if (j.requisicao.status === 'excluida') location.hash = '#gestao'; }));
};
$('rd-txt').onclick = async () => { const q = REQ_ATUAL; if (!q) return; ocupado($('rd-txt'), true); try { await txtReq(q); } catch (e) { $('rd-msg').textContent = e.message; } ocupado($('rd-txt'), false); };
$('rd-rev').onclick = () => REQ_ATUAL && abrirRevisao({ tipo: 'req', q: REQ_ATUAL, volta: '#req' });

/* botões de txt (gestão e estoque) e de gerenciar (gestão) nas linhas das listas */
const acharSes = id => [...ABERTAS, ...PENDENTES, ...(HIST ? HIST.sessoes : [])].find(x => x.id === id);
const acharReq = id => [...REQS, ...(HIST ? HIST.requisicoes : [])].find(x => x.id === id);
function botoesLinha(tipo, o) {
  if (!podeTxt()) return '';
  const txt = o.status !== 'excluida';
  return (txt ? `<button class="linha-mais txt-b" data-txt-${tipo}="${esc(o.id)}" aria-label="Baixar txt" data-dica="Baixar txt"><svg><use href="#i-baixar"/></svg></button>` : '') + (!pode('gestao') ? '' : `<button class="linha-mais" data-mais-${tipo}="${esc(o.id)}" aria-label="Gerenciar"><svg><use href="#i-mais-h"/></svg></button>`);
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-mais-ses],[data-mais-req],[data-txt-ses],[data-txt-req]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const d = b.dataset;
  if (d.maisSes) { const s = acharSes(d.maisSes); if (s) abrirGer(nomeS(s), dataBR(s.data) + ' · ' + ST[s.status][0], opsSessao(s, aplicarNaLista)); return; }
  if (d.maisReq) { const q = acharReq(d.maisReq); if (q) abrirGer('Requisição ' + q.numero, (REQST[q.status] || [q.status])[0], opsReq(q, (j, msg) => { atualizarCacheReq(j.requisicao); toast(msg); desenharInicio(); })); return; }
  b.classList.add('indo');
  try { if (d.txtSes) await txtSessao(acharSes(d.txtSes)); else await txtReq(acharReq(d.txtReq)); } catch (err) { toast(err.message); }
  b.classList.remove('indo');
}, true);

/* ---------- gestão: revisar e alterar quantidades ---------- */
let REV = null, REV_TOT = {}, REV_MUD = new Set();
async function prepRevisar() {
  const sid = REV.tipo === 'req' ? REV.q.sessao : REV.s.id; REV.sid = sid;
  $('rv-tit').textContent = REV.tipo === 'req' ? 'Requisição ' + REV.q.numero : titS(REV.s);
  $('rv-sub').textContent = 'Revisar quantidades' + (REV.tipo === 'ses' ? ' · ' + dataBR(REV.s.data) : '');
  $('rv-voltar').setAttribute('href', REV.volta || '#inicio');
  $('rv-busca').value = ''; $('rv-res').innerHTML = ''; $('rv-msg').textContent = ''; $('rv-pessoas').textContent = '';
  $('rv-lista').innerHTML = esqueleto(4); REV_MUD = new Set();
  try { const r = await api('resumo', { sessao: sid }); REV_TOT = r.totais; REV.porUsuario = r.porUsuario; desenharRevisar(); }
  catch (e) { $('rv-msg').textContent = e.message; $('rv-lista').innerHTML = ''; }
}
function desenharRevisar() {
  const ped = REV.tipo === 'req' ? Object.fromEntries(REV.q.itens.map(i => [i.c, i.q])) : {};
  const ks = [...new Set([...Object.keys(REV_TOT).filter(k => REV_TOT[k] > 0), ...Object.keys(ped), ...REV_MUD])].sort((a, b) => nomeDe(a).localeCompare(nomeDe(b), 'pt'));
  const un = ks.reduce((a, k) => a + (REV_TOT[k] || 0), 0);
  $('rv-resumo').innerHTML = pl(ks.filter(k => REV_TOT[k] > 0).length, 'produto', 'produtos') + ' · ' + pl(un, 'unidade', 'unidades');
  $('rv-lista').innerHTML = ks.length ? ks.map(c => `<li><div class="l-nome">${esc(nomeDe(c))}<small>${esc(c)}${ped[c] != null ? ' · pedido ' + ped[c] : ''}${REV_MUD.has(c) ? ' · alterado agora' : ''}</small></div><button class="rv-qt${REV_MUD.has(c) ? ' mudou' : ''}" data-c="${esc(c)}" aria-label="Alterar quantidade de ${esc(nomeDe(c))}">${REV_TOT[c] || 0}</button></li>`).join('') : '<li class="vazio">Nenhum produto. Use a busca acima para adicionar.</li>';
  const pu = Object.entries(REV.porUsuario || {}).filter(x => x[1]).map(([u, q]) => u + ' ' + q).join(' · ');
  $('rv-pessoas').textContent = pu ? 'Lido por: ' + pu : '';
}
function editarRev(c) { abrirTecladoPara(nomeDe(c), REV_TOT[c] || 0, n => ajustarRev(c, n), 'Total deste produto na operação', 0); }
async function ajustarRev(c, n) {
  const b = document.querySelector(`.rv-qt[data-c="${CSS.escape(c)}"]`); if (b) { b.classList.add('indo'); b.textContent = n; }
  $('rv-msg').textContent = '';
  try { const j = await api('ajustar', { sessao: REV.sid, c, total: n }); REV_TOT = j.totais; REV_MUD.add(c); REV.porUsuario = null; desenharRevisar(); toast(nomeDe(c) + ': agora ' + n + '.'); api('resumo', { sessao: REV.sid }, true).then(r => { REV.porUsuario = r.porUsuario; desenharRevisar(); }).catch(() => {}); }
  catch (e) { $('rv-msg').textContent = e.message; desenharRevisar(); }
}
$('rv-lista').onclick = e => { const b = e.target.closest('button[data-c]'); if (b) editarRev(b.dataset.c); };
$('rv-busca').oninput = () => {
  const t = $('rv-busca').value.trim().toUpperCase().split(/\s+/).filter(Boolean); if (!t.length || /^\d{6,}$/.test(t[0])) { $('rv-res').innerHTML = ''; return; }
  $('rv-res').innerHTML = CAT.filter(p => t.every(w => p.n.toUpperCase().includes(w) || p.c === w)).slice(0, 20).map(p => `<li><button data-c="${esc(p.c)}">${esc(p.n)} <small>· ${esc(p.c)} · ${esc(p.gr)}</small></button></li>`).join('');
};
$('rv-busca').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return; e.preventDefault(); e.stopPropagation();
  const b0 = $('rv-res').querySelector('button[data-c]');
  const p = achar($('rv-busca').value.trim().replace(/\s+/g, '')) || (b0 && porCod[b0.dataset.c]); if (!p) { $('rv-msg').textContent = 'Produto não encontrado.'; return; }
  $('rv-busca').value = ''; $('rv-res').innerHTML = ''; editarRev(p.c);
});
$('rv-res').onclick = e => { const b = e.target.closest('button[data-c]'); if (!b) return; $('rv-busca').value = ''; $('rv-res').innerHTML = ''; editarRev(b.dataset.c); };
