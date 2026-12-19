/* Ethos Controle · Operação: nova transferência ou contagem, leitura (pistola, câmera, digitar), finalização e envio em segundo plano. */
'use strict';
/* ---------- nova contagem ---------- */
let NOVO = 'transferencia';
// origem, destino e local vêm dos locais de estoque da unidade
const opcoesLocais = (nome, marcado, sem) => UNI.locais.filter(l => l.id !== sem).map(l => `<label class="opcao"><input type="radio" name="${nome}" value="${esc(l.id)}"${l.id === marcado ? ' checked' : ''}><span><strong>${esc(l.nome)}</strong></span></label>`).join('');
function desenharDestinos() {
  const de = (document.querySelector('input[name=de]:checked') || {}).value;
  const atual = (document.querySelector('input[name=para]:checked') || {}).value;
  const outros = UNI.locais.filter(l => l.id !== de);
  $('n-para').innerHTML = opcoesLocais('para', outros.some(l => l.id === atual) ? atual : (outros[0] || {}).id, de);
  recolher($('n-para'), 'Escolher o destino');
}
function prepNovo(qual) {
  NOVO = qual; const t = qual === 'transferencia';
  $('n-tit').textContent = t ? 'Nova transferência' : 'Nova contagem';
  $('n-sub').textContent = t ? 'Entre locais de estoque' : 'Inventário';
  $('n-nome').value = '';
  $('n-local-bloco').hidden = t; $('n-dir-bloco').hidden = !t;
  $('n-de').innerHTML = opcoesLocais('de', (UNI.locais[0] || {}).id); desenharDestinos();
  $('n-local').innerHTML = opcoesLocais('local', UNI.locais.length === 1 ? UNI.locais[0].id : '');
  recolher($('n-de'), 'Escolher a origem'); recolher($('n-local'), 'Escolher o local');
  $('n-data').value = ''; $('n-msg').textContent = '';
  const m = LS.get('modo', ''); for (const r of document.querySelectorAll('input[name=modo]')) r.checked = r.value === m;
  // vindo de um bipe no Início: hoje e pistola já preenchidos, falta só o trajeto ou o local
  if (BIP_PEND) { $('n-data').value = isoLocal(new Date()); for (const r of document.querySelectorAll('input[name=modo]')) r.checked = r.value === 'pistola'; $('n-msg').textContent = 'O produto bipado entra como primeira leitura.'; }
  recolher($('n-modo'), 'Escolher como ler');
}
$('n-ir').onclick = async () => {
  const data = $('n-data').value;
  const local = (document.querySelector('input[name=local]:checked') || {}).value;
  const modo = (document.querySelector('input[name=modo]:checked') || {}).value;
  const de = (document.querySelector('input[name=de]:checked') || {}).value, para = (document.querySelector('input[name=para]:checked') || {}).value;
  const tipo = NOVO === 'transferencia' ? (de && para ? 'tr:' + de + '>' + para : '') : local ? 'inv:' + local : '';
  if (!data) { $('n-msg').textContent = 'Informe a data.'; $('n-data').focus(); return; }
  if (!tipo) { $('n-msg').textContent = NOVO === 'transferencia' ? 'Escolha a origem e o destino.' : 'Escolha o local: ' + UNI.locais.map(l => l.nome).join(', ') + '.'; return; }
  if (!modo) { $('n-msg').textContent = 'Escolha como vai ler os produtos.'; return; }
  ocupado($('n-ir'), true); $('n-msg').textContent = '';
  try { await abrirOperacao(tipo, data, modo, $('n-nome').value.trim()); } catch (e) { $('n-msg').textContent = e.message; BIP_PEND = null; }
  ocupado($('n-ir'), false);
};
// abre (ou entra na já aberta) e vai para a leitura; usado pela tela Nova e pelo bipe no Início
async function abrirOperacao(tipo, data, modo, nome) {
  const j = await api('abrir', { tipo, data, nome: nome || '' });
  LS.set('modo', modo); LS.set(tipo.startsWith('tr:') ? 'ultTr' : 'ultInv', tipo); LS.set('ultOp', tipo);
  ATUAL = { sessao: j.sessao, modo }; LS.set('atual', ATUAL);
  if (!LS.get('meus_' + j.sessao.id, null)) LS.set('meus_' + j.sessao.id, j.minhas || {});
  if (!ABERTAS.find(s => s.id === j.sessao.id)) { ABERTAS.push(j.sessao); LS.set('abertas', ABERTAS); }
  if (j.sessao.status === 'finalizada' || j.sessao.status === 'aprovada') { BIP_PEND = null; toast('Esta contagem já está ' + ST[j.sessao.status][0].toLowerCase() + '. Reabra para alterar.'); }
  else if (j.sessao.abertaPor !== AUTH.nome) toast('Você entrou na ' + titS(j.sessao) + ', aberta por ' + j.sessao.abertaPor + '. As leituras somam.');
  else if (ehTransf(j.sessao) && (j.sessao.lote || 1) > 1) toast(titS(j.sessao) + ' de ' + dataBR(j.sessao.data) + ' aberta.');
  location.hash = '#leitura';
}

/* ---------- leitura ---------- */
let ATUAL = LS.get('atual', null);
const SID = () => ATUAL && ATUAL.sessao.id;
const meus = () => LS.get('meus_' + SID(), {});
const ordem = () => LS.get('ord_' + SID(), []);
const fila = () => LS.get('fila', []);
// cada leitura guarda quem leu: depois de uma saída automática, as de outra pessoa esperam ela entrar de novo
const minha = l => !l.u || !AUTH || l.u === AUTH.nome;
let SEM_ESPACO = false;
// grava a fila; sem espaço, libera o cache do catálogo (baixado de novo depois) e tenta outra vez
function gravarFila(f) {
  if (LS.set('fila', f)) { SEM_ESPACO = false; return true; }
  for (const k of ['cat', 'versaoCat', 'hist', 'rcz', 'reqs']) LS.del(k);
  if (LS.set('fila', f)) { SEM_ESPACO = false; return true; }
  SEM_ESPACO = true; statusSync(); return false;
}

