/* Ethos Controle · Cozinha: requisição de insumos pela lista (Micale e outros restaurantes).
   Quem pede escolhe por categoria, com mais e menos; o estoque confere item a item e informa a quantidade liberada;
   o txt do Cloudfy sai pela quantidade liberada e marca a requisição como lançada. */
'use strict';

let INS = LS.get('ins', []), RCZ = LS.get('rcz', []), RZ_ID = LS.get('rzId', ''), RZ = null;
// destino da requisição: os locais da unidade que recebem a transferência do primeiro (no Micale, da Central)
const SETORES = () => UNI.locais.slice(1).map(l => l.nome);
let RN = LS.get('rnRasc', {}), RN_CAT = '', RN_SETOR = LS.get('rnSetor', '');
let RS_F = LS.get('rsF', 'separar'), RS_LISTA = null, RS_SEL = new Set(), INS_ALVO = null;

const RZST = { enviada: ['Enviada', 'st-aberta'], em_separacao: ['Em separação', 'st-parcial'], atendida: ['Atendida', 'st-roxo'], lancada: ['No Cloudfy', 'st-total'], cancelada: ['Cancelada', 'st-cancelada'], excluida: ['Excluída', 'st-cancelada'] };
const parcial = q => (q.status === 'atendida' || q.status === 'lancada') && q.itens.some(i => Number(i.l) < Number(i.q));
const rzPill = q => { const x = RZST[q.status] || [q.status, '']; return `<span class="st ${x[1]}">${x[0]}${parcial(q) && q.status === 'atendida' ? ' em parte' : ''}</span>`; };
const qtdBR = fq;
const lerQtd = t => { const s = String(t == null ? '' : t).trim().replace(',', '.'); if (s === '') return null; const n = Number(s); return isFinite(n) && n >= 0 ? Math.round(n * 1000) / 1000 : NaN; };
const horaBR = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
const porIns = () => { const m = {}; for (const x of INS) m[x.c] = x; return m; };
const abrirRz = id => { RZ_ID = id; RZ_REC = false; LS.set('rzId', id); location.hash = '#rcz'; };
const guardarRcz = q => { const k = RCZ.findIndex(x => x.id === q.id); if (k >= 0) RCZ[k] = q; else RCZ.unshift(q); LS.set('rcz', RCZ); };

/* ---------- início da cozinha ---------- */
function tarefasCozinha() {
  const ts = [], separar = RCZ.filter(q => q.status === 'enviada' || q.status === 'em_separacao'), lancar = RCZ.filter(q => q.status === 'atendida');
  if (pode('separar') && separar.length) ts.push([separar.length === 1 ? 'rz:' + separar[0].id : 'rs:separar', '#i-pedido', separar.length === 1 ? '1 requisição para separar' : separar.length + ' requisições para separar', 'Confira e informe o que foi liberado', separar.length]);
  if (pode('lancar') && lancar.length) ts.push(['rs:lancar', '#i-arquivo', lancar.length === 1 ? '1 requisição para lançar no Cloudfy' : lancar.length + ' requisições para lançar no Cloudfy', 'Gere o txt com as quantidades liberadas', lancar.length]);
  if (!INS.length && pode('produtos')) ts.push(['insumos', '#i-caixa', 'Cadastre os insumos', 'Envie a lista com os códigos do Cloudfy', 0]);
  return ts;
}
function desenharInicioCozinha() {
  $('req-bloco').hidden = true;
  // quem pede vê as próprias dos últimos dias; o estoque e a gestão veem as abertas
  const semana = Date.now() - 7 * 864e5;
  const minhas = !pode('separar') && !pode('lancar');
  const vis = minhas ? RCZ.filter(q => q.criadaPor === AUTH.nome && q.status !== 'cancelada' && Date.parse(q.criadaEm) > semana)
    : RCZ.filter(q => q.status === 'enviada' || q.status === 'em_separacao' || q.status === 'atendida');
  $('rcz-bloco-tit').textContent = minhas ? 'Suas requisições' : 'Requisições abertas';
  $('rcz-bloco').hidden = !vis.length;
  $('rcz-lista').innerHTML = vis.slice(0, 20).map(q => linhaRz(q)).join('');
  $('g-ins').textContent = INS.length ? INS.length + ' insumos' + (INS.some(x => !x.ativo) ? ' · ' + INS.filter(x => !x.ativo).length + ' fora da lista' : '') : '';
}
function linhaRz(q, sel) {
  const n = q.itens.length;
  return `<li${sel !== undefined ? ' class="com-sel"' : ''}>${sel !== undefined ? `<label class="sel"><input type="checkbox" data-sel="${esc(q.id)}"${sel ? ' checked' : ''} aria-label="Incluir requisição ${q.numero}"></label>` : ''}<button data-rz="${esc(q.id)}"><svg class="ic"><use href="#i-pedido"/></svg><span class="txt"><strong>Requisição ${q.numero}${q.setor ? ' · ' + esc(q.setor) : ''}</strong><small>${n} ${n === 1 ? 'insumo' : 'insumos'} · ${esc(q.criadaPor)} · ${esc(horaBR(q.criadaEm))}${q.separadaPor && q.status !== 'enviada' ? ' · estoque: ' + esc(q.separadaPor) : ''}${q.recebidaEm ? ' · recebida' + ((q.recebimento || {}).divergentes ? ' com diferença' : '') : ''}</small>${rzPill(q)}</span><svg class="seta"><use href="#i-seta"/></svg></button></li>`;
}
$('rcz-lista').onclick = e => { const b = e.target.closest('button[data-rz]'); if (b) abrirRz(b.dataset.rz); };
$('tarefas').addEventListener('click', e => {
  const b = e.target.closest('button[data-ir]'); if (!b) return;
  const ir = b.dataset.ir;
  if (!/^(rz:|rs:|insumos$)/.test(ir)) return;
  e.stopImmediatePropagation();
  if (ir.indexOf('rz:') === 0) abrirRz(ir.slice(3));
  else if (ir.indexOf('rs:') === 0) { RS_F = ir.slice(3); LS.set('rsF', RS_F); location.hash = '#rczs'; }
  else location.hash = '#' + ir;
}, true);

/* ---------- nova requisição ---------- */
function prepRczNova() {
  $('rn-msg').textContent = ''; $('rn-busca').value = '';
  const st = SETORES(); if (!st.includes(RN_SETOR)) RN_SETOR = st[0] || '';
  $('rn-setor').hidden = !st.length; $('rn-setor-rot').hidden = !st.length;
  $('rn-setor').className = 'modos ' + (['', 'um', 'dois', 'tres', 'quatro', 'cinco'][st.length] || 'cinco');
  $('rn-setor').innerHTML = st.map(s => `<button data-s="${esc(s)}" role="tab" aria-selected="${s === RN_SETOR}">${esc(s.replace(/^Cozinha de /, ''))}</button>`).join('');
  $('rn-sub').textContent = 'Insumos de ' + (UNI.locais[0] || { nome: 'estoque' }).nome;
  const ult = RCZ.find(q => q.criadaPor === AUTH.nome && q.status !== 'cancelada');
  $('rn-repetir').hidden = !ult; $('rn-repetir').dataset.id = ult ? ult.id : '';
  if (ult) $('rn-repetir').textContent = `Repetir a última requisição (nº ${ult.numero}, ${ult.itens.length} ${ult.itens.length === 1 ? 'insumo' : 'insumos'})`;
  if (!INS.length && !CARREGADO) { $('rn-cats').innerHTML = ''; $('rn-lista').innerHTML = '<ul class="lista-linhas">' + esqueleto(6) + '</ul>'; desenharRnTotal(); return; }
  if (!INS.length) { $('rn-cats').innerHTML = ''; $('rn-lista').innerHTML = '<div class="vazio-aba"><strong>Nenhum insumo cadastrado</strong><span>Peça ao administrador para enviar a lista de insumos.</span></div>'; desenharRnTotal(); return; }
  desenharRn();
}
function desenharRn() {
  const cats = [...new Set(INS.map(x => x.cat))].sort((a, b) => a.localeCompare(b, 'pt'));
  if (RN_CAT && !cats.includes(RN_CAT)) RN_CAT = '';
  const noCarrinho = c => INS.filter(x => x.cat === c && RN[x.c] > 0).length;
  const buscando = !!$('rn-busca').value.trim();
  $('rn-cats').innerHTML = ['', ...cats].map(c => `<button data-cat="${esc(c)}" role="tab" aria-selected="${!buscando && c === RN_CAT}">${esc(c || 'Todas')}${c && noCarrinho(c) ? `<b>${noCarrinho(c)}</b>` : ''}</button>`).join('');
  const termos = termosBusca($('rn-busca').value);
  // o nome do Cloudfy também conta: tornedor acha a porção cujo nome no Cloudfy tem TORNEDOR
  const vis = INS.filter(x => (termos.length || !RN_CAT || x.cat === RN_CAT) && (!termos.length || termos.length === 1 && x.c === termos[0] || casaBusca(x.n + ' ' + (porCod[x.c] ? porCod[x.c].n : ''), termos)));
  if (!vis.length) { $('rn-lista').innerHTML = '<div class="vazio-aba"><strong>Nada encontrado</strong><span>Tente outro nome ou escolha Todas.</span></div>'; desenharRnTotal(); return; }
  const grupos = {}; for (const x of vis) (grupos[x.cat] = grupos[x.cat] || []).push(x);
  $('rn-lista').innerHTML = Object.keys(grupos).sort((a, b) => a.localeCompare(b, 'pt')).map(c => `<h3 class="dia">${esc(c)}</h3><ul class="lista-linhas rn-itens">${grupos[c].sort(ordemCf).map(linhaRn).join('')}</ul>`).join('');
  desenharRnTotal();
}
// foto do insumo (miniatura do catálogo do OlaClick); sem foto, a inicial no lugar
const FOTO_BASE = 'https://assets.olaclick.app/companies/products/images/150/';
const fotoIns = c => { const x = INS.find(i => i.c === c); return x && x.ft ? (x.ft.indexOf('data:') === 0 ? x.ft : FOTO_BASE + x.ft) : ''; };
const iniIns = n => `<span class="ins-foto ins-ini" aria-hidden="true">${esc(String(n || '?').charAt(0).toUpperCase())}</span>`;
const miniIns = (c, n) => { const u = fotoIns(c); return u ? `<img class="ins-foto" src="${esc(u)}" alt="" loading="lazy" decoding="async" data-n="${esc(n || '')}">` : iniIns(n); };
// foto que não carrega (sem internet ou removida do OlaClick) vira a inicial
document.addEventListener('error', e => { const t = e.target; if (t && t.classList && t.classList.contains('ins-foto') && t.tagName === 'IMG') t.outerHTML = iniIns(t.dataset.n); }, true);
/* nome que aparece: o do cadastro do Cloudfy, com o código, porque é o que vai para o txt. O nome dado na requisição
   vira apelido: aparece ao lado quando é diferente e continua valendo na busca (sururu acha P. SURURU 100G).
   Produto sem controle de estoque (fora do txt) ganha a marca "sem controle". */
