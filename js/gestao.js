/* Ethos Controle · Gestão: conferência, revisão com txt e atualização de produtos. */
'use strict';
/* ---------- gestão: conferência ---------- */
let SESSOES = [];
async function carregarSessoes() { const j = await api('sessoes'); SESSOES = j.sessoes; }
const STATUS = { aberta: 'em aberto', finalizada: 'parcial', aprovada: 'total' };
const optSes = (lista, vazio) => (vazio ? `<option value="">${vazio}</option>` : '') + lista.map(s => `<option value="${esc(s.id)}">${esc(nomeS(s))} · ${esc(dataBR(s.data) || s.abertaEm.slice(0, 10))} · ${STATUS[s.status] || s.status}</option>`).join('');
const rotuloOp = s => s.requisicao ? 'Requisição ' + (s.reqNumero || '') : nomeS(s);
function optOperacoes(lista) {
  const g = [['Requisições', lista.filter(s => s.requisicao)], ['Transferências', lista.filter(s => !s.requisicao && ehTransf(s))], ['Contagens', lista.filter(s => !ehTransf(s))]];
  return g.filter(x => x[1].length).map(([t, l]) => `<optgroup label="${t}">` + l.map(s => `<option value="${esc(s.id)}">${esc(rotuloOp(s))} · ${esc(dataBR(s.data) || s.abertaEm.slice(0, 10))} · ${STATUS[s.status] || s.status}</option>`).join('') + '</optgroup>').join('');
}
const grupos = () => [...new Set(CAT.map(p => p.gr))].sort((a, b) => a.localeCompare(b, 'pt'));
async function prepConferencia() {
  $('c-grupo').innerHTML = '<option value="">Todos os grupos</option>' + grupos().map(g => `<option>${esc(g)}</option>`).join('');
  if (!DADOS_CONF) $('c-tab').innerHTML = '<tr><td colspan="6" class="vazio">Escolha as contagens e toque em Conferir.</td></tr>';
  try {
    await carregarSessoes();
    // uma escolha de contagem por local de estoque da unidade
    $('c-contagens').innerHTML = UNI.locais.map(l => `<div><label class="rot" for="c-l-${esc(l.id)}">Contagem de ${esc(l.nome)}</label><select id="c-l-${esc(l.id)}" data-local="${esc(l.id)}">${optSes(SESSOES.filter(s => { const i = tipoInfo(s.tipo); return !i.tr && i.local === l.id; }), 'Não usar')}</select></div>`).join('');
    POSICOES = (await api('posicoes', {}, true)).posicoes;
    $('c-posicao').innerHTML = POSICOES.map((p, i) => `<option value="${esc(p.id)}">Posição de ${esc(quandoBR(p.quando))}${i ? '' : ' (mais recente)'} · ${esc(p.arquivo || '')}</option>`).join('') + '<option value="cadastro">Estoque da lista de produtos</option>';
    if (POS_ALVO) { $('c-posicao').value = POS_ALVO; POS_ALVO = ''; }
  } catch (e) { $('c-pos').textContent = e.message; }
}
let DADOS_CONF = null;
$('c-ir').onclick = async () => {
  const contagens = {}; for (const sel of document.querySelectorAll('#c-contagens select')) if (sel.value) contagens[sel.dataset.local] = sel.value;
  if (!Object.keys(contagens).length) { $('c-pos').textContent = 'Escolha pelo menos uma contagem.'; return; }
  $('c-pos').textContent = ''; ocupado($('c-ir'), true);
  $('c-tab').innerHTML = Array.from({ length: 4 }, () => '<tr class="esq"><td colspan="6"><span class="esq-l t"></span></td></tr>').join('');
  try { DADOS_CONF = await api('conferencia', { contagens, posicao: $('c-posicao').value }); desenharConf(); } catch (e) { $('c-pos').textContent = e.message; $('c-tab').innerHTML = ''; }
  ocupado($('c-ir'), false);
};
for (const id of ['c-grupo', 'c-ver', 'c-zero']) $(id).onchange = () => DADOS_CONF && desenharConf();
function desenharConf() {
  const j = DADOS_CONF, g = $('c-grupo').value, todos = $('c-ver').value === 'todos', inc = $('c-zero').checked;
  const P = {}; for (const p of j.produtos) { p.gr = grupo(p.g); P[p.c] = p; }
  // colunas: um contado por local escolhido, o total, o saldo do sistema e a diferença
  const locs = UNI.locais.filter(l => j.contagens[l.id]);
  $('c-cab').innerHTML = '<th>Produto</th>' + locs.map(l => `<th class="n">${esc(l.nome)}</th>`).join('') + '<th class="n" data-dica="Soma dos locais escolhidos">Contado</th><th class="n" data-dica="Saldo da posição de estoque ou do cadastro de produtos">Sistema</th><th class="n" data-dica="Contado menos sistema: negativo é falta, positivo é sobra">Diferença</th>';
  const ks = new Set(); for (const l of locs) for (const k of Object.keys(j.contagens[l.id])) ks.add(k);
  if (inc) for (const p of j.produtos) if (!g || p.gr === g) ks.add(p.c);
  let rows = [...ks].map(k => { const p = P[k], q = locs.map(l => j.contagens[l.id][k] || 0), t = arred(q.reduce((a, x) => a + x, 0)), sis = p && p.e != null ? p.e : 0; return { k, p, q, t, sis, d: arred(t - sis) }; }).filter(r => !g || (r.p && r.p.gr === g));
  const n = rows.length, bat = rows.filter(r => !r.d).length, fal = rows.filter(r => r.d < 0).length, sob = rows.filter(r => r.d > 0).length;
  $('c-kpis').innerHTML = `<div><b>${n}</b><span>conferidos</span></div><div><b class="pos">${bat}</b><span>bateram</span></div><div><b class="neg">${fal}</b><span>com falta</span></div><div><b>${sob}</b><span>com sobra</span></div>`;
  if (!todos) rows = rows.filter(r => r.d);
  rows.sort((a, b) => Math.abs(b.d) - Math.abs(a.d) || (a.p ? a.p.n : '').localeCompare(b.p ? b.p.n : '', 'pt'));
  const f = x => x > 0 ? `<span class="pos">+${fq(x)}</span>` : x < 0 ? `<span class="neg">${fq(x)}</span>` : '0';
  $('c-tab').innerHTML = rows.length ? rows.map(r => `<tr><td>${esc(r.p ? r.p.n : 'Produto ' + r.k)} <small>${esc(r.k)}${r.sis < 0 ? ' · saldo negativo no sistema' : ''}</small></td>${r.q.map(x => `<td class="n">${fq(x)}</td>`).join('')}<td class="n"><b>${fq(r.t)}</b></td><td class="n">${fq(r.sis)}</td><td class="n">${f(r.d)}</td></tr>`).join('')
    : `<tr><td colspan="${locs.length + 4}" class="vazio">${n ? 'Nenhuma divergência.' : 'Nada contado neste grupo.'}</td></tr>`;
  if (j.posicao) { $('c-pos').textContent = 'Saldo da posição de estoque de ' + quandoBR(j.posicao.quando) + (j.posicao.arquivo ? ' (' + j.posicao.arquivo + ')' : '') + '. Vendas posteriores aparecem como falta.'; return; }
  const d = j.posicaoEm ? new Date(j.posicaoEm) : null;
  $('c-pos').textContent = 'Saldo da lista de produtos, carregada em ' + (d && !isNaN(d) ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'data desconhecida') + '. Vendas posteriores aparecem como falta.';
}