function entrarLeitura() {
  const s = ATUAL.sessao;
  const rq = ATUAL.req;
  $('r-tit').textContent = rq ? 'Requisição ' + rq.numero : titS(s);
  $('r-sub').textContent = rq ? 'Separação · pedida por ' + rq.criadaPor : dataBR(s.data).slice(0, 5) + ' · ' + subTipo(s.tipo);
  $('r-final').textContent = rq ? 'Liberar para a loja' : 'Terminei · Finalizar';
  const vl = document.querySelector('#v-leitura a.voltar'); vl.href = rq ? '#inicio' : '#inicio'; vl.lastChild.textContent = 'Voltar';
  ULT = null; ultimoVazio(); lista(); statusSync(); aplicarTrava(); atualizarCancelar();
  // produto bipado no Início entra como primeira leitura
  if (BIP_PEND && !rq && !travada()) { const v = BIP_PEND; BIP_PEND = null; setTimeout(() => ler(v, 'bipado no Início'), 60); } else BIP_PEND = null;
  $('r-ger').hidden = true;
  if (rq) { api('reqIniciar', { req: rq.id }, true).then(j => { if (!ATUAL || j.sessao.id !== s.id) return; ATUAL.req = j.requisicao; ATUAL.sessao = j.sessao; LS.set('atual', ATUAL); const m = meus(); if (!Object.keys(m).length && j.minhas && Object.keys(j.minhas).length) LS.set('meus_' + s.id, j.minhas); lista(); aplicarTrava(); }).catch(() => {}); return; }
  $('r-ger').hidden = !pode('gestao') || !!s.requisicao;
  $('r-txt').hidden = !podeTxt() || !!s.requisicao || s.status === 'excluida';
  api('sessao', { sessao: s.id }, true).then(j => {
    if (!ATUAL || j.sessao.id !== s.id) return;
    const mudou = ATUAL.sessao.status !== j.sessao.status;
    ATUAL.sessao = j.sessao; LS.set('atual', ATUAL);
    const m = meus(); if (!Object.keys(m).length && j.minhas && Object.keys(j.minhas).length) { LS.set('meus_' + s.id, j.minhas); lista(); }
    if (mudou || travada()) aplicarTrava(); atualizarCancelar();
  }).catch(() => {});
}
function atualizarCancelar() {
  const s = ATUAL && ATUAL.sessao; if (!s) return;
  const vazio = !Object.keys(meus()).length && !fila().some(l => l.s === s.id);
  // transferência em aberto: quem abriu pode excluir mesmo com produtos lidos
  const tr = ehTransf(s) && !s.requisicao;
  $('r-cancel').hidden = !(s.status === 'aberta' && (vazio || tr) && (s.abertaPor === AUTH.nome || AUTH.papel === 'admin'));
  $('r-cancel').textContent = tr ? 'Excluir esta transferência' : 'Cancelar esta contagem';
}
$('r-cancel').onclick = async () => {
  const s = ATUAL.sessao, tr = ehTransf(s), n = Object.keys(meus()).length;
  if (!(await dialogo({ titulo: tr ? 'Excluir ' + titS(s) + '?' : 'Cancelar esta contagem?', texto: tr ? (n ? 'Os ' + n + ' produtos lidos saem junto e nada vai para o Cloudfy. O administrador ainda consegue restaurar.' : 'Nada foi lido ainda. A transferência sai da lista.') : 'A contagem sai da lista.', ok: tr ? 'Excluir' : 'Cancelar contagem', cancelar: 'Voltar', perigo: true }))) return;
  try {
    const sid = SID();
    await api('cancelar', { sessao: sid });
    LS.set('fila', fila().filter(l => l.s !== sid)); // leituras ainda não enviadas desta operação não vão mais
    ABERTAS = ABERTAS.filter(x => x.id !== sid); LS.set('abertas', ABERTAS);
    ATUAL = null; LS.del('atual'); toast(tr ? 'Transferência excluída.' : 'Contagem cancelada.'); location.hash = '#inicio';
  } catch (e) { toast(e.message, { tipo: 'erro' }); }
};
const travada = () => !!(ATUAL && ['finalizada', 'aprovada', 'cancelada', 'excluida'].includes(ATUAL.sessao.status));
function aplicarTrava() {
  const t = travada();
  $('v-leitura').classList.toggle('travada', t);
  $('trava').hidden = !t; $('area-leitura').hidden = t;
  if (t) {
    pararCamera(); $('rodape-cam').hidden = true;
    const s = ATUAL.sessao, d = s.finalizadaEm ? new Date(s.finalizadaEm) : null;
    const bloq = fila().filter(l => l.s === s.id).length;
    const total = s.status === 'aprovada', adm = AUTH.papel === 'admin';
    $('trava-tit').textContent = ST[s.status][0];
    $('trava-txt').textContent = (total ? 'Aprovada por ' + (s.aprovadaPor || 'administrador') + '. Só o administrador pode reabrir.' : 'Finalizada por ' + (s.finalizadaPor || 'alguém da equipe') + (d && !isNaN(d) ? ' em ' + d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '') + '. Aguardando a aprovação do administrador. Para corrigir, reabra.') + (bloq ? ' Há ' + bloq + ' leitura(s) deste aparelho guardadas, enviadas ao reabrir.' : '');
    $('reabrir').hidden = (total && !adm) || !!s.requisicao || s.status === 'cancelada' || s.status === 'excluida';
    if (s.status === 'cancelada' || s.status === 'excluida') $('trava-txt').textContent = ST[s.status][0] + (s.canceladaPor ? ' por ' + s.canceladaPor : '') + '.' + (pode('gestao') && s.status === 'cancelada' ? ' Para restaurar, toque em Gerenciar, no canto de cima.' : '');
    if (s.requisicao) { $('trava-tit').textContent = total ? 'Recebida na loja' : 'Liberada para a loja'; $('trava-txt').textContent = total ? 'Transferência totalmente finalizada.' : 'Aguardando a loja confirmar o recebimento. Se a loja devolver para correção, a separação reabre aqui.'; }
    const g = pode('gestao') && !['cancelada', 'excluida'].includes(s.status);
    $('trava-adm').hidden = !g; $('t-txt').hidden = !(s.status === 'aprovada' || (s.status === 'finalizada' && !s.requisicao));
    $('t-txt').innerHTML = '<svg><use href="#i-baixar"/></svg>' + (s.status === 'aprovada' ? 'Baixar txt para o Cloudfy' : 'Aprovar e baixar txt');
    $('reabrir').classList.toggle('pri', !g);
    $('ultimo').className = 'ultimo'; $('ultimo').innerHTML = '';
    totaisEquipe();
  } else { $('lidos-tit').textContent = 'Lidos por você'; lista(); trocarModo(ATUAL.modo || 'pistola'); }
}
$('t-txt').onclick = async () => {
  const s = ATUAL && ATUAL.sessao; if (!s) return;
  if (s.status === 'finalizada' && !confirmarDuplo($('t-txt'), 'Toque de novo para aprovar e baixar')) return;
  ocupado($('t-txt'), true);
  try {
    if (s.status === 'finalizada') { const j = await api('aprovar', { sessao: s.id }); atualizarCaches(j.sessao); ATUAL.sessao = j.sessao; LS.set('atual', ATUAL); }
    await txtSessao(ATUAL.sessao, ATUAL.sessao.requisicao && ATUAL.req ? arqReq(ATUAL.req) : '');
  } catch (e) { toast(e.message, { tipo: 'erro' }); }
  ocupado($('t-txt'), false); aplicarTrava();
};
$('t-rev').onclick = () => abrirRevisao({ tipo: 'ses', s: ATUAL.sessao, volta: '#leitura' });
$('reabrir').onclick = async () => {
  if (!confirmarDuplo($('reabrir'), 'Toque de novo para reabrir')) return;
  ocupado($('reabrir'), true);
  try {
    const j = await api('reabrir', { sessao: SID() });
    ATUAL.sessao = j.sessao; LS.set('atual', ATUAL);
    const ab = ABERTAS.find(x => x.id === j.sessao.id); if (ab) Object.assign(ab, j.sessao); else ABERTAS.push(j.sessao); LS.set('abertas', ABERTAS);
    PENDENTES = PENDENTES.filter(x => x.id !== j.sessao.id); LS.set('pendentes', PENDENTES);
    LS.set('bloq', LS.get('bloq', []).filter(x => x !== j.sessao.id));
    toast('Contagem reaberta. Lembre de finalizar de novo ao terminar.'); aplicarTrava(); agendarEnvio(0);
  } catch (e) { toast(e.message, { tipo: 'erro' }); }
  ocupado($('reabrir'), false);
};
// bloqueada: mostra o total de toda a equipe, não só o deste aparelho
async function totaisEquipe() {
  const s = ATUAL.sessao; $('lidos-tit').textContent = 'Lido pela equipe';
  $('lista').innerHTML = esqueleto(3);
  try {
    const r = await api('resumo', { sessao: s.id }, true); if (!ATUAL || ATUAL.sessao.id !== s.id || !travada()) return;
    const ks = Object.keys(r.totais).filter(k => r.totais[k] > 0).sort((a, b) => nomeDe(a).localeCompare(nomeDe(b), 'pt'));
    const un = ks.reduce((a, k) => a + r.totais[k], 0);
    $('resumo').innerHTML = pl(ks.length, 'produto', 'produtos') + ' · ' + pl(un, 'unidade', 'unidades');
    $('lista').innerHTML = ks.length ? ks.map(k => `<li><div class="l-nome">${esc(nomeDe(k))}<small>${esc(k)}</small></div><div class="l-qt">${fq(r.totais[k])}</div></li>`).join('') : '<li class="vazio">Nenhum produto lido.</li>';
  } catch (e) { $('lista').innerHTML = '<li class="vazio">' + esc(e.message) + '</li>'; }
}
// manda os códigos não cadastrados desta operação para a gestão (total do aparelho; sem internet, vai na próxima leitura ou ao finalizar)
let NC_T = null;
function enviarNC(sid) {
  clearTimeout(NC_T);
  NC_T = setTimeout(() => { const nr = LS.get('nr_' + sid, {}); if (Object.keys(nr).length) api('naoCadastrados', { sessao: sid, codigos: nr }).catch(() => {}); }, 1500);
}
function ultimoVazio() { const u = $('ultimo'); u.className = 'ultimo'; u.innerHTML = '<div class="u-nome">Nenhuma leitura ainda</div><div class="u-det">O último produto lido aparece aqui</div><div class="u-qt"></div>'; }