const nomeCf = (c, n) => (porCod[c] && porCod[c].n) || n || 'Código ' + c;
const apelidoIns = (c, n) => { const cf = porCod[c] && porCod[c].n; return cf && n && normBusca(n) !== normBusca(cf) ? n : ''; };
const tagCtl = c => porCod[c] && porCod[c].x ? ' <span class="tag-sc" data-dica="Estoque sem controle: não vai para o txt do Cloudfy">sem controle</span>' : '';
const subIns = (c, n, ...extra) => [`Cód. ${esc(c)}`, esc(apelidoIns(c, n)), ...extra].filter(Boolean).join(' · ') + tagCtl(c);
const ordemCf = (a, b) => nomeCf(a.c, a.n).localeCompare(nomeCf(b.c, b.n), 'pt');
function linhaRn(x) {
  const q = RN[x.c] || 0;
  return `<li class="rn-item${q > 0 ? ' tem' : ''}" data-c="${esc(x.c)}">${miniIns(x.c, x.n)}<div class="rn-nome"><strong>${esc(nomeCf(x.c, x.n))}</strong><small>${subIns(x.c, x.n, esc(x.u || 'unidade'))}</small></div><div class="passo"><button class="menos" data-d="-1" aria-label="Menos ${esc(nomeCf(x.c, x.n))}"${q > 0 ? '' : ' disabled'}>−</button><input class="rn-q" inputmode="decimal" value="${q > 0 ? qtdBR(q) : ''}" placeholder="0" aria-label="Quantidade de ${esc(x.n)}"><button class="mais" data-d="1" aria-label="Mais ${esc(x.n)}">+</button></div></li>`;
}
function desenharRnTotal() {
  LS.set('rnRasc', RN);
  const n = Object.keys(RN).filter(c => RN[c] > 0).length;
  $('rn-carrinho').disabled = !n;
  $('rn-carrinho').textContent = n ? `Revisar e enviar · ${n} ${n === 1 ? 'insumo' : 'insumos'}` : 'Escolha os insumos';
}
function mudarRn(c, q, li) {
  if (q > 0) RN[c] = q; else delete RN[c];
  if (li) { li.classList.toggle('tem', q > 0); li.querySelector('.menos').disabled = !(q > 0); }
  desenharRnTotal();
  const cat = (porIns()[c] || {}).cat, b = [...$('rn-cats').children].find(x => x.dataset.cat === cat);
  if (b) { const k = INS.filter(x => x.cat === cat && RN[x.c] > 0).length; let s = b.querySelector('b'); if (k) { if (!s) { s = document.createElement('b'); b.appendChild(s); } if (s.textContent !== String(k)) { s.textContent = k; s.classList.remove('salta'); s.offsetWidth; s.classList.add('salta'); } } else if (s) s.remove(); }
}
$('rn-lista').addEventListener('click', e => {
  const b = e.target.closest('button[data-d]'); if (!b) return;
  const li = b.closest('li'), c = li.dataset.c, i = li.querySelector('.rn-q');
  const q = Math.max(0, Math.round(((RN[c] || 0) + Number(b.dataset.d)) * 1000) / 1000);
  i.value = q > 0 ? qtdBR(q) : ''; mudarRn(c, q, li);
});
$('rn-lista').addEventListener('input', e => {
  const i = e.target.closest('.rn-q'); if (!i) return;
  i.value = i.value.replace(/[^\d,.]/g, '').slice(0, 8);
  const q = lerQtd(i.value), li = i.closest('li');
  mudarRn(li.dataset.c, q > 0 ? q : 0, li);
});
$('rn-lista').addEventListener('focusin', e => { const i = e.target.closest('.rn-q'); if (i) setTimeout(() => i.select(), 0); });
$('rn-lista').addEventListener('keydown', e => { const i = e.target.closest('.rn-q'); if (i && e.key === 'Enter') { e.preventDefault(); i.blur(); } });
$('rn-cats').onclick = e => { const b = e.target.closest('button[data-cat]'); if (!b) return; RN_CAT = b.dataset.cat; $('rn-busca').value = ''; desenharRn(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
aoDigitar($('rn-busca'), desenharRn);
$('rn-setor').onclick = e => { const b = e.target.closest('button[data-s]'); if (!b) return; RN_SETOR = b.dataset.s; LS.set('rnSetor', RN_SETOR); for (const x of $('rn-setor').children) x.setAttribute('aria-selected', x === b); };
$('rn-repetir').onclick = () => {
  const q = RCZ.find(x => x.id === $('rn-repetir').dataset.id); if (!q) return;
  repetirRz(q); desenharRn();
};
function repetirRz(q) {
  const cad = porIns(); let fora = 0; RN = {};
  for (const i of q.itens) { if (cad[i.c]) RN[i.c] = Number(i.q); else fora++; }
  if (SETORES().includes(q.setor)) { RN_SETOR = q.setor; LS.set('rnSetor', RN_SETOR); }
  LS.set('rnRasc', RN);
  toast(`Itens da requisição ${q.numero} carregados.${fora ? ' ' + fora + ' não estão mais na lista.' : ''} Ajuste e envie.`, 4500);
}

/* carrinho */
$('rn-carrinho').onclick = () => { desenharCarrinho(); $('rcar-msg').textContent = ''; abrirFolha('rcar'); };
function desenharCarrinho() {
  const cad = porIns(), itens = Object.keys(RN).filter(c => RN[c] > 0 && cad[c]).map(c => cad[c]).sort((a, b) => a.cat.localeCompare(b.cat, 'pt') || ordemCf(a, b));
  $('rcar-sub').textContent = `${RN_SETOR} · ${itens.length} ${itens.length === 1 ? 'insumo' : 'insumos'}`;
  $('rcar-itens').innerHTML = itens.map(x => `<li><div class="linha-info"><span class="txt"><strong>${esc(nomeCf(x.c, x.n))}</strong><small>${subIns(x.c, x.n, esc(x.cat))}</small></span><b class="rcar-q">${qtdBR(RN[x.c])} ${esc(x.u)}</b><button class="ic-btn" data-tirar="${esc(x.c)}" aria-label="Tirar ${esc(nomeCf(x.c, x.n))}"><svg><use href="#i-x"/></svg></button></div></li>`).join('');
  $('rcar-enviar').disabled = !itens.length;
}
$('rcar-itens').onclick = e => {
  const b = e.target.closest('[data-tirar]'); if (!b) return; const c = b.dataset.tirar, q = RN[c], nome = (porIns()[c] || {}).n || c;
  delete RN[c]; desenharCarrinho(); desenharRn();
  toast(nome + ' saiu da requisição.', { acao: { texto: 'Desfazer', fn: () => { RN[c] = q; desenharCarrinho(); desenharRn(); } } });
};
$('rcar-fechar').onclick = () => fecharFolha('rcar');
$('rcar').onclick = e => { if (e.target === $('rcar')) fecharFolha('rcar'); };
$('rcar-enviar').onclick = async () => {
  const itens = Object.keys(RN).filter(c => RN[c] > 0).map(c => ({ c, q: RN[c] }));
  ocupado($('rcar-enviar'), true); $('rcar-msg').textContent = '';
  try {
    const j = await api('rczCriar', { itens, obs: $('rcar-obs').value.trim(), setor: RN_SETOR });
    RN = {}; LS.set('rnRasc', RN); $('rcar-obs').value = '';
    guardarRcz(j.requisicao); fecharFolha('rcar');
    toast(`Requisição ${j.requisicao.numero} enviada ao estoque.`);
    abrirRz(j.requisicao.id);
  } catch (err) { $('rcar-msg').textContent = err.message; }
  ocupado($('rcar-enviar'), false);
};

/* ---------- requisição: acompanhar, separar, lançar ---------- */
const chaveLib = id => 'rzLib_' + id;
async function prepRcz() {
  RZ = RCZ.find(q => q.id === RZ_ID) || RZ;
  if (RZ && RZ.id === RZ_ID) desenharRz(); else { $('rz-itens').innerHTML = esqueleto(4); $('rz-rodape').hidden = true; }
  try { const j = await api('rczObter', { req: RZ_ID }, !!RZ); RZ = j.requisicao; guardarRcz(RZ); if (TELA === 'rcz') desenharRz(); }
  catch (e) { $('rz-msg').textContent = e.message; }
}
let RZ_REC = false; // tela em modo de confirmar recebimento
const podeReceber = q => (q.status === 'atendida' || q.status === 'lancada') && !q.recebidaEm && (pode('requisitar') || pode('gestao'));
const separando = q => pode('separar') && (q.status === 'enviada' || q.status === 'em_separacao');
function desenharRz() {
  const q = RZ; $('rz-msg').textContent = '';
  $('rz-tit').textContent = 'Requisição ' + q.numero; $('rz-sub').textContent = [q.setor, q.criadaPor].filter(Boolean).join(' · ');
  const ordem = ['enviada', 'em_separacao', 'atendida', 'lancada'], k = ordem.indexOf(q.status);
  for (const li of $('rz-etapas').children) { const i = ordem.indexOf(li.dataset.st); li.className = k < 0 ? '' : i < k || (i === k && q.status === 'lancada') ? 'feita' : i === k ? 'atual' : ''; }
  $('rz-etapas').hidden = q.status === 'cancelada';
  const info = [`Pedida por ${q.criadaPor} em ${horaBR(q.criadaEm)}.`];
  if (q.separadaPor) info.push(`${q.status === 'em_separacao' ? 'Separando' : 'Separada por'}: ${q.separadaPor}.`);
  if (q.atendidaEm && (q.status === 'atendida' || q.status === 'lancada')) info.push(`Atendida em ${horaBR(q.atendidaEm)}${parcial(q) ? ', com itens a menos' : ''}.`);
  if (q.status === 'lancada') info.push(`Lançada no Cloudfy por ${q.lancadaPor} em ${horaBR(q.lancadaEm)}.`);
  if (q.status === 'cancelada') info.push(`Cancelada por ${q.canceladaPor}.`);
  if (q.recebidaEm) { const dv = (q.recebimento || {}).divergentes || 0; info.push(`Recebida por ${q.recebidaPor} em ${horaBR(q.recebidaEm)}${dv ? `, com diferença em ${dv} ${dv === 1 ? 'item' : 'itens'}` : ', tudo certo'}.`); }
  if (q.recebimento && q.recebimento.obs) info.push('Recebimento: ' + q.recebimento.obs);
  if (!podeReceber(q)) RZ_REC = false;
  $('rz-info').textContent = info.join(' ');
  $('rz-obs').textContent = q.obs ? 'Observação: ' + q.obs : '';
  const sep = separando(q), lib = LS.get(chaveLib(q.id), {});
  const atendida = q.status === 'atendida' || q.status === 'lancada';
  const recs = {}; for (const x of ((q.recebimento || {}).itens || [])) recs[x.c] = x;
  $('rz-cab').textContent = sep ? 'Conferência' : RZ_REC ? 'O que chegou' : 'Itens';
  $('rz-tudo').hidden = !sep || q.status !== 'em_separacao';
  $('rz-itens').innerHTML = q.itens.map(i => {
    const ped = `${qtdBR(i.q)} ${esc(i.u)}`;
    if (sep && q.status === 'em_separacao') {
      const v = lib[i.c] || {}, l = lerQtd(v.l), menos = l !== null && l < i.q;
      return `<li class="rz-item" data-c="${esc(i.c)}"><div class="rz-linha"><span class="txt"><strong>${esc(nomeCf(i.c, i.n))}</strong><small>${subIns(i.c, i.n, `pediu <b>${ped}</b>`)}</small></span><input class="rz-l" inputmode="decimal" value="${esc(v.l || '')}" placeholder="—" aria-label="Quantidade liberada de ${esc(nomeCf(i.c, i.n))}"></div><input class="rz-m" placeholder="Motivo de liberar menos (ex.: acabou no estoque)" value="${esc(v.m || '')}"${menos ? '' : ' hidden'} aria-label="Motivo em ${esc(nomeCf(i.c, i.n))}"></li>`;
    }
    const l = Number(i.l), menos = atendida && l < i.q;
    if (RZ_REC) return `<li class="rz-item" data-c="${esc(i.c)}"><div class="rz-linha"><span class="txt"><strong>${esc(nomeCf(i.c, i.n))}</strong><small>${subIns(i.c, i.n, `liberado <b>${qtdBR(l)} ${esc(i.u)}</b>`)}</small></span><input class="rz-r" inputmode="decimal" value="${esc(qtdBR(l))}" aria-label="Recebido de ${esc(nomeCf(i.c, i.n))}"></div></li>`;
    const rc = recs[i.c], dif = rc && rc.d ? `<small class="rz-dif">chegou ${qtdBR(rc.r)} ${esc(i.u)} (${rc.d > 0 ? '+' : ''}${qtdBR(rc.d)})</small>` : '';
    return `<li><div class="linha-info">${miniIns(i.c, i.n)}<span class="txt"><strong>${esc(nomeCf(i.c, i.n))}</strong><small>${subIns(i.c, i.n, (atendida ? (i.x ? 'incluído na separação' : `pediu ${ped}${menos && i.m ? ' · ' + esc(i.m) : ''}`) : esc(i.cat || '')) + (i.f && (atendida ? l : i.q) ? ' · ' + fq((atendida ? l : i.q) * i.f) + ' no Cloudfy' : ''))}</small>${dif}</span><b class="rz-q${menos ? ' menos' : ''}">${atendida ? qtdBR(l) + ' ' + esc(i.u) : ped}</b></div></li>`;
  }).join('') + (sep && q.status === 'em_separacao' ? extrasRz(q, lib).map(x => {
    const v = lib[x.c] || {};
    return `<li class="rz-item rz-extra" data-c="${esc(x.c)}"><div class="rz-linha"><span class="txt"><strong>${esc(nomeCf(x.c, x.n))}</strong><small>${subIns(x.c, x.n, 'incluído na separação', esc(x.u || 'UN'))}</small></span><input class="rz-l" inputmode="decimal" value="${esc(v.l || '')}" placeholder="—" aria-label="Quantidade de ${esc(nomeCf(x.c, x.n))}"><button class="linha-mais" type="button" data-rz-tirar="${esc(x.c)}" aria-label="Tirar ${esc(nomeCf(x.c, x.n))}" data-dica="Tirar da separação"><svg><use href="#i-lixo"/></svg></button></div></li>`;
  }).join('') : '');
  $('rz-add').hidden = !(sep && q.status === 'em_separacao');
  // ações
  const ac = $('rz-acao'), ac2 = $('rz-acao2'); ac2.hidden = true; ac.hidden = false; ac2.className = 'btn';
  let tem = true;
  if (RZ_REC) { ac.textContent = 'Confirmar recebimento'; ac.dataset.a = 'receber'; ac2.hidden = false; ac2.textContent = 'Voltar'; ac2.dataset.a = 'voltar'; }
  else if (sep && q.status === 'enviada') { ac.textContent = 'Começar separação'; ac.dataset.a = 'iniciar'; }
  else if (sep) { ac.textContent = 'Concluir separação'; ac.dataset.a = 'atender'; }
  else if (q.status === 'atendida' && pode('lancar')) { ac.textContent = 'Gerar txt e marcar como lançada'; ac.dataset.a = 'lancar'; }
  else if (q.status === 'lancada' && pode('lancar')) { ac.textContent = 'Baixar o txt de novo'; ac.dataset.a = 'txt'; }
  else if (pode('requisitar') && q.status !== 'enviada') { ac.textContent = 'Repetir este pedido'; ac.dataset.a = 'repetir'; }
  else { ac.hidden = true; tem = false; }
  // recebimento pelo setor: opcional, aparece como segunda ação e não trava o txt nem o lançamento
  if (!RZ_REC && podeReceber(q)) { ac2.hidden = false; ac2.textContent = 'Confirmar recebimento'; ac2.className = 'btn'; ac2.dataset.a = 'conferir'; tem = true; }
  if (q.status === 'enviada' && q.criadaPor === AUTH.nome && !pode('gestao')) { ac2.hidden = false; ac2.textContent = 'Cancelar requisição'; ac2.className = 'btn perigo'; ac2.dataset.a = 'cancelar'; tem = true; }
  $('rz-rodape').hidden = !tem;
  $('rz-ger').hidden = !pode('gestao');
  // txt em qualquer situação para gestão e estoque (o rodapé já oferece quando está atendida ou lançada)
  $('rz-txt').hidden = !pode('lancar') || q.status === 'excluida' || ac.dataset.a === 'lancar' || ac.dataset.a === 'txt';
  validarRz();
}
function validarRz() {
  if (!RZ || $('rz-acao').dataset.a !== 'atender') return;
  const lib = LS.get(chaveLib(RZ.id), {});
  const falta = RZ.itens.filter(i => lerQtd((lib[i.c] || {}).l) === null).length + extrasRz(RZ, lib).filter(x => !(lerQtd((lib[x.c] || {}).l) > 0)).length;
  $('rz-acao').textContent = falta ? `Concluir separação · faltam ${falta}` : 'Concluir separação';
}
$('rz-itens').addEventListener('input', e => {
  if (e.target.classList.contains('rz-r')) { e.target.value = e.target.value.replace(/[^\d,.]/g, '').slice(0, 8); return; }
  const li = e.target.closest('.rz-item'); if (!li) return;
  const lib = LS.get(chaveLib(RZ.id), {}), c = li.dataset.c, v = lib[c] = lib[c] || {};
  if (e.target.classList.contains('rz-l')) {
    e.target.value = e.target.value.replace(/[^\d,.]/g, '').slice(0, 8); v.l = e.target.value;
    const i = RZ.itens.find(x => x.c === c), l = lerQtd(v.l), m = li.querySelector('.rz-m');
    if (i && m) m.hidden = !(l !== null && l < i.q);
  } else v.m = e.target.value;
  LS.set(chaveLib(RZ.id), lib); validarRz();
});
$('rz-itens').addEventListener('keydown', e => {
  const i = e.target.closest('.rz-l'); if (!i || e.key !== 'Enter') return; e.preventDefault();
  const m = i.closest('li').querySelector('.rz-m');
  if (m && !m.hidden && !m.value) { m.focus(); return; }
  const todos = [...document.querySelectorAll('#rz-itens .rz-l')], k = todos.indexOf(i);
  if (todos[k + 1]) todos[k + 1].focus(); else i.blur();
});
$('rz-tudo').onclick = () => {
  const lib = LS.get(chaveLib(RZ.id), {});
  for (const i of RZ.itens) { const v = lib[i.c] = lib[i.c] || {}; if (lerQtd(v.l) === null) v.l = qtdBR(i.q); }
  LS.set(chaveLib(RZ.id), lib); desenharRz();
};
async function lancarTxt(ids, nome) {
  const j = await api('rczLancar', { ids });
  for (const q of j.requisicoes) guardarRcz(q);
  // só itens de grupos controlados vão para o Cloudfy; sem nenhum, marca como lançada e não baixa arquivo
  if (!j.txt) { toast('Nenhum item desta requisição é controlado no Cloudfy. Marcada como lançada, sem arquivo.', { tipo: 'aviso', ms: 6000 }); return j; }
  baixarTxt(nome, j.txt);
  return j;
}
const slugSetor = s => normBusca(s || 'sem destino').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const arqRz = q => `requisicao_${UNI_ID}_${q.numero}_${slugSetor(q.setor)}_${isoLocal(q.criadaEm)}.txt`;
$('rz-acao').onclick = async () => {
  const a = $('rz-acao').dataset.a, q = RZ, btn = $('rz-acao');
  $('rz-msg').textContent = '';
  if (a === 'repetir') { repetirRz(q); location.hash = '#rcz-nova'; return; }
  ocupado(btn, true);
  try {
    if (a === 'iniciar') { RZ = (await api('rczIniciar', { req: q.id })).requisicao; guardarRcz(RZ); }
    else if (a === 'atender') {
      const lib = LS.get(chaveLib(q.id), {}), itens = [];
      for (const i of q.itens) {
        const v = lib[i.c] || {}, l = lerQtd(v.l);
        if (l === null || isNaN(l)) throw new Error('Informe a quantidade liberada de ' + nomeCf(i.c, i.n) + '. Zero quando não houver.');
        if (l < i.q && !String(v.m || '').trim()) throw new Error('Diga o motivo de liberar menos em ' + nomeCf(i.c, i.n) + '.');
        itens.push({ c: i.c, l, m: v.m || '' });
      }
      for (const x of extrasRz(q, lib)) {
        const l = lerQtd((lib[x.c] || {}).l);
        if (!(l > 0)) throw new Error('Informe a quantidade de ' + nomeCf(x.c, x.n) + ', incluído na separação, ou tire o item.');
        itens.push({ c: x.c, l, m: '' });
      }
      RZ = (await api('rczAtender', { req: q.id, itens })).requisicao; guardarRcz(RZ); LS.del(chaveLib(q.id));
      toast(`Requisição ${RZ.numero} atendida.`);
    } else if (a === 'receber') {
      const itens = [...document.querySelectorAll('#rz-itens .rz-item')].map(li => ({ c: li.dataset.c, r: lerQtd(li.querySelector('.rz-r').value) }));
      const ruim = itens.find(x => x.r === null || isNaN(x.r)); if (ruim) throw new Error('Informe quanto chegou de ' + (q.itens.find(i => i.c === ruim.c) || {}).n + '. Zero se não chegou.');
      const dif = itens.filter(x => x.r !== Number((q.itens.find(i => i.c === x.c) || {}).l));
      let obs = '';
      if (dif.length) { obs = await dialogo({ titulo: dif.length + (dif.length === 1 ? ' item chegou diferente' : ' itens chegaram diferente'), texto: 'O estoque vai ver a diferença. Quer deixar uma observação?', campo: { dica: 'Ex.: faltou 1 garrafa', max: 300 }, ok: 'Confirmar recebimento' }); if (obs === false) { ocupado(btn, false); return; } }
      RZ = (await api('rczReceber', { req: q.id, itens, obs })).requisicao; guardarRcz(RZ); RZ_REC = false;
      toast(dif.length ? 'Recebimento confirmado, com diferença em ' + dif.length + (dif.length === 1 ? ' item.' : ' itens.') : 'Recebimento confirmado. Tudo certo.', { tipo: dif.length ? 'aviso' : 'ok' });
    } else if (a === 'lancar') { await lancarTxt([q.id], arqRz(q)); RZ = RCZ.find(x => x.id === q.id); toast('Txt baixado. Importe no Cloudfy.'); }
    else if (a === 'txt') { const t = (await api('rczTxt', { ids: [q.id] })).txt; if (!t) throw new Error('Nenhum item desta requisição vai para o Cloudfy.'); baixarTxt(arqRz(q), t); }
    desenharRz();
  } catch (err) { $('rz-msg').textContent = err.message; }
  ocupado(btn, false);
};
const AVISO_RZ = { enviada: 'Ainda não separada: o arquivo tem o que foi pedido.', em_separacao: 'Separação em andamento: o arquivo tem o que foi pedido.', cancelada: 'Requisição cancelada: importe só se tiver certeza.' };
$('rz-txt').onclick = async () => {
  const q = RZ, b = $('rz-txt'); if (!q) return; ocupado(b, true);
  try { const t = (await api('rczTxt', { ids: [q.id] })).txt; if (!t) throw new Error('Nenhum item desta requisição vai para o Cloudfy: os grupos dela não são controlados.'); avisoTxt(arqRz(q), t, AVISO_RZ[q.status]); }
  catch (e) { toast(e.message, { tipo: 'erro' }); }
  ocupado(b, false);
};
$('rz-acao2').onclick = async () => {
  const a2 = $('rz-acao2').dataset.a;
  if (a2 === 'conferir') { RZ_REC = true; desenharRz(); const f = document.querySelector('#rz-itens .rz-r'); if (f) f.select(); return; }
  if (a2 === 'voltar') { RZ_REC = false; desenharRz(); return; }
  if ($('rz-acao2').dataset.a !== 'cancelar' || !confirmarDuplo($('rz-acao2'), 'Toque de novo para cancelar')) return;
  try { RZ = (await api('rczCancelar', { req: RZ.id })).requisicao; guardarRcz(RZ); desenharRz(); toast('Requisição cancelada.'); } catch (err) { $('rz-msg').textContent = err.message; }
};
$('rz-ger').onclick = () => {
  const q = RZ, ops = [], feito = r => { RZ = r.requisicao; guardarRcz(RZ); desenharRz(); };
  if (q.status === 'atendida' || q.status === 'lancada') ops.push({ ic: '#i-voltar-c', t: 'Reabrir separação', s: 'Volta para o estoque corrigir as quantidades' + (q.status === 'lancada' ? '. O txt já importado não é desfeito no Cloudfy' : ''), confirmar: 'Toque de novo para reabrir', fn: async () => feito(await api('rczReabrir', { req: q.id })) });
  if (q.status === 'cancelada') ops.push({ ic: '#i-voltar-c', t: 'Restaurar', s: 'Volta para Enviada', fn: async () => feito(await api('rczReabrir', { req: q.id })) });
  if (q.status !== 'lancada' && q.status !== 'cancelada') ops.push({ ic: '#i-x', t: 'Cancelar', s: 'Sai das listas e do txt; dá para restaurar', perigo: true, confirmar: 'Toque de novo para cancelar', fn: async () => feito(await api('rczCancelar', { req: q.id })) });
  if (pode('requisitar')) ops.push({ ic: '#i-pedido', t: 'Repetir este pedido', s: 'Abre uma requisição nova com os mesmos itens', fn: async () => { repetirRz(q); location.hash = '#rcz-nova'; } });
  if (pode('acessos')) ops.push({ ic: '#i-lixo', t: 'Excluir', s: 'Some do app; a linha fica na planilha', perigo: true, confirmar: 'Toque de novo para excluir', fn: async () => { await api('rczExcluir', { req: q.id }); RCZ = RCZ.filter(x => x.id !== q.id); LS.set('rcz', RCZ); history.back(); } });
  abrirGer('Requisição ' + q.numero, (RZST[q.status] || [q.status])[0], ops);
};

/* ---------- lista de requisições (estoque e gestão) ---------- */
async function prepRczs() {
  desenharRczs();
  try { RS_LISTA = (await api('rczListar', { dias: Number($('rs-per').value) || 30 }, !!RS_LISTA)).requisicoes; RCZ = RS_LISTA.slice(0, 200); LS.set('rcz', RCZ); desenharRczs(); }
  catch (e) { $('rs-msg').textContent = e.message; }
}
function desenharRczs() {
  const L = RS_LISTA || RCZ;
  for (const b of $('rs-filtro').children) b.setAttribute('aria-selected', b.dataset.f === RS_F);
  const dias = Number($('rs-per').value) || 30, limite = Date.now() - dias * 864e5;
  const termos = termosBusca($('rs-busca').value);
  const casa = q => RS_F === 'separar' ? q.status === 'enviada' || q.status === 'em_separacao' : RS_F === 'lancar' ? q.status === 'atendida' : RS_F === 'lancada' ? q.status === 'lancada' : true;
  const vis = L.filter(q => casa(q) && (q.status === 'enviada' || q.status === 'em_separacao' || q.status === 'atendida' || Date.parse(q.criadaEm) > limite)
    && (!termos.length || casaBusca(['requisicao', q.numero, q.criadaPor, q.separadaPor, q.setor, ...q.itens.map(i => i.n + ' ' + nomeCf(i.c, i.n))].join(' '), termos)));
  const n = s => L.filter(q => s.includes(q.status)).length;
  $('rs-kpis').innerHTML = `<div><b>${n(['enviada', 'em_separacao'])}</b><span>a separar</span></div><div><b>${n(['atendida'])}</b><span>para lançar</span></div><div><b>${L.filter(q => q.status === 'lancada' && Date.parse(q.criadaEm) > limite).length}</b><span>no Cloudfy no período</span></div><div><b>${L.filter(q => parcial(q) && Date.parse(q.criadaEm) > limite).length}</b><span>atendidas em parte</span></div>`;
  $('rs-sub').textContent = UNI.nome;
  const comSel = RS_F === 'lancar' && pode('lancar');
  if (comSel) for (const q of vis) if (!RS_SEL.has('x' + q.id)) { RS_SEL.add(q.id); RS_SEL.add('x' + q.id); }
  if (!RS_LISTA && !RCZ.length) { $('rs-lista').innerHTML = '<ul class="lista-linhas">' + esqueleto(4) + '</ul>'; }
  else if (!vis.length) $('rs-lista').innerHTML = `<div class="vazio-aba"><strong>${RS_F === 'separar' ? 'Nada para separar' : RS_F === 'lancar' ? 'Nada para lançar' : 'Nada com esses filtros'}</strong><span>${RS_F === 'lancar' ? 'As requisições atendidas aparecem aqui até o txt ser gerado.' : 'Mude o período ou a busca.'}</span></div>`;
  else {
    let html = '', dia = null;
    for (const q of vis) {
      const d = isoLocal(q.criadaEm);
      if (d !== dia) { if (dia !== null) html += '</ul>'; html += `<h3 class="dia">${rotuloDia(d)}</h3><ul class="lista-linhas">`; dia = d; }
      html += linhaRz(q, comSel ? RS_SEL.has(q.id) : undefined);
    }
    $('rs-lista').innerHTML = html + '</ul>';
  }
  const sel = comSel ? vis.filter(q => RS_SEL.has(q.id)) : [];
  $('rs-rodape').hidden = !comSel || !vis.length;
  $('rs-lancar').disabled = !sel.length;
  $('rs-lancar').textContent = sel.length ? `Gerar txt de ${sel.length} ${sel.length === 1 ? 'requisição' : 'requisições'}` : 'Escolha as requisições';
  $('rs-lancar').dataset.ids = sel.map(q => q.id).join(',');
}
$('rs-filtro').onclick = e => { const b = e.target.closest('button[data-f]'); if (!b) return; RS_F = b.dataset.f; LS.set('rsF', RS_F); desenharRczs(); };
$('rs-per').onchange = () => { RS_LISTA = null; prepRczs(); };
$('rs-busca').oninput = desenharRczs;
$('rs-lista').addEventListener('change', e => { const c = e.target.closest('[data-sel]'); if (!c) return; c.checked ? RS_SEL.add(c.dataset.sel) : RS_SEL.delete(c.dataset.sel); desenharRczs(); });
$('rs-lista').addEventListener('click', e => { const b = e.target.closest('button[data-rz]'); if (b) abrirRz(b.dataset.rz); });
$('rs-lancar').onclick = async () => {
  const ids = $('rs-lancar').dataset.ids.split(',').filter(Boolean); if (!ids.length) return;
  // um txt por destino: cada um vira uma transferência do estoque principal para o destino no Cloudfy
  const L = RS_LISTA || RCZ, porSetor = {};
  for (const id of ids) { const q = L.find(x => x.id === id); const s = (q && q.setor) || 'Sem destino'; (porSetor[s] = porSetor[s] || []).push(id); }
  const nd = Object.keys(porSetor).length;
  if (!(await dialogo({ titulo: nd === 1 ? 'Gerar o txt?' : 'Gerar ' + nd + ' txt, um por destino?', texto: 'As requisições passam para No Cloudfy e não entram em outro txt, a menos que a gestão reabra. Importe cada arquivo no Cloudfy logo em seguida.', itens: Object.entries(porSetor).map(([s, g]) => [s, g.length + (g.length === 1 ? ' requisição' : ' requisições')]), ok: nd === 1 ? 'Gerar txt' : 'Gerar ' + nd + ' txt' }))) return;
  ocupado($('rs-lancar'), true); $('rs-msg').textContent = '';
  try {
    const feitos = [];
    for (const [s, grupo] of Object.entries(porSetor)) {
      const j = await lancarTxt(grupo, `requisicoes_${UNI_ID}_${slugSetor(s)}_${isoLocal(new Date())}.txt`);
      RS_LISTA = RS_LISTA ? RS_LISTA.map(q => j.requisicoes.find(x => x.id === q.id) || q) : null;
      const nl = j.txt.split('\n').length;
      feitos.push(`${s}: ${grupo.length} ${grupo.length === 1 ? 'requisição' : 'requisições'}, ${nl} ${nl === 1 ? 'linha' : 'linhas'}`);
    }
    $('rs-msg').textContent = `${feitos.length === 1 ? 'Txt baixado' : feitos.length + ' txt baixados, um por destino'}. ${feitos.join(' · ')}. Importe cada um no Cloudfy como transferência de ${(UNI.locais[0] || { nome: 'estoque' }).nome} para o destino.`;
    desenharRczs();
  } catch (err) { $('rs-msg').textContent = err.message; }
  ocupado($('rs-lancar'), false);
};

/* ---------- insumos (administrador) ---------- */
async function prepInsumos() {
  if (!INS.length) $('in-lista').innerHTML = '<ul class="lista-linhas" style="margin-top:12px">' + esqueleto(6) + '</ul>'; else desenharInsumos();
  try { const j = await api('insumos', {}, !!INS.length); INS = j.insumos; LS.set('ins', INS); desenharInsumos(); } catch (e) { $('in-msg').textContent = e.message; }
}
function desenharInsumos() {
  // a lista inteira só serve para o cadastro inicial; depois, fica recolhida
  // estoquista e gerente mexem item por item; a lista inteira e o desfazer são do administrador
  $('in-imp').hidden = !pode('produtos') || (!!INS.length && !IN_IMP); $('in-imp-b').hidden = !pode('produtos') || !INS.length || IN_IMP;
  const fora = INS.filter(x => !x.ativo).length;
  $('in-sub').textContent = INS.length ? `${INS.length} insumos${fora ? ' · ' + fora + ' fora da lista' : ''}` : 'Nenhum insumo';
  const termos = termosBusca($('in-busca').value);
  const vis = INS.filter(x => !termos.length || (termos.length === 1 && x.c === termos[0]) || casaBusca(x.n + ' ' + nomeCf(x.c, x.n) + ' ' + x.cat, termos));
  if (!INS.length) { $('in-lista').innerHTML = '<div class="vazio-aba"><strong>Envie a lista de insumos</strong><span>Um CSV ou Excel com código do Cloudfy, nome, categoria e unidade. Linhas sem código ficam de fora.</span></div>'; return; }
  const g = {}; for (const x of vis) (g[x.cat] = g[x.cat] || []).push(x);
  $('in-lista').innerHTML = Object.keys(g).sort((a, b) => a.localeCompare(b, 'pt')).map(c => `<h3 class="dia">${esc(c)} <span>· ${g[c].length}</span></h3><ul class="lista-linhas">${g[c].sort(ordemCf).map(x => `<li><button data-ins="${esc(x.c)}">${miniIns(x.c, x.n)}<span class="txt"><strong>${esc(nomeCf(x.c, x.n))}</strong><small>${subIns(x.c, x.n, esc(x.u || ''), x.ativo ? '' : 'fora da lista')}</small></span><svg class="seta"><use href="#i-seta"/></svg></button></li>`).join('')}</ul>`).join('');
}
$('in-busca').oninput = desenharInsumos;
$('in-lista').onclick = e => {
  const b = e.target.closest('button[data-ins]'); if (!b) return; const x = INS.find(i => i.c === b.dataset.ins); if (!x) return;
  INS_ALVO = x; abrirFichaIns(x);
};
// ficha única do produto: códigos de barras e embalagens; na cozinha, também se pode ser pedido na requisição
function abrirFichaIns(x) {
  const p = porCod[x.c] || { c: x.c, n: x.n, gr: '', b: [] };
  $('insf-tit').textContent = p.n; $('insf-sub').textContent = 'Código do Cloudfy ' + p.c + (p.gr ? ' · ' + p.gr : '');
  desenharBarrasInsf(p);
  $('insf-reqbloco').hidden = !cozinha();
  $('insf-n').value = porCod[x.c] ? apelidoIns(x.c, x.n) : x.n; $('insf-n').placeholder = 'Em branco: ' + nomeCf(x.c, x.n); $('insf-cat').value = x.cat; $('insf-u').value = x.u; $('insf-f').value = x.f && x.f !== 1 ? fq(x.f) : ''; $('insf-ativo').checked = !x.novo && x.ativo; $('insf-msg').textContent = '';
  $('insf-req').hidden = !$('insf-ativo').checked;
  desenharFotoInsf(); document.querySelector('#insf .insf-foto').hidden = !!x.novo;
  $('insf-cats').innerHTML = [...new Set(INS.map(i => i.cat))].map(c => `<option value="${esc(c)}">`).join('');
  $('insf-ok').textContent = 'Salvar'; $('insf-ok').hidden = !cozinha();
  abrirFolha('insf');
}
function desenharBarrasInsf(p) {
  const ed = pode('cadastro');
  $('insf-barras').innerHTML = (p.b || []).map(b => `<li><div class="linha-info"><span class="txt"><strong>${esc(b)}</strong></span>${ed ? `<button class="linha-mais" data-bx="${esc(b)}" aria-label="Tirar este código de barras" data-dica="Tirar do produto"><svg><use href="#i-lixo"/></svg></button>` : ''}</div></li>`).join('') || '<li class="vazio">Sem código de barras. Ao bipar um código desconhecido, ligue em Códigos sem cadastro.</li>';
  // etiquetas avulsas antigas (código que vale N unidades, sem produto próprio): só aparecem se existirem
  $('insf-embs').innerHTML = (p.k || []).map(k => `<li><div class="linha-info"><span class="txt"><strong>Etiqueta ${esc(k[0])}</strong><small>vale ${fq(k[1])} deste produto</small></span>${ed ? `<button class="linha-mais" data-ex="${esc(k[0])}" aria-label="Remover etiqueta" data-dica="Remover"><svg><use href="#i-lixo"/></svg></button>` : ''}</div></li>`).join('');
  desenharConv(p);
  $('insf-ctl').checked = !p.x; $('insf-ctl').disabled = !pode('insumos');
  // estoquista e gerente: requisição e controle de estoque; códigos de barras, embalagem e validade ficam com o administrador
  for (const id of ['insf-barras', 'insf-conv', 'insf-embs']) $(id).hidden = !ed;
  for (const el of document.querySelectorAll('#insf-prod > .rot')) el.hidden = !ed;
  $('insf-val-bloco').hidden = !ed;
  $('insf-val').value = p.d || ''; $('insf-val').disabled = !ed;
}
// controle de estoque: grava na hora, vale para o txt das próximas transferências e requisições
$('insf-ctl').onchange = async e => {
  const p = porCod[INS_ALVO.c], sim = e.target.checked;
  try { await api('controlar', { produto: p.c, controlar: sim }); if (sim) delete p.x; else p.x = 1; LS.set('cat', CAT); LS.del('versaoCat'); toast(sim ? 'Estoque de ' + p.n + ' controlado: vai para o txt.' : p.n + ' fora do txt: o Cloudfy trata sozinho.', { tipo: 'ok' }); if (typeof desenharProdLista === 'function') desenharProdLista(); }
  catch (err) { e.target.checked = !sim; toast(err.message, { tipo: 'erro' }); }
};
$('insf-embs').onclick = async e => {
  const b = e.target.closest('[data-ex]'); if (!b) return; const p = porCod[INS_ALVO.c], cod = b.dataset.ex;
  if (!(await dialogo({ titulo: 'Remover a embalagem ' + cod + '?', texto: 'O que já foi contado não muda.', ok: 'Remover', perigo: true }))) return;
  ocupado(b, true);
  try { await api('embalagemExcluir', { codigo: cod }); p.k = (p.k || []).filter(k => k[0] !== cod); indexar(CAT); LS.set('cat', CAT); LS.del('versaoCat'); desenharBarrasInsf(p); toast('Embalagem removida.'); }
  catch (err) { toast(err.message, { tipo: 'erro' }); ocupado(b, false); }
};
$('insf-ativo').onchange = () => { $('insf-req').hidden = !$('insf-ativo').checked; if ($('insf-ativo').checked && !$('insf-cat').value) setTimeout(() => $('insf-cat').focus(), 50); };
$('insf-barras').onclick = async e => {
  const b = e.target.closest('[data-bx]'); if (!b) return; const p = porCod[INS_ALVO.c], cod = b.dataset.bx;
  if (!(await dialogo({ titulo: 'Tirar ' + cod + ' de ' + p.n + '?', texto: 'Ao bipar, este código deixa de contar para o produto e vai para Códigos sem cadastro. Se o Cloudfy ainda tiver o código neste produto, o próximo envio da lista traz de volta: corrija lá também.', ok: 'Tirar', perigo: true }))) return;
  ocupado(b, true);
  try { const j = await api('barraRemover', { produto: p.c, codigo: cod }); p.b = j.barras; indexar(CAT); LS.set('cat', CAT); LS.del('versaoCat'); desenharBarrasInsf(p); toast('Código ' + cod + ' tirado de ' + p.n + '.', { tipo: 'ok' }); }
  catch (err) { toast(err.message, { tipo: 'erro' }); ocupado(b, false); }
};
$('insf-ok').onclick = async () => {
  if (!$('insf-ativo').checked && INS_ALVO.novo) { fecharFolha('insf'); return; }
  const f = lerQtd($('insf-f').value);
  if (Number.isNaN(f) || f === 0) { $('insf-msg').textContent = 'Fator inválido. Deixe em branco quando a unidade for a mesma do Cloudfy.'; return; }
  // apelido em branco: fica o nome do Cloudfy
  const x = Object.assign({}, INS_ALVO, { n: $('insf-n').value.trim() || nomeCf(INS_ALVO.c, ''), cat: $('insf-cat').value.trim() || 'Outros', u: $('insf-u').value.trim().toUpperCase(), f: f || 1, ativo: $('insf-ativo').checked });
  if (!x.n) { $('insf-msg').textContent = 'O nome não pode ficar vazio.'; return; }
  ocupado($('insf-ok'), true);
  try { INS = (await api('insumosSalvar', { itens: [x] })).insumos; LS.set('ins', INS); fecharFolha('insf'); desenharInsumos(); toast(!x.ativo ? x.n + ' saiu da requisição.' : INS_ALVO.novo ? x.n + ' entrou na requisição.' : 'Salvo.', { tipo: 'ok' }); if (typeof desenharProdLista === 'function') desenharProdLista(); if (INS_ALVO.novo && LS.get('prodNovos', []).some(c => porCod[c] && !INS.some(i => i.c === c))) setTimeout(abrirNovoIns, 300); } catch (e) { $('insf-msg').textContent = e.message; }
  ocupado($('insf-ok'), false);
};
$('insf-fechar').onclick = () => fecharFolha('insf');
let IN_IMP = false;
$('in-imp-b').onclick = () => { IN_IMP = true; desenharInsumos(); };
/* adicionar insumo a partir do cadastro de produtos: busca, escolhe e completa como é pedido */
const titulo = t => String(t).toLowerCase().replace(/(^|\s)\S/, m => m.toUpperCase());
function abrirNovoIns() { $('insn-busca').value = ''; buscarNovoIns(); abrirFolha('insn'); setTimeout(() => $('insn-busca').focus(), 80); }
function buscarNovoIns() {
  const ja = new Set(INS.map(i => i.c)), raw = $('insn-busca').value.trim(), t = termosBusca(raw);
  const novos = LS.get('prodNovos', []).filter(c => porCod[c] && !ja.has(c));
  let lista, cab = '';
  if (!t.length) { lista = novos.map(c => porCod[c]); cab = lista.length ? '<li class="sec-li">Novos no último envio de produtos</li>' : ''; }
  else { const p = achar(raw); lista = (p ? [p] : []).concat(CAT.filter(p => (t.length === 1 && p.c === t[0]) || casaBusca(p.n, t))).filter((p, i, a) => a.indexOf(p) === i).slice(0, 30); }
  $('insn-res').innerHTML = cab + lista.map(p => `<li><button data-p="${esc(p.c)}"${ja.has(p.c) ? ' disabled' : ''}><span class="txt"><strong>${esc(p.n)}</strong><small>Cód. ${esc(p.c)} · ${esc(p.gr)}${ja.has(p.c) ? ' · já é insumo' : ''}</small></span><svg class="seta"><use href="#i-seta"/></svg></button></li>`).join('')
    || (raw ? '<li class="vazio">Nenhum produto encontrado. Se for novo, envie a lista do Cloudfy em Gestão > Produtos primeiro.</li>' : '<li class="vazio">Busque pelo nome, código ou bipe o código de barras.</li>');
}
$('insn-busca').oninput = buscarNovoIns;
$('insn-busca').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const b = $('insn-res').querySelector('button[data-p]:not([disabled])'); if (b) b.click(); } };
$('in-novo').onclick = abrirNovoIns;
$('insn-fechar').onclick = () => fecharFolha('insn');
$('insn').onclick = e => { if (e.target === $('insn')) fecharFolha('insn'); };
$('insn-res').onclick = e => {
  const b = e.target.closest('button[data-p]'); if (!b || b.disabled) return;
  const p = porCod[b.dataset.p]; fecharFolha('insn');
  const u = /\bKG\b/i.test(p.n) ? 'KG' : /\b(L|LT|LITRO)\b/i.test(p.n) ? 'L' : 'UN';
  // sem apelido: a requisição mostra o nome do Cloudfy. Quem toca em Adicionar quer incluir: já vem ligado.
  INS_ALVO = { c: p.c, n: p.n, cat: '', u, f: 1, ativo: true, novo: true };
  abrirFichaIns(INS_ALVO);
  $('insf-ativo').checked = true; $('insf-req').hidden = false;
};
// foto própria do insumo: escolhe ou tira com o celular, reduz para 160px e guarda no cadastro
function desenharFotoInsf() {
  const x = INS_ALVO; if (!x) return;
  $('insf-img').innerHTML = miniIns(x.c, x.n).replace('class="ins-foto', 'class="ins-foto grande');
  $('insf-tirar').hidden = !x.fp;
}
function reduzirFoto(arq) {
  return new Promise((ok, erro) => {
    const img = new Image(), url = URL.createObjectURL(arq);
    img.onload = () => {
      const t = 160, c = document.createElement('canvas'); c.width = t; c.height = t;
      const lado = Math.min(img.width, img.height), sx = (img.width - lado) / 2, sy = (img.height - lado) / 2;
      c.getContext('2d').drawImage(img, sx, sy, lado, lado, 0, 0, t, t); URL.revokeObjectURL(url);
      let q = .8, d = c.toDataURL('image/jpeg', q); while (d.length > 40000 && q > .3) { q -= .15; d = c.toDataURL('image/jpeg', q); }
      ok(d);
    };
    img.onerror = () => { URL.revokeObjectURL(url); erro(new Error('Não foi possível ler esta imagem.')); };
    img.src = url;
  });
}
async function salvarFotoInsf(foto) {
  const x = INS_ALVO, b = foto ? $('insf-trocar') : $('insf-tirar'); ocupado(b, true);
  try {
    INS = (await api('insumoFoto', { codigo: x.c, foto })).insumos; LS.set('ins', INS);
    INS_ALVO = INS.find(i => i.c === x.c) || x; desenharFotoInsf(); desenharInsumos();
    toast(foto ? 'Foto trocada.' : 'Voltou para a foto do OlaClick.', { tipo: 'ok' });
  } catch (e) { $('insf-msg').textContent = e.message; }
  ocupado(b, false);
}
$('insf-trocar').onclick = () => $('insf-arq').click();
$('insf-arq').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { await salvarFotoInsf(await reduzirFoto(f)); } catch (err) { $('insf-msg').textContent = err.message; } };
$('insf-tirar').onclick = () => salvarFotoInsf('');
$('insf-excluir').onclick = async () => {
  const x = INS_ALVO; if (!x) return;
  if (!(await dialogo({ titulo: 'Excluir ' + x.n + '?', texto: 'Sai da lista de insumos e não pode mais ser pedido. As requisições antigas não mudam. Para só esconder, desmarque "Pode ser pedido".', ok: 'Excluir', perigo: true }))) return;
  const b = $('insf-excluir'); ocupado(b, true);
  try { INS = (await api('insumosExcluir', { codigos: [x.c] })).insumos; LS.set('ins', INS); fecharFolha('insf'); desenharInsumos(); toast(x.n + ' excluído.'); }
  catch (e) { $('insf-msg').textContent = e.message; }
  ocupado(b, false);
};
$('insf').onclick = e => { if (e.target === $('insf')) fecharFolha('insf'); };
// lê a planilha: acha a linha de títulos com código e nome, em qualquer ordem de colunas
function lerInsumos(linhas) {
  const norm = t => normBusca(String(t)).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const iCab = linhas.slice(0, 30).findIndex(l => l.some(c => /cod/.test(norm(c))) && l.some(c => /^(produto|nome|insumo|descricao)/.test(norm(c))));
  if (iCab < 0) throw new Error('Não encontrei as colunas de código e nome. A primeira linha precisa ter títulos como codigo_cloudfy e produto.');
  const cab = linhas[iCab].map(norm), col = re => cab.findIndex(t => re.test(t));
  const k = { c: col(/cod/), n: col(/^(produto|nome|insumo|descricao)/), cat: col(/^(categoria|grupo|setor)/), u: col(/^(unidade|un|und)\b/), t: col(/^tipo/), a: col(/^ativo/), f: col(/^fator/) };
  const itens = [], semCodigo = [];
  for (const l of linhas.slice(iCab + 1)) {
    const n = String(l[k.n] || '').trim(); if (!n) continue;
    const c = Planilha.limparCodigo(l[k.c]);
    if (!c || !/^[A-Za-z0-9._-]{1,30}$/.test(c)) { semCodigo.push(n); continue; }
    const a = k.a >= 0 ? norm(l[k.a]) : '';
    const f = k.f >= 0 ? lerQtd(l[k.f]) : null;
    itens.push({ c, n, cat: k.cat >= 0 ? String(l[k.cat] || '').trim() || 'Outros' : 'Outros', u: k.u >= 0 ? String(l[k.u] || '').trim().toUpperCase() : '', t: k.t >= 0 ? String(l[k.t] || '').trim() : '', ativo: !/^(nao|n|false|0|inativo)$/.test(a), f: f > 0 ? f : 1 });
  }
  return { itens, semCodigo };
}
$('in-arq').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  $('in-msg').className = 'aviso-txt'; $('in-msg').innerHTML = '<span class="giro"></span> Lendo ' + esc(f.name) + '…';
  try {
    const { itens, semCodigo } = lerInsumos(await lerArquivo(f));
    if (!itens.length) throw new Error(`Nenhuma linha com código do Cloudfy${semCodigo.length ? ` (${semCodigo.length} sem código)` : ''}. Preencha a coluna de código e envie de novo.`);
    const ja = new Set(INS.map(x => x.c)), novos = itens.filter(x => !ja.has(x.c)).length;
    if (!(await dialogo({ titulo: 'Gravar a lista de insumos?', texto: 'Nenhum insumo atual é apagado. A lista anterior fica guardada e pode ser restaurada.', itens: [['Novos', String(novos)], ['Já cadastrados (atualizados)', String(itens.length - novos)]].concat(semCodigo.length ? [['Sem código (ficam de fora)', String(semCodigo.length)]] : []), ok: 'Gravar' }))) { $('in-msg').textContent = ''; return; }
    const j = await api('insumosSalvar', { itens, substituir: !INS.length });
    INS = j.insumos; LS.set('ins', INS); desenharInsumos(); $('in-desf-li').hidden = false;
    $('in-msg').textContent = `${j.novos} novos, ${j.atualizados} atualizados${j.repetidos.length ? `, ${j.repetidos.length} códigos repetidos no arquivo (valeu a primeira linha)` : ''}${semCodigo.length ? `. Sem código: ${semCodigo.slice(0, 8).join(', ')}${semCodigo.length > 8 ? '…' : ''}` : ''}.`;
  } catch (err) { $('in-msg').className = 'aviso-txt erro'; $('in-msg').textContent = err.message; }
};
$('in-desfazer').onclick = async () => {
  if (!confirmarDuplo($('in-desfazer').querySelector('strong'), 'Toque de novo para desfazer')) return;
  try { INS = (await api('insumosDesfazer')).insumos; LS.set('ins', INS); desenharInsumos(); $('in-desf-li').hidden = true; toast('Lista anterior restaurada.'); } catch (e) { $('in-msg').textContent = e.message; }
};
// txt de uma requisição da cozinha direto da linha do Histórico (gestão e estoquista)
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-txt-rz]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const q = ((HIST && HIST.cozinha) || []).find(x => x.id === b.dataset.txtRz) || RCZ.find(x => x.id === b.dataset.txtRz); if (!q) return;
  ocupado(b, true);
  try { const t = (await api('rczTxt', { ids: [q.id] })).txt; if (!t) throw new Error('Nenhum item desta requisição vai para o Cloudfy: os produtos dela não têm estoque controlado.'); avisoTxt(arqRz(q), t, AVISO_RZ[q.status]); }
  catch (err) { toast(err.message, { tipo: 'erro' }); }
  ocupado(b, false);
});