/* ---------- gestão: exportar ---------- */
async function prepExportar() {
  $('e-grupo').innerHTML = grupos().map(g => `<option>${esc(g)}</option>`).join('');
  try { await carregarSessoes(); $('e-ses').innerHTML = optOperacoes(SESSOES); if (EXP_ALVO && SESSOES.find(s => s.id === EXP_ALVO)) $('e-ses').value = EXP_ALVO; EXP_ALVO = ''; await infoExport(); } catch (e) { $('e-info').textContent = e.message; }
}
async function infoExport() {
  const id = $('e-ses').value; $('e-saida').value = ''; TXT = ''; $('e-baixar').disabled = $('e-copiar').disabled = true; $('e-msg').textContent = '';
  const s = SESSOES.find(x => x.id === id); if (!s) { $('e-info').textContent = 'Nenhuma operação ainda.'; return; }
  const tr = ehTransf(s), ti = tipoInfo(s.tipo);
  const ordem = ['aberta', 'finalizada', 'aprovada'], pos = ordem.indexOf(s.status);
  for (const li of $('e-etapas').children) { const k = ordem.indexOf(li.dataset.st); li.className = k < pos ? 'feita' : k === pos ? 'atual' : ''; }
  $('e-status').textContent = s.status === 'aberta' ? 'A equipe ainda está lendo. Aberta por ' + s.abertaPor + '.' : s.status === 'finalizada' ? 'Finalizada por ' + s.finalizadaPor + '. Confira o resumo e aprove para gerar o arquivo.' : 'Aprovada por ' + (s.aprovadaPor || 'administrador') + '. Gere o arquivo e importe no Cloudfy.';
  $('e-imp').hidden = s.status !== 'finalizada'; $('e-final').hidden = s.status !== 'aberta';
  $('e-reabrir').hidden = s.status === 'aberta'; $('e-cancel').hidden = s.status === 'aprovada';
  $('e-arquivo').hidden = s.status !== 'aprovada';
  $('e-zeros').hidden = tr;
  $('e-aviso').textContent = tr ? 'Importe no Cloudfy como transferência de ' + nomeLocal(ti.de) + ' para ' + nomeLocal(ti.para) + '.' : 'No inventário, produtos fora do arquivo mantêm o saldo atual no Cloudfy. Use a opção de zeros só no grupo contado por inteiro.';
  $('e-info').innerHTML = '<span class="esq-l t" style="display:block"></span><span class="esq-l s" style="display:block"></span>';
  try {
    const r = await api('resumo', { sessao: id });
    const ks = Object.keys(r.totais).filter(k => r.totais[k] > 0), un = fq(ks.reduce((a, k) => a + r.totais[k], 0));
    const pu = Object.entries(r.porUsuario).filter(x => x[1]).map(([u, q]) => `${u} ${q}`).join(', ');
    $('e-info').textContent = `${ks.length} produtos, ${un} unidades, ${r.leituras} leituras.` + (pu ? ' Por pessoa: ' + pu + '.' : '');
  } catch (e) { $('e-info').textContent = e.message; }
}
$('e-ses').onchange = infoExport;
let TXT = '';
const nomeArq = () => { const s = SESSOES.find(x => x.id === $('e-ses').value); if (!s) return 'operacao.txt'; return s.requisicao ? 'requisicao_' + (s.reqNumero || '') + '_' + s.data + '.txt' : arqSessao(s); };
$('e-gerar').onclick = async () => {
  const id = $('e-ses').value; if (!id) return;
  ocupado($('e-gerar'), true);
  try {
    const j = await api('exportar', { sessao: id, grupoZeros: !$('e-zeros').hidden && $('e-zero').checked ? $('e-grupo').value : '' });
    TXT = j.texto; $('e-saida').value = TXT; $('e-baixar').disabled = $('e-copiar').disabled = !TXT;
    $('e-msg').textContent = TXT ? `${TXT.split('\r\n').length} linhas · ${nomeArq()}` : 'Nada para exportar.';
  } catch (e) { $('e-msg').textContent = e.message; }
  ocupado($('e-gerar'), false);
};
$('e-baixar').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([TXT], { type: 'text/plain' })); a.download = nomeArq(); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
$('e-copiar').onclick = async () => { try { await navigator.clipboard.writeText(TXT); toast('Copiado.'); } catch (e) { $('e-saida').select(); toast('Texto selecionado para copiar.'); } };
async function mudarStatus(acao, botao, texto) {
  const id = $('e-ses').value; if (!id || !confirmarDuplo(botao, texto)) return;
  ocupado(botao, true);
  try { await api(acao, { sessao: id }); toast({ finalizar: 'Finalizado parcialmente.', cancelar: 'Cancelada.', aprovar: 'Totalmente finalizada.', reabrir: 'Reaberta.' }[acao]); ABERTAS = ABERTAS.filter(s => s.id !== id); PENDENTES = PENDENTES.filter(s => s.id !== id); LS.set('abertas', ABERTAS); LS.set('pendentes', PENDENTES); EXP_ALVO = id; await prepExportar(); } catch (e) { $('e-msg').textContent = e.message; }
  ocupado(botao, false);
}
$('e-final').onclick = () => mudarStatus('finalizar', $('e-final'), 'Toque de novo para finalizar');
$('e-imp').onclick = () => mudarStatus('aprovar', $('e-imp'), 'Toque de novo para aprovar');
$('e-reabrir').onclick = () => mudarStatus('reabrir', $('e-reabrir'), 'Toque de novo para reabrir');
$('e-cancel').onclick = () => mudarStatus('cancelar', $('e-cancel'), 'Toque de novo para cancelar');