/* forma de leitura */
function trocarModo(m) {
  ATUAL.modo = m; LS.set('atual', ATUAL); LS.set('modo', m);
  for (const b of document.querySelectorAll('#modos-leitura button')) b.setAttribute('aria-selected', b.dataset.modo === m);
  for (const p of ['pistola', 'camera', 'digitar']) $('p-' + p).hidden = p !== m;
  $('rodape-cam').hidden = m !== 'camera';
  if (m === 'camera') abrirCamera(); else pararCamera();
  if (m === 'pistola') { focarPistola(); setTimeout(focarPistola, 50); }
  if (m === 'digitar') setTimeout(() => $('dig').focus(), 50);
}
$('modos-leitura').onclick = e => { const b = e.target.closest('button[data-modo]'); if (b) trocarModo(b.dataset.modo); };

let ac = null;
function som(ok) {
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = ok ? 1250 : 210; o.type = ok ? 'sine' : 'square'; g.gain.value = .1; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + (ok ? .07 : .4)); } catch (e) {}
  try { navigator.vibrate && navigator.vibrate(ok ? 40 : [90, 60, 90]); } catch (e) {}
}
function mostrar(cls, nome, det, qt) {
  const u = $('ultimo'); u.className = 'ultimo ' + cls; u.innerHTML = `<div class="u-nome">${esc(nome)}</div><div class="u-det">${esc(det)}</div><div class="u-qt">${esc(qt)}</div>`;
  void u.offsetWidth; u.classList.add('pulso');
}
// subir: produto bipado vai para o topo da lista; ajustes pelo + e −, pela quantidade ou pela correção não mexem na posição
function registrar(c, q, lido, subir) {
  const f = fila(); f.push({ id: uid(), s: SID(), c, q, lido: lido || '', t: new Date().toISOString(), u: AUTH && AUTH.nome });
  if (!gravarFila(f)) { som(false); mostrar('err', 'Leitura não guardada', 'O celular está sem espaço. Não feche o app e chame a gestão.', '!'); return; }
  const m = meus(); m[c] = arred((m[c] || 0) + q); if (m[c] <= 0) delete m[c]; LS.set('meus_' + SID(), m);
  // só produto lido pela primeira vez entra no topo; somar, tirar ou informar quantidade não muda a posição
  if (q > 0 && (subir || !ordem().includes(c))) { const o = ordem().filter(k => k !== c); o.unshift(c); LS.set('ord_' + SID(), o.slice(0, 1000)); }
  lista(c); agendarEnvio(); atualizarCancelar();
}
function ler(valor, origem) {
  const v = String(valor).replace(/\s+/g, ''); if (!v || !ATUAL) return false;
  if (travada()) { som(false); toast('Contagem finalizada. Reabra para alterar.'); return false; }
  if (folhaAberta('tf')) return false;
  // embalagem (ex.: saco com 10 porções): o código vale várias unidades do produto
  const kit = kitDe(v);
  const q = kit ? kit.q : 1;
  const p = kit ? kit.p : achar(v);
  if (!p) {
    const k = 'nr_' + SID(); const nr = LS.get(k, {}); nr[v] = (nr[v] || 0) + 1; LS.set(k, nr);
    som(false); mostrar('err', 'Código não cadastrado', v + ' · separe o produto; a gestão foi avisada', '!'); lista(); enviarNC(SID()); return false;
  }
  registrar(p.c, q, v, true); som(true); ULT = { c: p.c, n: p.n, gr: p.gr, q, kit: kit ? kit.q : 0, origem: origem || '' };
  mostrar('ok', p.n, 'Cód. ' + p.c + ' · ' + p.gr + (q > 1 ? ' · ' + (kit && kit.emb ? kit.emb.n : 'embalagem') + ' = ' + fq(q) : '') + (origem ? ' · ' + origem : '') + ' · total ' + fq(meus()[p.c] || 0), '+' + fq(q));
  return true;
}
function painelPedido() {
  const rq = ATUAL && ATUAL.req; $('pedido').hidden = !rq; if (!rq) return;
  const m = meus(); let ok = 0;
  const linhas = rq.itens.map(i => { const l = m[i.c] || 0; const st = l >= i.q ? (l > i.q ? 'mais' : 'ok') : l ? 'parcial' : ''; if (l >= i.q) ok++; return `<li class="pd-${st || 'zero'}"><div class="l-nome">${esc(nomeDe(i.c))}<small>${esc(i.c)}${st === 'mais' ? ' · acima do pedido' : ''}</small></div><div class="l-qt">${l}<small>/${i.q}</small></div><div class="pd-ic">${st === 'ok' ? '✓' : ''}</div></li>`; });
  const extra = Object.keys(m).filter(c => m[c] > 0 && !rq.itens.some(i => i.c === c));
  for (const c of extra) linhas.push(`<li class="pd-extra"><div class="l-nome">${esc(nomeDe(c))}<small>${esc(c)} · não foi pedido</small></div><div class="l-qt">${m[c]}</div><div class="pd-ic">!</div></li>`);
  $('pedido-lista').innerHTML = linhas.join('');
  $('pedido-prog').innerHTML = `<b>${ok}</b> de <b>${rq.itens.length}</b> completos`;
}
function lista(destaque) {
  painelPedido();
  if (travada()) return;
  const m = meus(); const vistos = new Set();
  const ks = ordem().filter(k => m[k] > 0 && !vistos.has(k) && vistos.add(k));
  for (const k of Object.keys(m)) if (m[k] > 0 && !vistos.has(k)) ks.push(k);
  const un = ks.reduce((a, k) => a + m[k], 0);
  $('resumo').innerHTML = pl(ks.length, 'produto', 'produtos') + ' · ' + pl(un, 'unidade', 'unidades');
  $('lista').innerHTML = ks.length ? ks.map(k => `<li data-k="${esc(k)}" class="${k === destaque ? 'novo' : ''}"><div class="l-nome">${esc(nomeDe(k))}<small>${esc(k)}${porCod[k] ? ' · ' + esc(porCod[k].gr) : ''}</small></div><div class="l-qt" role="button" tabindex="0" aria-label="Editar quantidade" data-dica="Tocar para escrever a quantidade">${fq(m[k])}</div><div class="l-aj"><button class="l-x" data-x="${esc(k)}" aria-label="Tirar ${esc(nomeDe(k))} da lista" data-dica="Tirar da lista"><svg><use href="#i-lixo"/></svg></button><button data-c="${esc(k)}" data-q="-1" aria-label="Tirar um de ${esc(nomeDe(k))}">−</button><button data-c="${esc(k)}" data-q="1" aria-label="Somar um em ${esc(nomeDe(k))}">+</button></div></li>`).join('')
    : '<li class="vazio">Os produtos lidos aparecem aqui. Cada bipe leva o produto ao topo; toque no número para escrever a quantidade.</li>';
  const nr = LS.get('nr_' + SID(), {}); const nk = Object.keys(nr);
  $('nr-bloco').hidden = !nk.length; $('nr').textContent = nk.map(k => k + (nr[k] > 1 ? ' (' + nr[k] + 'x)' : '')).join(', ');
}
$('lista').onclick = e => {
  // tocar no número abre o teclado para escrever a quantidade total daquele produto
  const t = e.target.closest('.l-qt');
  if (t) {
    const c = t.closest('li').dataset.k; if (!c) return;
    if (travada()) { toast('Contagem finalizada. Reabra para alterar.'); return; }
    const atual = meus()[c] || 0;
    abrirTecladoPara(nomeDe(c), atual, n => {
      const d = arred(n - (meus()[c] || 0));
      if (d) { registrar(c, d, 'quantidade corrigida'); som(true); toast(nomeDe(c) + ': ' + fq(n) + (n === 1 ? ' unidade.' : ' unidades.'), { tipo: 'ok' }); }
    }, 'Quantidade total contada deste produto', 0);
    return;
  }
  // lixeira: tira o produto inteiro da lista (zera o que foi lido neste aparelho), com Desfazer
  const x = e.target.closest('button[data-x]');
  if (x) {
    if (travada()) { toast('Contagem finalizada. Reabra para alterar.'); return; }
    const c = x.dataset.x, q = meus()[c] || 0; if (!(q > 0)) return;
    registrar(c, -q, 'produto tirado da lista'); som(true);
    toast(nomeDe(c) + ' saiu da lista (' + fq(q) + ').', { acao: { texto: 'Desfazer', fn: () => { registrar(c, q, 'desfeito'); } }, ms: 6000 });
    return;
  }
  const b = e.target.closest('button[data-c]'); if (!b) return; const c = b.dataset.c, q = +b.dataset.q;
  if (travada()) { toast('Contagem finalizada. Reabra para alterar.'); return; }
  if (q < 0 && !(meus()[c] > 0)) return;
  registrar(c, q, 'ajuste manual'); som(true);
};
/* quantidade de uma leitura: toque no número do último lido */
let ULT = null, TF = '';
let TF_CB = null, TF_MIN = 1, TF_VAZIO = null;
function abrirTecladoPara(nome, q, cb, rotulo, minimo) {
  // q === null: visor começa com "–"; confirmar em branco mantém o valor de TF_VAZIO
  TF = ''; TF_CB = cb; TF_MIN = minimo === 0 ? 0 : 1; TF_VAZIO = null; $('tf-nome').textContent = nome; $('tf-visor').textContent = q === null ? '–' : fq(q);
  // vírgula para quantidades em kg nas unidades de cozinha; na loja tudo é unidade
  const vir = $('tf-teclas').querySelector('[data-k="C"],[data-k=","]'); if (vir) { vir.dataset.k = cozinha() ? ',' : 'C'; vir.textContent = cozinha() ? ',' : 'Limpar'; }
  $('tf-rot').textContent = rotulo || 'Quantas unidades nesta leitura?';
  abrirFolha('tf'); if (document.activeElement) document.activeElement.blur();
}
function abrirTeclado() {
  if (!ULT || travada()) return;
  // o bipe já contou 1; o visor começa vazio e o número digitado vira a quantidade desta leitura.
  // Em branco, cancelar ou fechar: continua valendo o que já estava (1 no bipe simples).
  // na embalagem, o número digitado é de embalagens (4 sacos de 10 = 40 unidades)
  const kit = ULT.kit > 1 ? ULT.kit : 0;
  abrirTecladoPara(ULT.n, null, x => {
    const n = kit ? arred(x * kit) : x;
    const d = n - ULT.q;
    if (d) { registrar(ULT.c, d, 'quantidade informada'); ULT.q = n; som(true); }
    mostrar('ok', ULT.n, 'Cód. ' + ULT.c + ' · ' + ULT.gr + ' · leitura de ' + fq(n) + (n === 1 ? ' unidade' : ' unidades') + ' · total ' + fq(meus()[ULT.c] || 0), '+' + fq(n));
  }, kit ? 'Quantas embalagens de ' + fq(kit) + '? Em branco, fica ' + fq(ULT.q / kit) + (ULT.q / kit === 1 ? ' embalagem.' : ' embalagens.') : 'Quantas unidades nesta leitura? Em branco, fica ' + fq(ULT.q) + '.');
  TF_VAZIO = ULT.q;
}
function fecharTeclado() {
  fecharFolha('tf');
  if (ATUAL && ATUAL.modo === 'digitar' && !$('v-leitura').hidden) { setTimeout(() => $('dig').focus({ preventScroll: true }), 30); return; }
  focarPistola(); setTimeout(focarPistola, 30);
}
function tecla(k) {
  if (k === 'C') TF = '';
  else if (k === 'B') TF = TF.slice(0, -1);
  else if (k === ',') { if (!TF.includes(',')) TF = (TF || '0') + ','; }
  else if (TF.includes(',') ? TF.split(',')[1].length < 3 : TF.length < 5) TF = (TF === '0' ? '' : TF) + k;
  $('tf-visor').textContent = TF || (TF_VAZIO !== null ? '–' : '0');
}
async function confirmarQtd() {
  if (!TF && TF_VAZIO !== null) { fecharTeclado(); return; } // em branco: fica como estava
  const n = arred(parseFloat(String(TF || $('tf-visor').textContent).replace(',', '.')));
  if (!(n >= TF_MIN) && !(TF_MIN === 1 && n > 0 && cozinha())) { toast(TF_MIN ? 'Informe pelo menos 1. Para retirar, use o − na lista.' : 'Informe a quantidade.'); return; }
  // número fora do comum quase sempre é código de barras que caiu no campo: pede confirmação
  if (n >= 1000 && !(await dialogo({ titulo: 'Confirmar ' + fq(n) + '?', texto: 'É uma quantidade alta para um produto. Se foi um código de barras lido por engano, toque em Corrigir.', ok: 'Confirmar ' + fq(n), cancelar: 'Corrigir' }))) { TF = ''; $('tf-visor').textContent = TF_VAZIO !== null ? '–' : '0'; return; }
  const cb = TF_CB; fecharTeclado(); if (cb) cb(n);
}
$('ultimo').onclick = () => { if ($('ultimo').classList.contains('ok')) abrirTeclado(); };
$('tf-teclas').onclick = e => { const b = e.target.closest('button[data-k]'); if (b) tecla(b.dataset.k); };
$('tf-ok').onclick = confirmarQtd;
$('tf-cancel').onclick = fecharTeclado;
$('tf').onclick = e => { if (e.target === $('tf')) fecharTeclado(); };
// a pistola digita o código inteiro em poucos milissegundos; se isso acontecer com o teclado de quantidade aberto,
// o código é descartado e a quantidade volta ao que estava, em vez de virar um número como 10539
const TF_RAJ = { ini: 0, ult: 0, n: 0, antes: '' };
document.addEventListener('keydown', e => {
  if (!folhaAberta('tf') || DLG) return;
  const agora = performance.now();
  if (/^[0-9]$/.test(e.key)) {
    if (agora - TF_RAJ.ult > 60) { TF_RAJ.ini = agora; TF_RAJ.n = 0; TF_RAJ.antes = TF; }
    TF_RAJ.n++; TF_RAJ.ult = agora; tecla(e.key); e.preventDefault();
  }
  else if (e.key === 'Backspace') { tecla('B'); e.preventDefault(); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    if (TF_RAJ.n >= 4 && agora - TF_RAJ.ult < 80 && (TF_RAJ.ult - TF_RAJ.ini) / (TF_RAJ.n - 1) < 45) {
      TF = TF_RAJ.antes; $('tf-visor').textContent = TF || (TF_VAZIO !== null ? '–' : '0'); TF_RAJ.n = 0; som(false);
      toast('Código bipado com a quantidade aberta. Confirme a quantidade e bipe de novo.', { tipo: 'aviso' });
      return;
    }
    TF_RAJ.n = 0; confirmarQtd();
  }
  else if (e.key === 'Escape') fecharTeclado();
});

