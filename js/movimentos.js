'use strict';
/* ---------- movimentação por produto ----------
   Quanto de cada produto passou pelo Ethos num período, separado por tipo e trajeto: transferência, requisição da
   loja, requisição da cozinha (na unidade do Cloudfy) e, se marcada, contagem. O servidor devolve as operações e as
   quantidades por operação; aqui se soma, filtra e monta a planilha (aba por produto e aba com cada operação). */
let MV = null, MV_ABERTO = '';
const MV_TIPOS = { transf: 'Transferência', reqloja: 'Requisição da loja', reqcozinha: 'Requisição da cozinha', contagem: 'Contagem' };
const MV_ST = { aberta: 'Em aberto', finalizada: 'Finalizado parcialmente', aprovada: 'Totalmente finalizada', atendida: 'Atendida', lancada: 'No Cloudfy' };
const mvTrajeto = o => o.k === 'contagem' ? o.de : o.de + ' → ' + o.para;
const mvOp = o => o.k === 'reqloja' || o.k === 'reqcozinha' ? 'Requisição ' + o.num : o.k === 'transf' ? (o.nome || 'Lote ' + (o.lote || 1)) : (o.nome || 'Contagem');
const mesAtual = () => { const d = new Date(); return [isoLocal(new Date(d.getFullYear(), d.getMonth(), 1)), isoLocal(d)]; };
function mvPeriodo(qual) {
  const d = new Date(), h = isoLocal(d);
  if (qual === 'hoje') return [h, h];
  if (qual === '7') return [isoLocal(Date.now() - 6 * 864e5), h];
  if (qual === 'mes') return mesAtual();
  if (qual === 'mespassado') return [isoLocal(new Date(d.getFullYear(), d.getMonth() - 1, 1)), isoLocal(new Date(d.getFullYear(), d.getMonth(), 0))];
  return null;
}
function prepMovimentos() {
  const salvo = LS.get('mvPer', null), [de, ate] = salvo && salvo.de ? [salvo.de, salvo.ate] : mesAtual();
  $('mp-de').value = de; $('mp-ate').value = ate;
  const tipos = LS.get('mvTipos', ['transf', 'reqloja', 'reqcozinha']);
  // cada unidade só mostra os tipos que ela tem
  for (const b of $('mp-tipos').children) {
    b.hidden = (b.dataset.k === 'reqloja' && cozinha()) || (b.dataset.k === 'reqcozinha' && !cozinha());
    b.setAttribute('aria-pressed', tipos.includes(b.dataset.k));
  }
  marcarAtalho();
  if (!MV) { $('mp-kpis').innerHTML = ''; $('mp-lista').innerHTML = ''; $('mp-rodape').hidden = true; $('mp-busca').hidden = true; }
  else desenharMov();
}
function marcarAtalho() {
  for (const b of $('mp-atalhos').children) { const p = mvPeriodo(b.dataset.p); b.setAttribute('aria-pressed', !!p && p[0] === $('mp-de').value && p[1] === $('mp-ate').value); }
}
const tiposMarcados = () => [...$('mp-tipos').children].filter(b => !b.hidden && b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.k);
async function carregarMov() {
  const de = $('mp-de').value, ate = $('mp-ate').value;
  if (!de || !ate) { toast('Escolha o período: de e até.', { tipo: 'erro' }); return; }
  LS.set('mvPer', { de, ate }); LS.set('mvTipos', tiposMarcados());
  $('mp-lista').innerHTML = '<ul class="lista-linhas">' + esqueleto(4) + '</ul>';
  try {
    MV = await api('movimentos', { de, ate, concluidas: $('mp-concl').checked, contagens: tiposMarcados().includes('contagem') });
    MV_ABERTO = ''; desenharMov();
  } catch (e) { $('mp-lista').innerHTML = ''; toast(e.message, { tipo: 'erro' }); }
}
// soma por produto e por tipo e trajeto, já com os filtros da tela
function somarMov() {
  const tipos = new Set(tiposMarcados()), termos = termosBusca($('mp-busca').value), prod = {};
  MV.det.forEach(([oi, c, q]) => {
    const o = MV.ops[oi]; if (!tipos.has(o.k)) return;
    const [n, g] = MV.produtos[c] || ['Código ' + c, ''];
    if (termos.length && !(termos.length === 1 && termos[0] === c) && !casaBusca(n + ' ' + c, termos)) return;
    const p = prod[c] || (prod[c] = { c, n, g, linhas: {}, mov: 0, ops: [] });
    const k = o.k + '|' + mvTrajeto(o), l = p.linhas[k] || (p.linhas[k] = { k: o.k, tj: mvTrajeto(o), o, q: 0, n: 0 });
    l.q = arred(l.q + q); l.n++; p.ops.push({ o, q });
    if (o.k !== 'contagem') p.mov = arred(p.mov + Math.abs(q));
  });
  const lista = Object.values(prod);
  lista.sort($('mp-ordem').value === 'nome' ? (a, b) => a.n.localeCompare(b.n, 'pt') : (a, b) => b.mov - a.mov || a.n.localeCompare(b.n, 'pt'));
  return lista;
}
function desenharMov() {
  const lista = somarMov(), tipos = new Set(tiposMarcados());
  const ops = new Set(); MV.det.forEach(([oi]) => { if (tipos.has(MV.ops[oi].k)) ops.add(oi); });
  $('mp-busca').hidden = false; $('mp-rodape').hidden = !lista.length;
  $('mp-kpis').innerHTML = `<div><b>${lista.length}</b><span>${lista.length === 1 ? 'produto' : 'produtos'}</span></div><div><b>${ops.size}</b><span>${ops.size === 1 ? 'operação' : 'operações'}</span></div>`;
  $('mp-sub').textContent = dataBR(MV.de) + (MV.ate !== MV.de ? ' a ' + dataBR(MV.ate) : '');
  if (!lista.length) { $('mp-lista').innerHTML = '<div class="vazio-aba"><strong>Nada movimentado</strong><span>Mude o período ou os tipos.</span></div>'; return; }
  $('mp-lista').innerHTML = '<ul class="lista-linhas mp-prods">' + lista.slice(0, 300).map(p => {
    const aberto = MV_ABERTO === p.c, sc = porCod[p.c] && porCod[p.c].x ? ' <span class="tag-sc">sem controle</span>' : '';
    const linhas = Object.values(p.linhas).sort((a, b) => a.k.localeCompare(b.k) || a.tj.localeCompare(b.tj, 'pt'))
      .map(l => `<li><span>${MV_TIPOS[l.k]} <small>${esc(l.tj)}${l.n > 1 ? ' · ' + l.n + ' operações' : ''}</small></span><b>${fq(l.q)}</b></li>`).join('');
    const det = aberto ? '<ul class="mp-ops">' + p.ops.sort((a, b) => b.o.data.localeCompare(a.o.data)).map(x =>
      `<li><span>${dataBR(x.o.data)} · ${esc(mvOp(x.o))} <small>${MV_TIPOS[x.o.k]} · ${esc(mvTrajeto(x.o))} · ${esc(MV_ST[x.o.st] || x.o.st)}</small></span><b>${fq(x.q)}</b></li>`).join('') + '</ul>' : '';
    return `<li class="mvp${aberto ? ' aberto' : ''}"><button data-mvp="${esc(p.c)}" aria-expanded="${aberto}"><span class="txt"><strong>${esc(p.n)}</strong><small>Cód. ${esc(p.c)}${p.g ? ' · ' + esc(p.g) : ''}${sc}</small></span><svg class="seta"><use href="#i-seta"/></svg></button><ul class="mp-linhas">${linhas}</ul>${det}</li>`;
  }).join('') + '</ul>' + (lista.length > 300 ? `<p class="ajuda">Mostrando 300 de ${lista.length}. Busque um produto ou baixe a planilha com todos.</p>` : '');
}
async function baixarMov() {
  const lista = somarMov(); if (!lista.length) return;
  ocupado($('mp-baixar'), true);
  try {
    await carregarXls();
    const resumo = [['Código', 'Produto', 'Grupo', 'Tipo', 'Origem', 'Destino', 'Quantidade', 'Operações']];
    const det = [['Data', 'Tipo', 'Operação', 'Situação', 'Origem', 'Destino', 'Código', 'Produto', 'Quantidade']];
    for (const p of lista) {
      for (const l of Object.values(p.linhas)) resumo.push([p.c, p.n, p.g, MV_TIPOS[l.k], l.o.de, l.k === 'contagem' ? '' : l.o.para, l.q, l.n]);
      for (const x of p.ops) det.push([dataBR(x.o.data), MV_TIPOS[x.o.k], mvOp(x.o), MV_ST[x.o.st] || x.o.st, x.o.de, x.o.k === 'contagem' ? '' : x.o.para, p.c, p.n, x.q]);
    }
    det.splice(1, det.length, ...det.slice(1).sort((a, b) => a[0].split('/').reverse().join('').localeCompare(b[0].split('/').reverse().join('')) || a[7].localeCompare(b[7], 'pt')));
    const wb = XLSX.utils.book_new();
    const a1 = XLSX.utils.aoa_to_sheet(resumo), a2 = XLSX.utils.aoa_to_sheet(det);
    a1['!cols'] = [{ wch: 9 }, { wch: 42 }, { wch: 22 }, { wch: 22 }, { wch: 18 }, { wch: 18 }, { wch: 11 }, { wch: 10 }];
    a2['!cols'] = [{ wch: 11 }, { wch: 22 }, { wch: 20 }, { wch: 20 }, { wch: 18 }, { wch: 18 }, { wch: 9 }, { wch: 42 }, { wch: 11 }];
    XLSX.utils.book_append_sheet(wb, a1, 'Por produto'); XLSX.utils.book_append_sheet(wb, a2, 'Cada operação');
    XLSX.writeFile(wb, `movimentacao_${UNI_ID}_${MV.de}_a_${MV.ate}.xlsx`);
    toast('Planilha baixada: ' + lista.length + ' produtos.', { tipo: 'ok' });
  } catch (e) { toast(e.message, { tipo: 'erro' }); }
  ocupado($('mp-baixar'), false);
}
$('mp-atalhos').onclick = e => {
  const b = e.target.closest('button[data-p]'); if (!b) return;
  const [de, ate] = mvPeriodo(b.dataset.p); $('mp-de').value = de; $('mp-ate').value = ate; marcarAtalho(); carregarMov();
};
for (const id of ['mp-de', 'mp-ate']) $(id).addEventListener('change', marcarAtalho);
$('mp-tipos').onclick = e => {
  const b = e.target.closest('button[data-k]'); if (!b) return;
  b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
  LS.set('mvTipos', tiposMarcados());
  // contagem vem do servidor só quando pedida; os outros tipos já estão na resposta
  if (MV && b.dataset.k === 'contagem' && b.getAttribute('aria-pressed') === 'true') carregarMov(); else if (MV) desenharMov();
};
$('mp-concl').onchange = () => { if (MV) carregarMov(); };
$('mp-ir').onclick = carregarMov;
$('mp-ordem').onchange = () => { if (MV) desenharMov(); };
aoDigitar($('mp-busca'), () => { if (MV) desenharMov(); });
$('mp-lista').onclick = e => { const b = e.target.closest('button[data-mvp]'); if (!b) return; MV_ABERTO = MV_ABERTO === b.dataset.mvp ? '' : b.dataset.mvp; desenharMov(); };
$('mp-baixar').onclick = baixarMov;