/* ---------- gestão: produtos ----------
   Fluxo seguro: o app lê o arquivo, reconhece as colunas pelo conteúdo, mostra a prévia do que muda e só grava após confirmar.
   O servidor soma ao que já existe, guarda cópia da lista anterior e permite desfazer. */
let PV = null, libXls = null;
const carregarXls = () => libXls || (libXls = new Promise((ok, err) => { if (window.XLSX) return ok(); const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = () => { libXls = null; err(new Error('Não consegui abrir arquivos do Excel. Verifique a internet ou salve a planilha como CSV.')); }; document.head.appendChild(s); }));
const quandoBR = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
function mostrarPrevia(on) { $('p-inicio').hidden = on; $('p-prev').hidden = !on; $('pv-rodape').hidden = !on; $('p-sub').textContent = on ? 'Confira antes de gravar' : 'Lista do Cloudfy'; window.scrollTo(0, 0); }
async function prepProdutos() {
  PV = null; mostrarPrevia(false);
  $('p-info').textContent = CAT.length + ' produtos no app';
  if (typeof desenharProdLista === 'function') desenharProdLista();
  desenharNCBadge();
  $('p-multi').innerHTML = CAT.filter(p => p.b.length > 1).map(p => `<tr><td data-l="Produto">${esc(p.n)}</td><td data-l="Código">${esc(p.c)}</td><td data-l="Barras"><small>${p.b.map(esc).join(' · ')}</small></td></tr>`).join('') || '<tr><td colspan="3" class="vazio">Nenhum.</td></tr>';
  // cadastros suspeitos: código com espaço ou código que é código de barras (envio antigo com colunas trocadas)
  const barrasDe = {}; for (const p of CAT) for (const b of p.b) barrasDe[b] = p.c;
  const susp = CAT.filter(p => /\s/.test(p.c) || (/^\d{8,}$/.test(p.c) && ((barrasDe[p.c] && barrasDe[p.c] !== p.c) || CAT.some(o => o !== p && o.n === p.n))));
  $('p-suspeitos').hidden = !susp.length;
  $('p-suspeitos').innerHTML = susp.length ? `<b>${susp.length} cadastro(s) com cara de erro</b>, provavelmente de um envio antigo com as colunas trocadas (código de barras no lugar do código). Ex.: ${susp.slice(0, 3).map(p => esc(p.n) + ' (' + esc(p.c.length > 20 ? p.c.slice(0, 20) + '…' : p.c) + ')').join('; ')}. Para limpar, envie a exportação completa de produtos do Cloudfy e marque Lista completa na prévia.` : '';
  $('p-ultima').innerHTML = '<span class="esq-l s" style="display:block;width:70%;margin:4px 0"></span>';
  try {
    const u = (await api('produtosInfo', {}, true)).ultima;
    $('p-ultima').textContent = !u ? 'Nenhuma atualização pelo app ainda.' : u.desfeita ? 'Última ação: desfeita em ' + quandoBR(u.quando) + ' por ' + u.quem + '.' : 'Atualizada em ' + quandoBR(u.quando) + ' por ' + u.quem + ': ' + u.novos + ' novos, ' + u.atualizados + ' atualizados.';
    $('p-desfazer').hidden = !u || u.desfeita;
  } catch (e) { $('p-ultima').textContent = ''; }
}
async function lerArquivo(f) {
  if (/\.xlsx?$/i.test(f.name)) {
    await carregarXls();
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
    let melhor = [];
    for (const n of wb.SheetNames) { const l = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' }).map(r => r.map(c => String(c).trim())).filter(r => r.some(Boolean)); if (l.length > melhor.length) melhor = l; }
    return melhor;
  }
  const ler = enc => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsText(f, enc); });
  let t = await ler('utf-8'); if (t.includes(String.fromCharCode(65533))) t = await ler('iso-8859-1');
  return Planilha.lerTexto(t);
}
$('p-arq').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  $('p-msg').className = 'aviso-txt'; $('p-msg').innerHTML = '<span class="giro"></span> Lendo ' + esc(f.name) + '…';
  try {
    if (f.size > 15e6) throw new Error('Arquivo grande demais (máximo 15 MB).');
    const d = Planilha.detectar(await lerArquivo(f));
    if (d.dados.length < 1) throw new Error('Não encontrei linhas de produtos no arquivo.');
    PV = { arquivo: f.name, d, mapa: Object.assign({}, d.mapa) }; $('pv-subst').checked = false;
    // Lista completa tira produtos do app: só o administrador
    $('pv-subst').closest('label').hidden = !pode('produtos');
    $('p-msg').textContent = ''; mostrarPrevia(true); desenharPrevia();
  } catch (err) { $('p-msg').className = 'aviso-txt erro'; $('p-msg').textContent = err.message; }
};
function desenharPrevia() {
  const { d, mapa } = PV;
  $('pv-arq').textContent = PV.arquivo + ' · ' + d.dados.length + ' linhas';
  $('pv-aviso').hidden = !d.aviso; $('pv-aviso').textContent = d.aviso;
  const op = (k) => `<select data-campo="${k}" aria-label="${Planilha.ROTULO[k]}"><option value="-1">Não usar</option>${d.colunas.map(c => `<option value="${c.i}"${mapa[k] === c.i ? ' selected' : ''}>${esc(c.titulo)}: ${esc(c.exemplo[0] || '')}</option>`).join('')}</select>`;
  $('pv-mapa').innerHTML = Planilha.CAMPOS.map(k => `<li><div class="linha-info pv-campo"><span class="txt"><strong>${Planilha.ROTULO[k]}${k === 'codigo' || k === 'nome' ? '' : ' <small>opcional</small>'}</strong>${op(k)}<small>${mapa[k] >= 0 ? 'Ex.: ' + esc((d.colunas.find(c => c.i === mapa[k]) || { exemplo: [] }).exemplo.join(' · ')) : k === 'estoque' ? 'Sem esta coluna, o estoque do sistema fica como estava.' : k === 'preco' ? 'Usado nas etiquetas. Sem esta coluna, os preços ficam como estavam.' : k === 'situacao' ? 'Com esta coluna, produtos inativos no Cloudfy ficam de fora.' : k === 'barras' ? 'Sem esta coluna, só os códigos de barras já cadastrados funcionam.' : k === 'grupo' ? 'Sem esta coluna, o grupo fica como estava.' : 'Obrigatória.'}</small></span></div></li>`).join('');
  let m, c, erro = '';
  try { m = Planilha.montar(d.dados, mapa); c = Planilha.comparar(m.itens, CAT); } catch (e) { erro = e.message; }
  $('pv-msg').textContent = erro; $('pv-ok').disabled = !!erro || !m || !m.itens.length;
  if (erro) { $('pv-kpis').innerHTML = ''; $('pv-alertas').innerHTML = ''; $('pv-novos-b').hidden = $('pv-alt-b').hidden = true; return; }
  PV.m = m; PV.novos = c.novos.map(p => p.c);
  const subst = $('pv-subst').checked;
  $('pv-kpis').innerHTML = `<div><b>${m.itens.length}</b><span>na lista</span></div><div><b>${c.novos.length}</b><span>novos</span></div><div><b>${c.alterados.length}</b><span>atualizados</span></div>` + (subst ? `<div><b class="${c.mantidos ? 'neg' : ''}">${c.mantidos}</b><span>saem do app</span></div>` : `<div><b>${c.mantidos}</b><span>ficam como estão</span></div>`);
  const al = [];
  if (m.inativos) al.push(`<p class="aviso-txt"><b>${m.inativos} produto(s) inativo(s) no Cloudfy</b> ficaram de fora do envio.</p>`);
  if (m.recusadas.length) al.push(`<p class="alerta"><b>${m.recusadas.length} linha(s) ignorada(s)</b> por falta de código ou nome válido. Ex.: ${m.recusadas.slice(0, 3).map(r => 'linha ' + r.linha + ' (' + esc(r.motivo) + ')').join('; ')}.</p>`);
  if (m.conflitos.length) al.push(`<p class="alerta"><b>${m.conflitos.length} código(s) de barras repetido(s)</b> em produtos diferentes. Ficou com o primeiro. Ex.: ${m.conflitos.slice(0, 3).map(x => esc(x.b) + ' em ' + esc(x.a) + ' e ' + esc(x.d)).join('; ')}.</p>`);
  if (m.recusadas.length > m.itens.length * 0.1) al.push('<p class="alerta">Muitas linhas foram ignoradas. Confira se as colunas de código e nome estão certas.</p>');
  $('pv-alertas').innerHTML = al.join('');
  const li = (p, extra) => `<li><div class="linha-info"><span class="txt"><strong>${esc(p.n)}</strong><small>${esc(p.c)}${extra ? ' · ' + esc(extra) : ''}</small></span></div></li>`;
  $('pv-novos-b').hidden = !c.novos.length; $('pv-novos-t').textContent = 'Novos (' + c.novos.length + ')';
  $('pv-novos').innerHTML = c.novos.slice(0, 15).map(p => li(p, p.b.length ? p.b.length + ' cód. de barras' : 'sem código de barras')).join('') + (c.novos.length > 15 ? `<li><div class="linha-info"><small>e mais ${c.novos.length - 15}</small></div></li>` : '');
  $('pv-alt-b').hidden = !c.alterados.length; $('pv-alt-t').textContent = 'Atualizados (' + c.alterados.length + ')';
  $('pv-alt').innerHTML = c.alterados.slice(0, 15).map(x => li(x.p, x.mud.join(', '))).join('') + (c.alterados.length > 15 ? `<li><div class="linha-info"><small>e mais ${c.alterados.length - 15}</small></div></li>` : '');
  $('pv-ok').textContent = c.novos.length || c.alterados.length || mapa.estoque >= 0 ? 'Gravar atualização' : 'Nada muda. Gravar mesmo assim';
}
$('pv-mapa').onchange = e => {
  const sel = e.target.closest('select[data-campo]'); if (!sel) return; const k = sel.dataset.campo, v = +sel.value;
  for (const x of Planilha.CAMPOS) if (x !== k && PV.mapa[x] === v && v >= 0) PV.mapa[x] = -1; // uma coluna, um campo
  PV.mapa[k] = v; desenharPrevia();
};
$('pv-subst').onchange = () => PV && desenharPrevia();
$('pv-cancel').onclick = () => { PV = null; mostrarPrevia(false); };
$('pv-ok').onclick = async () => {
  if (!PV || !PV.m) return;
  const subst = $('pv-subst').checked;
  if (subst) {
    const fora = CAT.filter(p => !PV.m.itens.some(x => x.c === p.c)).length;
    if (!(await dialogo({ titulo: 'Gravar como lista completa?', texto: 'Produtos que não estão no arquivo saem do app. A lista anterior fica guardada e o Desfazer traz de volta.', itens: [['No arquivo', PV.m.itens.length + ' produtos'], ['Saem do app', fora + ' produtos']], ok: 'Gravar e remover ' + fora, perigo: true }))) return;
  }
  ocupado($('pv-ok'), true); $('pv-msg').textContent = '';
  try {
    const j = await api('produtosAtualizar', { itens: PV.m.itens, temEstoque: PV.mapa.estoque >= 0, arquivo: PV.arquivo, substituir: subst });
    LS.del('versaoCat'); const c = await api('catalogo'); LS.set('cat', c.produtos); indexar(c.produtos);
    ocupado($('pv-ok'), false); toast(`Lista gravada: ${j.novos} novos, ${j.atualizados} atualizados` + (j.removidos ? `, ${j.removidos} removidos.` : `, ${j.mantidos} mantidos.`) + (j.precos ? ` Preço atualizado em ${j.precos}.` : ''), 5000);
    await prepProdutos();
    // na cozinha, produto novo pode virar insumo de requisição: oferece logo depois do envio
    const novos = (PV.novos || []).filter(cd => porCod[cd] && !INS.some(i => i.c === cd));
    if (cozinha() && novos.length) {
      LS.set('prodNovos', novos);
      if (await dialogo({ titulo: novos.length + (novos.length === 1 ? ' produto novo no cadastro' : ' produtos novos no cadastro'), texto: 'Algum deles é insumo que a cozinha ou o bar vão pedir? Você escolhe quais entram na lista de requisição.', itens: novos.slice(0, 6).map(cd => [porCod[cd].n, cd]).concat(novos.length > 6 ? [['e mais', String(novos.length - 6)]] : []), ok: 'Escolher insumos', cancelar: 'Agora não' })) { irProdutos('novos'); }
    }
  } catch (err) { ocupado($('pv-ok'), false); $('pv-msg').textContent = err.message; }
};
$('p-desfazer').onclick = async () => {
  if (!confirmarDuplo($('p-desfazer'), 'Toque de novo para desfazer')) return;
  ocupado($('p-desfazer'), true);
  try { const j = await api('produtosDesfazer'); LS.del('versaoCat'); const c = await api('catalogo'); LS.set('cat', c.produtos); indexar(c.produtos); toast('Lista anterior restaurada: ' + j.total + ' produtos.'); await prepProdutos(); }
  catch (err) { $('p-msg').className = 'aviso-txt erro'; $('p-msg').textContent = err.message; }
  ocupado($('p-desfazer'), false); $('p-desfazer').textContent = 'Desfazer a última atualização';
};