$('r-txt').onclick = async () => { if (!ATUAL) return; const b = $('r-txt'); ocupado(b, true); try { await enviar().catch(() => {}); await txtSessao(ATUAL.sessao); } catch (e) { toast(e.message, { tipo: 'erro' }); } ocupado(b, false); };

// tocar no título dá (ou troca) o nome da operação; vale para todos os aparelhos
$('r-tit').onclick = async () => {
  if (!ATUAL || ATUAL.req) return;
  const s = ATUAL.sessao;
  const n = await dialogo({ titulo: 'Nome da operação', texto: 'Ex.: Inventário de Brutos. Em branco, volta ao nome padrão.', campo: { valor: s.nome || '', dica: titS(Object.assign({}, s, { nome: '' })) }, ok: 'Salvar' });
  if (n === false) return;
  try {
    const j = await api('renomear', { sessao: s.id, nome: n });
    s.nome = j.sessao.nome; LS.set('atual', ATUAL);
    const a = ABERTAS.find(x => x.id === s.id); if (a) { a.nome = s.nome; LS.set('abertas', ABERTAS); }
    $('r-tit').textContent = titS(s); toast('Nome salvo: ' + titS(s), { tipo: 'ok' });
  } catch (e) { toast(e.message, { tipo: 'erro' }); }
};
$('r-tit').onkeydown = e => { if (e.key === 'Enter') $('r-tit').click(); };