/* ---------- transferências pendentes em lote ----------
   Em aberto e finalizadas parcialmente, agrupadas por trajeto. Marcar várias do mesmo trajeto e baixar um txt só,
   com tudo somado por produto, e (gestão) aprovar todas de uma vez. Um trajeto por vez, porque o Cloudfy importa
   uma origem e um destino por arquivo. */
let TL = null, TL_SEL = new Set(), TL_TJ = '';
async function prepTransfLote() {
  TL_SEL = new Set(); TL_TJ = ''; desenharTl();
  $('tl-lista').innerHTML = '<ul class="lista-linhas">' + esqueleto(4) + '</ul>';
  try { const j = await api('historico'); TL = j.sessoes.filter(s => tipoInfo(s.tipo).tr && (s.status === 'aberta' || s.status === 'finalizada')); }
  catch (e) { $('tl-lista').innerHTML = ''; toast(e.message, { tipo: 'erro' }); return; }
  desenharTl();
}
const chaveTj = s => { const i = tipoInfo(s.tipo); return i.de + '>' + i.para; };
function desenharTl() {
  const n = TL_SEL.size, adm = pode('gestao');
  $('tl-rodape').hidden = !n;
  $('tl-txt').textContent = n ? 'Baixar txt (' + n + ')' : 'Baixar txt';
  $('tl-aprovar').hidden = !adm; $('tl-aprovar').textContent = n ? 'Aprovar ' + n : 'Aprovar';
  if (!TL) return;
  if (!TL.length) { $('tl-lista').innerHTML = '<div class="vazio-aba"><strong>Nenhuma transferência pendente</strong><span>Em aberto ou aguardando aprovação aparecem aqui.</span></div>'; return; }
  const grupos = {};
  for (const s of TL) (grupos[chaveTj(s)] = grupos[chaveTj(s)] || []).push(s);
  $('tl-lista').innerHTML = Object.keys(grupos).sort().map(k => {
    const ss = grupos[k].sort((a, b) => (a.data || '').localeCompare(b.data || '') || (a.lote || 1) - (b.lote || 1)), [de, para] = k.split('>');
    const todas = ss.every(s => TL_SEL.has(s.id));
    return `<div class="tl-grupo"><div class="tl-cab"><h2 class="sec">${esc(nomeLocal(de))} → ${esc(nomeLocal(para))}</h2><button class="link-btn" type="button" data-tl-todas="${esc(k)}">${todas ? 'Desmarcar' : 'Marcar todas'}</button></div><ul class="lista-linhas">`
      + ss.map(s => `<li><label class="tl-item${TL_SEL.has(s.id) ? ' sel' : ''}"><input type="checkbox" data-tl="${esc(s.id)}"${TL_SEL.has(s.id) ? ' checked' : ''}><span class="txt"><strong>${esc(s.nome || 'Lote ' + (s.lote || 1))} · ${dataBR(s.data)}</strong><small><span class="${ST[s.status][1]}">${ST[s.status][0]}</span> · aberta por ${esc(s.abertaPor)}${s.finalizadaPor ? ' · finalizada por ' + esc(s.finalizadaPor) : ''}</small></span></label></li>`).join('')
      + '</ul></div>';
  }).join('');
}
function marcarTl(ids, k, on) {
  // outro trajeto: a seleção anterior sai
  if (on && TL_TJ && TL_TJ !== k && TL_SEL.size) { TL_SEL.clear(); toast('Um trajeto por vez: o Cloudfy importa uma origem e um destino por arquivo.'); }
  for (const id of ids) on ? TL_SEL.add(id) : TL_SEL.delete(id);
  TL_TJ = TL_SEL.size ? k : '';
  desenharTl();
}
$('tl-lista').onclick = e => {
  const t = e.target.closest('[data-tl-todas]');
  if (t) { const k = t.dataset.tlTodas, ids = TL.filter(s => chaveTj(s) === k).map(s => s.id); marcarTl(ids, k, !ids.every(id => TL_SEL.has(id))); return; }
};
$('tl-lista').onchange = e => {
  const c = e.target.closest('input[data-tl]'); if (!c) return;
  const s = TL.find(x => x.id === c.dataset.tl); if (s) marcarTl([s.id], chaveTj(s), c.checked);
};
$('tl-txt').onclick = async () => {
  const ids = [...TL_SEL]; if (!ids.length) return;
  try {
    const j = await api('exportarVarias', { ids });
    if (!j.texto) throw new Error('Nada para exportar: nenhum produto lido dos grupos controlados.');
    const abertas = TL.filter(s => TL_SEL.has(s.id) && s.status === 'aberta').length;
    const nome = (UNI_ID !== 'francinete' ? UNI_ID + '_' : '') + `transferencia_${j.de}_${j.para}_${ids.length}somadas_${isoLocal(new Date())}.txt`;
    avisoTxt(nome, j.texto, abertas ? (abertas === 1 ? 'Uma está em aberto' : abertas + ' estão em aberto') + ': o arquivo tem o que foi lido até agora.' : '');
  } catch (e) { toast(e.message, { tipo: 'erro' }); }
};
$('tl-aprovar').onclick = async () => {
  const ids = [...TL_SEL]; if (!ids.length) return;
  const abertas = TL.filter(s => TL_SEL.has(s.id) && s.status === 'aberta').length;
  const sim = await dialogo({
    titulo: 'Aprovar ' + ids.length + (ids.length === 1 ? ' transferência?' : ' transferências?'),
    texto: abertas ? 'As em aberto são finalizadas agora. Leitura que ainda esteja só no celular de alguém fica de fora.' : 'Ficam totalmente finalizadas.',
    ok: 'Aprovar'
  });
  if (!sim) return;
  try {
    const j = await api('aprovarVarias', { ids });
    toast(j.aprovadas === 1 ? '1 transferência aprovada.' : j.aprovadas + ' transferências aprovadas.', { tipo: 'ok' });
    prepTransfLote(); if (typeof atualizarInicio === 'function') atualizarInicio();
  } catch (e) { toast(e.message, { tipo: 'erro' }); }
};