/* ---------- embalagem: "este produto é uma embalagem de" ---------- */
let CONV_ESC = null;
function desenharConv(p) {
  const ed = pode('cadastro'), d = p.v && porCod[p.v[0]];
  const dentro = CAT.filter(e => e.v && e.v[0] === p.c);
  let h = '';
  if (p.v) h = `<div class="conv-card"><p>Este produto é uma embalagem com <strong>${fq(p.v[1])} ${p.v[1] == 1 ? "unidade" : "unidades"}</strong> de <strong>${esc(d ? d.n : 'produto ' + p.v[0])}</strong>.</p><p class="conv-dentro" style="margin:6px 0 0">Ao ler o código desta embalagem, a contagem soma ${fq(p.v[1])} em ${esc(d ? d.n : p.v[0])}.</p>${ed ? '<div class="botoes"><button class="btn neutro" type="button" data-conv="alterar">Alterar</button><button class="btn neutro" type="button" data-conv="remover">Não é embalagem</button></div>' : ''}</div>`;
  else if (dentro.length) h = `<div class="conv-card"><p>Vem em ${dentro.map(e => `<strong>${esc(e.n)}</strong> (${fq(e.v[1])})`).join(', ')}.</p><p class="conv-dentro" style="margin:6px 0 0">Ler o código da embalagem soma as unidades aqui.</p></div>`;
  else if (ed) h = `<div class="conv-card"><div class="botoes"><button class="btn neutro" type="button" data-conv="nova" data-dica="Para pacote com várias unidades de outro produto. Ex.: saco com 10 porções de filé">Este produto é uma embalagem</button></div></div>`;
  $('insf-conv').innerHTML = h; $('insf-conv').hidden = !h; $('insf-convf').hidden = true;
}
function abrirConvForm(p) {
  CONV_ESC = p.v ? p.v[0] : null;
  $('insf-cbusca').value = CONV_ESC && porCod[CONV_ESC] ? porCod[CONV_ESC].n : ''; $('insf-cqtd').value = p.v ? p.v[1] : '';
  buscarConv(); $('insf-convf').hidden = false; $('insf-conv').hidden = true; $('insf-cbusca').focus();
}
function buscarConv() {
  const alvo = INS_ALVO && INS_ALVO.c, t = termosBusca($('insf-cbusca').value);
  const lista = !t.length ? [] : CAT.filter(x => x.c !== alvo && !x.v && casaBusca(x.n, t)).slice(0, 8);
  $('insf-cres').innerHTML = lista.map(x => `<li><button type="button" data-cesc="${esc(x.c)}" aria-pressed="${x.c === CONV_ESC}"><span class="txt"><strong>${esc(x.n)}</strong><small>${esc(x.gr || '')}</small></span>${x.c === CONV_ESC ? '<svg class="seta"><use href="#i-ok"/></svg>' : ''}</button></li>`).join('')
    || (t.length ? '<li class="vazio">Nenhum produto com esse nome.</li>' : '');
}
$('insf-conv').onclick = async e => {
  const b = e.target.closest('[data-conv]'); if (!b) return; const p = porCod[INS_ALVO.c];
  if (b.dataset.conv === 'remover') {
    if (!(await dialogo({ titulo: p.n + ' não é embalagem?', texto: 'O código dela volta a contar o próprio produto. O que já foi contado não muda.', ok: 'Confirmar', perigo: true }))) return;
    ocupado(b, true);
    try { await api('conversaoExcluir', { produto: p.c }); delete p.v; indexar(CAT); LS.set('cat', CAT); LS.del('versaoCat'); desenharConv(p); toast('Pronto. ' + p.n + ' não é mais embalagem.'); }
    catch (err) { toast(err.message, { tipo: 'erro' }); ocupado(b, false); }
    return;
  }
  abrirConvForm(p);
};
$('insf-cbusca').oninput = () => { CONV_ESC = null; buscarConv(); };
$('insf-cres').onclick = e => { const b = e.target.closest('[data-cesc]'); if (!b) return; CONV_ESC = b.dataset.cesc; $('insf-cbusca').value = porCod[CONV_ESC].n; buscarConv(); $('insf-cqtd').focus(); };
$('insf-ccanc').onclick = () => desenharConv(porCod[INS_ALVO.c]);
$('insf-cqtd').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('insf-csalvar').click(); } };
$('insf-csalvar').onclick = async () => {
  const p = porCod[INS_ALVO.c], q = Number(String($('insf-cqtd').value).replace(',', '.'));
  if (!CONV_ESC) { toast('Escolha na lista o produto que vem dentro da embalagem.', { tipo: 'aviso' }); $('insf-cbusca').focus(); return; }
  if (!(q > 1)) { toast('Informe quantas unidades vêm na embalagem (mais de 1).', { tipo: 'aviso' }); $('insf-cqtd').focus(); return; }
  const b = $('insf-csalvar'); ocupado(b, true);
  try { await api('conversaoSalvar', { produto: p.c, contem: CONV_ESC, quantidade: q }); p.v = [CONV_ESC, q]; indexar(CAT); LS.set('cat', CAT); LS.del('versaoCat'); desenharConv(p); toast(p.n + ' = ' + fq(q) + ' de ' + porCod[CONV_ESC].n + '.', { tipo: 'ok' }); }
  catch (err) { toast(err.message, { tipo: 'erro' }); }
  ocupado(b, false);
};