/* finalizar */
$('r-final').onclick = () => { location.hash = '#finalizar'; };
async function prepFinalizar() {
  pararCamera();
  const s = ATUAL.sessao;
  $('f-sub').textContent = nomeS(s) + ' · ' + dataBR(s.data);
  $('f-tit').textContent = ATUAL.req ? 'Requisição ' + ATUAL.req.numero : titS(s);
  $('f-ok').textContent = ATUAL.req ? 'Confirmar e liberar para a loja' : 'Confirmar e finalizar';
  const nr = LS.get('nr_' + s.id, {}), nk = Object.keys(nr);
  $('f-nr').hidden = !nk.length; $('f-nr-ok').checked = false;
  $('f-nr-lista').textContent = nk.map(k => k + (nr[k] > 1 ? ' (' + nr[k] + 'x)' : '')).join(', '); $('f-det').textContent = 'Data ' + dataBR(s.data) + ' · carregando resumo…'; $('f-un').textContent = '';
  $('f-lista').innerHTML = esqueleto(4); $('f-pessoas').textContent = ''; $('f-ok').disabled = true; F_PRONTO = false; $('f-pend').textContent = '';
  if (fila().some(l => minha(l) && l.s === s.id)) {
    $('f-pend').textContent = 'Enviando as últimas leituras…';
    await enviar();
    if (fila().some(l => minha(l) && l.s === s.id)) { $('f-pend').textContent = 'Há leituras que ainda não chegaram ao servidor. Verifique a internet e tente de novo.'; $('f-det').textContent = 'Data ' + dataBR(s.data); return; }
    $('f-pend').textContent = '';
  }
  try {
    const r = await api('resumo', { sessao: s.id });
    if (r.sessao.status !== 'aberta') { $('f-pend').textContent = 'Esta contagem já foi ' + r.sessao.status + ' por ' + r.sessao.finalizadaPor + '. Para alterar, volte e toque em Reabrir.'; ATUAL.sessao = r.sessao; LS.set('atual', ATUAL); return; }
    const ks = Object.keys(r.totais).filter(k => r.totais[k] > 0).sort((a, b) => nomeDe(a).localeCompare(nomeDe(b), 'pt'));
    const un = ks.reduce((a, k) => a + r.totais[k], 0);
    $('f-det').textContent = `Data ${dataBR(s.data)} · ${ks.length} produtos`; $('f-un').textContent = un;
    const pu = Object.entries(r.porUsuario).filter(x => x[1] > 0);
    $('f-pessoas').textContent = pu.length > 1 ? 'Leituras de toda a equipe: ' + pu.map(([u, q]) => `${u} ${q}`).join(', ') + '.' : '';
    $('f-lista').innerHTML = ks.length ? ks.map(k => `<li><div class="l-nome">${esc(nomeDe(k))}<small>${esc(k)}</small></div><div class="l-qt">${fq(r.totais[k])}</div><div></div></li>`).join('') : '<li class="vazio">Nenhum produto lido nesta contagem.</li>';
    F_PRONTO = ks.length > 0; liberarFinalizar();
  } catch (e) { $('f-pend').textContent = e.message; }
}
let F_PRONTO = false;
function liberarFinalizar() { $('f-ok').disabled = !F_PRONTO || (!$('f-nr').hidden && !$('f-nr-ok').checked); }
$('f-nr-ok').onchange = liberarFinalizar;
$('f-ok').onclick = async () => {
  const s = ATUAL.sessao; ocupado($('f-ok'), true);
  try {
    const nr = LS.get('nr_' + s.id, {});
    // códigos não cadastrados vão para a gestão vincular ao produto certo
    if (Object.keys(nr).length) await api('naoCadastrados', { sessao: s.id, codigos: nr }).catch(() => {});
    LS.del('nr_' + s.id);
    if (ATUAL.req) {
      const q = await api('reqLiberar', { req: ATUAL.req.id });
      const k = REQS.findIndex(x => x.id === q.requisicao.id); if (k >= 0) REQS[k] = q.requisicao; LS.set('reqs', REQS);
      ATUAL = null; LS.del('atual'); ocupado($('f-ok'), false);
      toast('Requisição ' + q.requisicao.numero + ' liberada para a loja.' + (q.requisicao.faltas.length ? ' Faltaram ' + q.requisicao.faltas.length + ' produtos.' : ''));
      location.hash = '#inicio'; atualizarInicio(); return;
    }
    const j = await api('finalizar', { sessao: s.id });
    const ab = ABERTAS.find(x => x.id === s.id); if (ab) Object.assign(ab, j.sessao); LS.set('abertas', ABERTAS);
    ATUAL = null; LS.del('atual'); ocupado($('f-ok'), false);
    toast(titS(s) + ' de ' + dataBR(s.data) + ': finalizado parcialmente. Aguardando aprovação.');
    location.hash = '#inicio'; atualizarInicio();
  } catch (e) { $('f-pend').textContent = e.message; ocupado($('f-ok'), false); }
};

