/* Ethos Controle · Posição de estoque do Cloudfy: envio, prévia e análise. */
'use strict';
/* ---------- gestão: posição de estoque do Cloudfy ---------- */
let POSICOES = [], POS_ATUAL = null, POS_ANT = null, POS_N = 200, PSV = null, POS_ALVO = '';
const brl = v => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
function mostrarPreviaPos(on) { $('ps-inicio').hidden = on; $('ps-prev').hidden = !on; $('psv-rodape').hidden = !on; $('ps-sub').textContent = on ? 'Confira antes de gravar' : 'Relatórios do Cloudfy'; window.scrollTo(0, 0); }
async function prepPosicao() {
  PSV = null; mostrarPreviaPos(false); $('ps-msg').className = 'aviso-txt'; $('ps-msg').textContent = '';
  if (!POSICOES.length) { $('ps-analise').hidden = false; $('ps-kpis').innerHTML = ''; $('ps-tab').innerHTML = '<tr class="esq"><td colspan="5"><span class="esq-l t"></span></td></tr>'.repeat(4); }
  try { POSICOES = (await api('posicoes')).posicoes; } catch (e) { $('ps-msg').className = 'aviso-txt erro'; $('ps-msg').textContent = e.message; return; }
  $('ps-analise').hidden = !POSICOES.length;
  if (!POSICOES.length) { $('ps-msg').textContent = 'Nenhuma posição enviada ainda.'; return; }
  $('ps-sel').innerHTML = POSICOES.map((p, i) => `<option value="${esc(p.id)}">${esc(quandoBR(p.quando))}${i ? '' : ' (mais recente)'} · ${esc(p.arquivo || 'sem nome')}</option>`).join('');
  await abrirPosicao(POS_ATUAL && POSICOES.some(p => p.id === POS_ATUAL.posicao.id) ? POS_ATUAL.posicao.id : POSICOES[0].id);
}
async function abrirPosicao(id) {
  $('ps-sel').value = id; POS_N = 200;
  $('ps-tab').innerHTML = '<tr class="esq"><td colspan="5"><span class="esq-l t"></span></td></tr>'.repeat(5);
  try {
    const i = POSICOES.findIndex(p => p.id === id);
    const [a, b] = await Promise.all([api('posicao', { id }), POSICOES[i + 1] ? api('posicao', { id: POSICOES[i + 1].id }, true) : Promise.resolve(null)]);
    POS_ATUAL = a; POS_ANT = b;
    const gr = [...new Set(a.itens.map(x => grupoItem(x)))].sort((x, y) => x.localeCompare(y, 'pt'));
    $('ps-grupo').innerHTML = '<option value="">Todos os grupos</option>' + gr.map(g => `<option>${esc(g)}</option>`).join('');
    const loc = [...new Set(a.itens.map(x => x.l).filter(Boolean))];
    $('ps-local-c').hidden = !loc.length; $('ps-local').innerHTML = '<option value="">Todos os locais</option>' + loc.map(l => `<option>${esc(l)}</option>`).join('');
    desenharPosicao();
  } catch (e) { $('ps-msg').className = 'aviso-txt erro'; $('ps-msg').textContent = e.message; }
}
const grupoItem = x => porCod[x.c] ? porCod[x.c].gr : grupo(x.g);
function desenharPosicao() {
  const it = POS_ATUAL.itens, temCusto = it.some(x => x.v !== null), temLocal = it.some(x => x.l);
  const ver = $('ps-ver').value, g = $('ps-grupo').value, loc = $('ps-local').value, ord = $('ps-ord').value;
  const busca = $('ps-busca').value.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const ant = {}; if (POS_ANT) for (const x of POS_ANT.itens) ant[x.c + '|' + x.l] = x.s;
  const base = it.filter(x => !loc || x.l === loc);
  const cods = new Set(base.map(x => x.c)), un = base.reduce((a, x) => a + x.s, 0);
  const neg = base.filter(x => x.s < 0).length, zero = base.filter(x => x.s === 0).length, fora = [...cods].filter(c => !porCod[c]).length;
  const valor = base.reduce((a, x) => a + (x.v !== null && x.s > 0 ? x.s * x.v : 0), 0);
  $('ps-kpis').innerHTML = `<div><b>${cods.size}</b><span>produtos</span></div><div><b>${un.toLocaleString('pt-BR')}</b><span>unidades</span></div><div><b class="${neg ? 'neg' : ''}">${neg}</b><span>saldo negativo</span></div>` + (temCusto ? `<div><b style="font-size:20px">${brl(valor)}</b><span>em estoque (custo)</span></div>` : `<div><b>${zero}</b><span>zerados</span></div>`);
  let rows = base.filter(x => {
    if (g && grupoItem(x) !== g) return false;
    if (ver === 'neg' && !(x.s < 0)) return false; if (ver === 'zero' && x.s !== 0) return false; if (ver === 'pos' && !(x.s > 0)) return false;
    if (ver === 'fora' && porCod[x.c]) return false; if (ver === 'dif' && (!POS_ANT || ant[x.c + '|' + x.l] === x.s)) return false;
    const nome = (porCod[x.c] ? porCod[x.c].n : x.n).toUpperCase();
    return busca.every(w => nome.includes(w) || x.c === w);
  });
  const nomeX = x => porCod[x.c] ? porCod[x.c].n : x.n || 'Produto ' + x.c;
  rows.sort(ord === 'maior' ? (a, b) => b.s - a.s : ord === 'menor' ? (a, b) => a.s - b.s : ord === 'valor' ? (a, b) => (b.v || 0) * b.s - (a.v || 0) * a.s : (a, b) => nomeX(a).localeCompare(nomeX(b), 'pt'));
  $('ps-th-local').hidden = !temLocal; $('ps-th-ant').hidden = !POS_ANT; $('ps-th-val').hidden = !temCusto;
  $('ps-cont').textContent = rows.length + (rows.length === 1 ? ' linha' : ' linhas') + (POS_ANT ? ' · comparando com a posição de ' + quandoBR(POS_ANT.posicao.quando) : '') + (fora ? ' · ' + fora + ' fora do cadastro do Ethos' : '');
  const f = x => x < 0 ? `<span class="neg">${x}</span>` : x;
  $('ps-tab').innerHTML = rows.length ? rows.slice(0, POS_N).map(x => { const a = ant[x.c + '|' + x.l]; return `<tr><td class="${porCod[x.c] ? '' : 'fora'}">${esc(nomeX(x))} <small>${esc(x.c)}${porCod[x.c] ? '' : ' · fora do cadastro'}</small></td>${temLocal ? `<td>${esc(x.l)}</td>` : ''}<td class="n"><b>${f(x.s)}</b></td>${POS_ANT ? `<td class="n">${a === undefined ? '<small>novo</small>' : a === x.s ? a : `${a} <small>(${x.s - a > 0 ? '+' : ''}${x.s - a})</small>`}</td>` : ''}${temCusto ? `<td class="n">${x.v === null ? '' : brl(x.v * x.s)}</td>` : ''}</tr>`; }).join('') : '<tr><td colspan="5" class="vazio">Nada com esses filtros.</td></tr>';
  $('ps-mais').hidden = rows.length <= POS_N;
}
for (const id of ['ps-ver', 'ps-ord', 'ps-grupo', 'ps-local']) $(id).onchange = () => { POS_N = 200; desenharPosicao(); };
$('ps-busca').oninput = () => { POS_N = 200; desenharPosicao(); };
$('ps-mais').onclick = () => { POS_N += 200; desenharPosicao(); };
$('ps-sel').onchange = () => abrirPosicao($('ps-sel').value);
$('ps-conf').onclick = () => { POS_ALVO = $('ps-sel').value; location.hash = '#conferencia'; };
$('ps-arq').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  $('ps-msg').className = 'aviso-txt'; $('ps-msg').innerHTML = '<span class="giro"></span> Lendo ' + esc(f.name) + '…';
  try {
    if (f.size > 15e6) throw new Error('Arquivo grande demais (máximo 15 MB).');
    const d = Planilha.detectar(await lerArquivo(f), Planilha.CAMPOS_POSICAO);
    PSV = { arquivo: f.name, d, mapa: Object.assign({}, d.mapa, { local: -1 }) };
    $('psv-local').innerHTML = '<option value="">Escolha o local</option>' + UNI.locais.map(l => `<option>${esc(l.nome)}</option>`).join('') + (UNI.locais.length > 1 ? `<option>Todos os locais (somados)</option>` : '');
    $('psv-local').value = UNI.locais.length === 1 ? UNI.locais[0].nome : '';
    $('ps-msg').textContent = ''; mostrarPreviaPos(true); desenharPreviaPos();
  } catch (err) { $('ps-msg').className = 'aviso-txt erro'; $('ps-msg').textContent = err.message; }
};
function desenharPreviaPos() {
  // o local não vem no relatório do Cloudfy: é escolhido à parte, acima
  const { d, mapa } = PSV, CP = Planilha.CAMPOS_POSICAO.filter(k => k !== 'local');
  $('psv-arq').textContent = PSV.arquivo + ' · ' + d.dados.length + ' linhas';
  $('psv-aviso').hidden = !d.aviso; $('psv-aviso').textContent = d.aviso;
  const op = k => `<select data-campo="${k}" aria-label="${Planilha.ROTULO[k]}"><option value="-1">Não usar</option>${d.colunas.map(c => `<option value="${c.i}"${mapa[k] === c.i ? ' selected' : ''}>${esc(c.titulo)}: ${esc(c.exemplo[0] || '')}</option>`).join('')}</select>`;
  const dica = { nome: 'Sem esta coluna, o nome vem do cadastro do Ethos.', grupo: 'Opcional.', custo: 'Com o custo, o app calcula o valor em estoque.' };
  $('psv-mapa').innerHTML = CP.map(k => `<li><div class="linha-info pv-campo"><span class="txt"><strong>${Planilha.ROTULO[k]}${k === 'codigo' || k === 'saldo' ? '' : ' <small>opcional</small>'}</strong>${op(k)}<small>${mapa[k] >= 0 ? 'Ex.: ' + esc((d.colunas.find(c => c.i === mapa[k]) || { exemplo: [] }).exemplo.join(' · ')) : dica[k] || 'Obrigatória.'}</small></span></div></li>`).join('');
  let m, erro = '';
  try { m = Planilha.montarPosicao(d.dados, mapa); } catch (e) { erro = e.message; }
  $('psv-msg').textContent = erro; $('psv-ok').disabled = !!erro || !m || !m.itens.length || !$('psv-local').value;
  if (!erro && !$('psv-local').value) $('psv-msg').textContent = 'Escolha de qual estoque é este relatório.';
  if (erro) { $('psv-kpis').innerHTML = ''; $('psv-alertas').innerHTML = ''; return; }
  PSV.m = m;
  const un = m.itens.reduce((a, x) => a + x.s, 0), neg = m.itens.filter(x => x.s < 0).length, cods = new Set(m.itens.map(x => x.c)), fora = [...cods].filter(c => !porCod[c]).length;
  const temV = m.itens.some(x => x.v !== null), val = m.itens.reduce((a, x) => a + (x.v !== null && x.s > 0 ? x.s * x.v : 0), 0);
  $('psv-kpis').innerHTML = `<div><b>${cods.size}</b><span>produtos</span></div><div><b>${un.toLocaleString('pt-BR')}</b><span>unidades</span></div><div><b class="${neg ? 'neg' : ''}">${neg}</b><span>saldo negativo</span></div>` + (temV ? `<div><b style="font-size:20px">${brl(val)}</b><span>em estoque</span></div>` : `<div><b>${fora}</b><span>fora do cadastro</span></div>`);
  $('psv-alertas').innerHTML = m.recusadas.length ? `<p class="alerta"><b>${m.recusadas.length} linha(s) ignorada(s).</b> Ex.: ${m.recusadas.slice(0, 3).map(r => 'linha ' + r.linha + ' (' + esc(r.motivo) + ')').join('; ')}.</p>` : '';
}
$('psv-mapa').onchange = e => {
  const sel = e.target.closest('select[data-campo]'); if (!sel) return; const k = sel.dataset.campo, v = +sel.value;
  for (const x of Planilha.CAMPOS_POSICAO) if (x !== k && PSV.mapa[x] === v && v >= 0) PSV.mapa[x] = -1;
  PSV.mapa[k] = v; desenharPreviaPos();
};
$('psv-local').onchange = () => PSV && desenharPreviaPos();
$('psv-cancel').onclick = () => { PSV = null; mostrarPreviaPos(false); };
$('psv-ok').onclick = async () => {
  if (!PSV || !PSV.m) return; ocupado($('psv-ok'), true); $('psv-msg').textContent = '';
  try { const l = $('psv-local').value; if (!l) { $('psv-msg').textContent = 'Escolha de qual estoque é este relatório.'; ocupado($('psv-ok'), false); return; }
    const j = await api('posicaoSalvar', { arquivo: PSV.arquivo + ' · ' + l, itens: PSV.m.itens.map(x => Object.assign({}, x, { l })) }); ocupado($('psv-ok'), false); toast('Posição de estoque gravada: ' + j.posicao.produtos + ' linhas.'); POS_ATUAL = null; await prepPosicao(); }
  catch (err) { ocupado($('psv-ok'), false); $('psv-msg').textContent = err.message; }
};