// validade da etiqueta: grava ao sair do campo
$('insf-val').onchange = async e => {
  const p = porCod[INS_ALVO.c], t = e.target.value.trim(), d = t ? Number(t) : 0;
  if (t && !(d >= 1 && d <= 3650 && Number.isInteger(d))) { toast('Validade em dias inteiros, de 1 a 3650.', { tipo: 'erro' }); e.target.value = p.d || ''; return; }
  try { await api('validadeSalvar', { produto: p.c, dias: d }); if (d) p.d = d; else delete p.d; LS.set('cat', CAT); LS.del('versaoCat'); toast(d ? p.n + ': validade de ' + d + (d === 1 ? ' dia' : ' dias') + ' na etiqueta.' : p.n + ' sem validade na etiqueta.', { tipo: 'ok' }); }
  catch (err) { e.target.value = p.d || ''; toast(err.message, { tipo: 'erro' }); }
};

/* incluir item na separação: o estoque pode liberar um insumo que não estava no pedido */
function extrasRz(q, lib) {
  const pedidos = new Set(q.itens.map(i => i.c));
  return (lib.__extra || []).filter(c => !pedidos.has(c)).map(c => INS.find(i => i.c === c) || { c, n: 'Código ' + c, u: 'UN' });
}
$('rz-add-busca').addEventListener('input', () => {
  const t = termosBusca($('rz-add-busca').value), lib = RZ ? LS.get(chaveLib(RZ.id), {}) : {};
  const ja = new Set((RZ ? RZ.itens.map(i => i.c) : []).concat(lib.__extra || []));
  const r = t.length ? INS.filter(x => x.ativo !== false && !ja.has(x.c) && (x.c === t[0] || casaBusca(x.n + ' ' + (porCod[x.c] ? porCod[x.c].n : ''), t))).slice(0, 12) : [];
  $('rz-add-res').innerHTML = r.map(x => `<li><button type="button" data-rz-add="${esc(x.c)}"><span class="txt"><strong>${esc(nomeCf(x.c, x.n))}</strong><small>${subIns(x.c, x.n, esc(x.u || 'UN'))}</small></span></button></li>`).join('')
    || (t.length ? '<li class="ajuda">Nenhum insumo encontrado.</li>' : '');
});
document.addEventListener('click', e => {
  const a = e.target.closest('[data-rz-add]');
  if (a && RZ) {
    const lib = LS.get(chaveLib(RZ.id), {}); lib.__extra = (lib.__extra || []).concat(a.dataset.rzAdd); LS.set(chaveLib(RZ.id), lib);
    $('rz-add-busca').value = ''; $('rz-add-res').innerHTML = ''; desenharRz();
    const inp = document.querySelector(`#rz-itens .rz-extra[data-c="${CSS.escape(a.dataset.rzAdd)}"] .rz-l`); if (inp) inp.focus();
    return;
  }
  const t = e.target.closest('[data-rz-tirar]');
  if (t && RZ) {
    const lib = LS.get(chaveLib(RZ.id), {}); lib.__extra = (lib.__extra || []).filter(c => c !== t.dataset.rzTirar); delete lib[t.dataset.rzTirar];
    LS.set(chaveLib(RZ.id), lib); desenharRz();
  }
});