/* pistola */
function focarPistola() { if (!$('v-leitura').hidden && !folhaAberta('tf') && ATUAL && ATUAL.modo === 'pistola') $('codigo').focus({ preventScroll: true }); }
const estadoPistola = ativo => { $('pistola-caixa').classList.toggle('ativo', ativo); $('pistola-txt').textContent = ativo ? 'Pronto para bipar' : 'Toque aqui para ativar a pistola'; };
$('codigo').addEventListener('focus', () => estadoPistola(true));
$('codigo').addEventListener('blur', () => estadoPistola(false));
$('codigo').addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== 'Tab') return; e.preventDefault(); const v = e.target.value; e.target.value = ''; ler(v, 'pistola'); });
document.addEventListener('click', () => setTimeout(() => { const a = document.activeElement; if (!a || a === document.body) focarPistola(); }, 0));

/* digitar: tudo pelo teclado. Enter escolhe o produto, digita a quantidade, Enter soma.
   Produto que aparece em mais de uma estante: buscar de novo e informar só a quantidade desta estante; o app soma ao que já foi contado. */
let DIG_RES = [], DIG_SEL = 0;
function buscarDig() {
  const raw = $('dig').value.trim(), t = raw.toUpperCase().split(/\s+/).filter(Boolean);
  const exato = raw ? achar(raw.replace(/\s+/g, '')) : null;
  DIG_RES = t.length ? [...(exato ? [exato] : []), ...CAT.filter(p => p !== exato && t.every(w => p.n.toUpperCase().includes(w) || p.c === w))].slice(0, 30) : [];
  DIG_SEL = 0; desenharDig();
}
function desenharDig() {
  const m = meus();
  $('qres').innerHTML = DIG_RES.length ? DIG_RES.map((p, i) => `<li><button data-c="${esc(p.c)}" class="${i === DIG_SEL ? 'sel' : ''}" role="option" aria-selected="${i === DIG_SEL}">${esc(p.n)} <small>· ${esc(p.c)} · ${esc(p.gr)}</small>${m[p.c] ? `<span class="etq">já contado ${m[p.c]}</span>` : ''}</button></li>`).join('')
    : $('dig').value.trim() ? '<li class="ajuda">Nenhum produto encontrado. Enter registra como código não cadastrado.</li>' : '';
  const sel = $('qres').querySelector('.sel'); if (sel) sel.scrollIntoView({ block: 'nearest' });
}
function escolherDig(p) {
  if (!ATUAL) return;
  if (travada()) { som(false); toast('Contagem finalizada. Reabra para alterar.'); return; }
  const ja = meus()[p.c] || 0;
  abrirTecladoPara(p.n, 1, n => {
    registrar(p.c, n, 'digitado'); som(true); ULT = { c: p.c, n: p.n, gr: p.gr, q: n, origem: 'digitado' };
    mostrar('ok', p.n, 'Cód. ' + p.c + ' · total ' + fq(meus()[p.c] || 0) + (ja ? ' (já tinha ' + fq(ja) + ')' : ''), '+' + fq(n));
    $('dig').value = ''; DIG_RES = []; desenharDig();
  }, ja ? 'Quantas unidades aqui? Já contado: ' + ja + '. O app soma.' : 'Quantas unidades?');
}
$('dig').oninput = buscarDig;
$('dig').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!DIG_RES.length) return; e.preventDefault(); DIG_SEL = (DIG_SEL + (e.key === 'ArrowDown' ? 1 : -1) + DIG_RES.length) % DIG_RES.length; desenharDig(); return; }
  if (e.key === 'Escape') { $('dig').value = ''; DIG_RES = []; desenharDig(); return; }
  if (e.key !== 'Enter') return; e.preventDefault();
  if (DIG_RES[DIG_SEL]) escolherDig(DIG_RES[DIG_SEL]);
  else if ($('dig').value.trim()) { ler($('dig').value, 'digitado'); $('dig').value = ''; }
});
$('qres').onclick = e => { const b = e.target.closest('button[data-c]'); if (b && porCod[b.dataset.c]) escolherDig(porCod[b.dataset.c]); };

/* câmera */
let CAM_ABRINDO = false, CAM_FALHOU = false;
let CAM = null, armado = false, armadoT = null, ultimoCod = '', ultimoVisto = 0, ultimaLeitura = 0;
let libCam = null;
const carregarLib = () => libCam || (libCam = new Promise((ok, err) => { if (window.Html5Qrcode) return ok(); const s = document.createElement('script'); s.src = 'vendor/html5-qrcode.min.js'; s.onload = ok; s.onerror = () => { libCam = null; err(); }; document.head.appendChild(s); }));
$('continuo').checked = LS.get('continuo', false);
$('continuo').onchange = () => { LS.set('continuo', $('continuo').checked); atualizarCamUI(); };
function atualizarCamUI() {
  const cont = $('continuo').checked;
  $('ler').hidden = cont;
  $('rodape-cam').hidden = cont || !ATUAL || ATUAL.modo !== 'camera';
  $('visor').classList.toggle('lendo', !!CAM && (cont || armado));
  $('visor-carr').hidden = !!CAM || !CAM_ABRINDO;
  $('visor-dica').textContent = !CAM ? (CAM_FALHOU ? 'Câmera indisponível. Toque em Ler código para tentar de novo.' : 'Abrindo a câmera…') : cont ? 'Leitura contínua: aponte para cada etiqueta. Para repetir o mesmo produto, afaste e aponte de novo.' : armado ? 'Lendo… aponte para a etiqueta' : 'Toque em Ler código e aponte para a etiqueta';
}
async function abrirCamera() {
  if (CAM) { atualizarCamUI(); return; }
  CAM_ABRINDO = true; CAM_FALHOU = false; atualizarCamUI();
  try { await carregarLib(); } catch (e) { CAM_ABRINDO = false; CAM_FALHOU = true; atualizarCamUI(); mostrar('err', 'Leitor da câmera não carregou', 'Verifique a internet e tente de novo', '!'); return; }
  if (!ATUAL || ATUAL.modo !== 'camera' || $('v-leitura').hidden) { CAM_ABRINDO = false; return; }
  const F = window.Html5QrcodeSupportedFormats;
  const cam = new Html5Qrcode('reader', { verbose: false, formatsToSupport: [F.CODE_128, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_39, F.ITF], experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
  CAM = cam;
  // resolução alta e foco contínuo: etiquetas pequenas (como as do Micale, com 2 a 3 cm de código) não são lidas em 640 px
  const cfg = { fps: 12, aspectRatio: 1.333334, qrbox: (w, h) => ({ width: Math.floor(w * .85), height: Math.max(60, Math.floor(Math.min(h * .5, 170))) }) };
  const alta = Object.assign({ videoConstraints: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, advanced: [{ focusMode: 'continuous' }] } }, cfg);
  try {
    try { await cam.start({ facingMode: 'environment' }, alta, lidoCamera, () => {}); }
    catch (e1) { await cam.start({ facingMode: 'environment' }, cfg, lidoCamera, () => {}); } // aparelho que recusa a resolução alta
    try { const z = cam.getRunningTrackCameraCapabilities().zoomFeature(); if (z.isSupported() && z.max() >= 1.5) await z.apply(Math.min(1.5, z.max())); } catch (e2) {} // aproxima sem precisar encostar o celular
  }
  catch (e) { CAM = null; CAM_FALHOU = true; mostrar('err', 'Não foi possível abrir a câmera', 'Permita o acesso à câmera para este site nas configurações do navegador', '!'); }
  if (CAM !== cam) { try { await cam.stop(); cam.clear(); } catch (e) {} }
  CAM_ABRINDO = false; atualizarCamUI();
}
function armar() {
  if (!CAM) { abrirCamera(); return; }
  armado = true; clearTimeout(armadoT); atualizarCamUI();
  armadoT = setTimeout(() => { if (armado) { armado = false; atualizarCamUI(); toast('Nenhum código lido. Aproxime a etiqueta e toque em Ler código de novo.'); } }, 8000);
}
$('ler').onclick = armar;
$('visor').onclick = () => { if (!$('continuo').checked) armar(); };
function lidoCamera(txt) {
  const v = String(txt).trim(), agora = Date.now();
  if ($('continuo').checked) {
    if (v === ultimoCod && agora - ultimoVisto < 1300) { ultimoVisto = agora; return; }
    if (agora - ultimaLeitura < 450) return;
  } else if (!armado) return;
  armado = false; clearTimeout(armadoT);
  ultimoCod = v; ultimoVisto = agora; ultimaLeitura = agora;
  ler(v, 'câmera');
  const vz = $('visor'); vz.classList.add('lido'); setTimeout(() => { vz.classList.remove('lido'); atualizarCamUI(); }, 400);
}
async function pararCamera() {
  armado = false; clearTimeout(armadoT);
  if (!CAM) return; const c = CAM; CAM = null;
  try { await c.stop(); c.clear(); } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pararCamera(); else if (ATUAL && ATUAL.modo === 'camera' && !$('v-leitura').hidden) abrirCamera(); });

/* ---------- envio em segundo plano ---------- */
let timer = null, enviando = false;
function agendarEnvio(ms) { clearTimeout(timer); timer = setTimeout(enviar, ms == null ? 1500 : ms); statusSync(); }
let SYNC_ERRO = false;
function statusSync(erro) {
  if (erro !== undefined) SYNC_ERRO = !!erro;
  const todas = fila(), f = todas.filter(minha), n = f.length, outras = todas.length - n;
  for (const el of [$('sync-1'), $('sync-2')]) { el.className = 'sync' + (SYNC_ERRO && n ? ' off' : n ? ' pend' : ''); el.textContent = el.id === 'sync-2' ? (SYNC_ERRO ? 'Offline · ' : '') + n : SYNC_ERRO && n ? 'Sem conexão · ' + n : n ? n + ' para enviar' : 'Em dia'; el.title = n ? n + ' leitura(s) aguardando envio' : ''; }
  $('sync-2').hidden = !n;
  const velha = n ? Math.min(...f.map(l => Date.parse(l.t) || Date.now())) : 0;
  const min = velha ? Math.floor((Date.now() - velha) / 60000) : 0;
  const donos = [...new Set(todas.filter(l => !minha(l)).map(l => l.u))].join(', ');
  $('conta-sync-txt').textContent = (n ? n + ' leitura(s) aguardando envio' + (min ? ' há ' + min + ' min' : '') : 'Todas as suas leituras chegaram ao servidor') + (outras ? '. ' + outras + ' de ' + donos + ' aguardam essa pessoa entrar neste aparelho' : '');
  const txt = SEM_ESPACO ? 'O celular está sem espaço: leituras novas não estão sendo guardadas. Não feche o app e chame a gestão.'
    : n && min >= 10 ? 'Há ' + n + ' leitura(s) não enviada(s) há ' + min + ' minutos. Verifique a internet e não feche nem limpe o navegador até o envio.' : '';
  for (const a of [$('alerta-1'), $('alerta-2')]) { a.hidden = !txt; a.textContent = txt; }
  const b = document.querySelector('#abas a[data-aba="conta"] .badge'); if (b) { b.hidden = !n; b.textContent = n ? '!' : ''; }
  $('avatar-ponto').hidden = !n;
}
setInterval(() => statusSync(), 60000);
async function enviar() {
  if (enviando || !AUTH || AUTH.trocar) return; const f = fila().filter(minha); if (!f.length) { statusSync(); return; }
  enviando = true; let erro = false;
  const porSes = {}; for (const l of f) (porSes[l.s] = porSes[l.s] || []).push(l);
  const bloq = LS.get('bloq', []);
  for (const s of Object.keys(porSes)) {
    if (bloq.includes(s) && !(SID() === s && !travada())) continue;
    try {
      const j = await api('enviar', { sessao: s, leituras: porSes[s].slice(0, 200), agora: Date.now() }, true);
      const ok = new Set(j.recebidos); gravarFila(fila().filter(l => !ok.has(l.id)));
      if (bloq.includes(s)) LS.set('bloq', LS.get('bloq', []).filter(x => x !== s));
    } catch (e) {
      if (e.message === 'CONTAGEM_FINALIZADA') {
        const b = LS.get('bloq', []); if (!b.includes(s)) { b.push(s); LS.set('bloq', b); }
        if (SID() === s) { ATUAL.sessao.status = 'finalizada'; LS.set('atual', ATUAL); if (!$('v-leitura').hidden) aplicarTrava(); }
        toast('A contagem foi finalizada por outra pessoa. Suas últimas leituras ficaram guardadas: reabra para enviar.');
      } else if (/já foi/.test(e.message)) {
        // a operação foi cancelada ou excluída: as leituras não têm para onde ir. Ficam registradas e o aviso sai sempre.
        const perdidas = fila().filter(l => l.s === s), ses = ABERTAS.find(x => x.id === s), nomeS = ses ? titS(ses) : 'uma operação';
        const reg = LS.get('descartadas', []); reg.unshift({ s, nome: nomeS, n: perdidas.length, motivo: e.message, em: new Date().toISOString(), itens: perdidas.map(l => [l.c, l.q]) }); LS.set('descartadas', reg.slice(0, 30));
        toast(perdidas.length + ' leitura(s) de ' + nomeS + ' não entraram: ' + e.message, { tipo: 'aviso', ms: 10000 });
        gravarFila(fila().filter(l => l.s !== s));
        for (const k of ['meus_', 'ord_', 'nr_']) LS.del(k + s);
        ABERTAS = ABERTAS.filter(x => x.id !== s); LS.set('abertas', ABERTAS);
        if (SID() === s) { ATUAL = null; LS.del('atual'); location.hash = '#inicio'; }
      } else erro = true;
    }
  }
  enviando = false; statusSync(erro);
  const b2 = LS.get('bloq', []);
  if (fila().some(l => minha(l) && !b2.includes(l.s))) agendarEnvio(erro ? 8000 : 300);
}
window.addEventListener('online', () => agendarEnvio(0));
setInterval(() => { const b = LS.get('bloq', []); if (fila().some(l => minha(l) && !b.includes(l.s))) agendarEnvio(0); }, 20000);
$('n-de').addEventListener('change', desenharDestinos);
