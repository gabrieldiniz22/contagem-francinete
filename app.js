(function () {
'use strict';
const API = (window.CONFIG || {}).API_URL;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem('cf_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('cf_' + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem('cf_' + k); } catch (e) {} }
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const TIPOS = { transferencia: ['Transferência', 'Estoque para Loja'], transf_retorno: ['Transferência', 'Loja para Estoque'], inv_loja: ['Contagem', 'Loja'], inv_estoque: ['Contagem', 'Estoque Padrão'] };
const nomeTipo = t => (TIPOS[t] || [t, ''])[0] + ' · ' + (TIPOS[t] || ['', ''])[1];
const ST = { aberta: ['Em aberto', 'st-aberta'], finalizada: ['Finalizado parcialmente', 'st-parcial'], aprovada: ['Totalmente finalizada', 'st-total'], cancelada: ['Cancelada', 'st-cancelada'], excluida: ['Excluída', 'st-cancelada'] };
const pill = s => { const x = ST[s.status] || [s.status, '']; return `<span class="st ${x[1]}">${x[0]}</span>`; };
const PODE = { requisitar: ['admin', 'gerente', 'vendedora', 'colaborador'], separar: ['admin', 'gerente', 'estoquista', 'colaborador'], receber: ['admin', 'gerente', 'vendedora', 'colaborador'], contar: ['admin', 'gerente', 'estoquista', 'vendedora', 'colaborador'], gestao: ['admin', 'gerente'], produtos: ['admin'], acessos: ['admin'] };
const pode = a => !!(AUTH && PODE[a].includes(AUTH.papel));
const PAPEIS = [['admin', 'Administrador', 'Tudo, inclusive produtos e acessos'], ['gerente', 'Gerente', 'Operação, aprovação e arquivo do Cloudfy'], ['estoquista', 'Estoquista', 'Separa requisições, faz transferências e contagens'], ['vendedora', 'Vendedora', 'Pede ao estoque, recebe e faz contagens'], ['colaborador', 'Colaborador', 'Toda a operação, sem aprovação']];
const nomePapel = p => (PAPEIS.find(x => x[0] === p) || [p, 'Equipe'])[1];
const REQST = { pendente: ['Pedida', 'st-aberta'], em_separacao: ['Em separação', 'st-parcial'], liberada: ['A caminho da loja', 'st-roxo'], recebida: ['Recebida', 'st-total'], cancelada: ['Cancelada', 'st-cancelada'], excluida: ['Excluída', 'st-cancelada'] };
const reqPill = q => { const x = REQST[q.status] || [q.status, '']; return `<span class="st ${x[1]}">${x[0]}</span>`; };
const ehTransf = s => String(s.tipo || '').indexOf('transf') === 0;
const titS = s => (TIPOS[s.tipo] || [s.tipo])[0] + (ehTransf(s) ? ' ' + (s.lote || 1) : '');
const nomeS = s => titS(s) + ' · ' + (TIPOS[s.tipo] || ['', ''])[1];
const dataBR = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
const grupo = g => { const u = String(g).toUpperCase(); for (const [k, v] of [['BARRO', 'Barro'], ['MADEIRA', 'Madeira'], ['CACHACA', 'Cachaças'], ['DOCES', 'Doces'], ['BALAS', 'Balas'], ['PIMENTA', 'Pimentas'], ['MINIATURA', 'Miniaturas'], ['PANOS', 'Panos'], ['PANELA', 'Panelas'], ['FRIOS', 'Frios'], [' MEL', 'Mel']]) if (u.includes(k)) return v; return g && /^[A-ZÀ-ú][a-zà-ú]/.test(g) ? g : 'Outros'; };
let toastT = null;
function toast(t, ms) {
  const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  toastT = setTimeout(() => { el.classList.remove('on'); toastT = setTimeout(() => { el.hidden = true; }, 350); }, ms || 3400);
}
/* carregamento: barra no topo enquanto espera o servidor, anel dentro do botão tocado, esqueletos nas listas */
let EMVOO = 0, progT = null;
function progresso(d) {
  EMVOO = Math.max(0, EMVOO + d); clearTimeout(progT);
  if (EMVOO) progT = setTimeout(() => $('progresso').classList.add('on'), 150); else $('progresso').classList.remove('on');
}
function ocupado(btn, on) { if (!btn) return; btn.classList.toggle('carregando', !!on); btn.disabled = !!on; btn.setAttribute('aria-busy', on ? 'true' : 'false'); }
const esqueleto = n => Array.from({ length: n }, () => '<li class="esq" aria-hidden="true"><div class="linha-esq"><span class="esq-ic"></span><div><span class="esq-l t"></span><span class="esq-l s"></span></div></div></li>').join('');
/* folhas que sobem da base (teclado de quantidade e Movimentar) */
const folhaAberta = id => $(id).classList.contains('on');
function abrirFolha(id) { const f = $(id); f.hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => f.classList.add('on'))); }
function fecharFolha(id) {
  const f = $(id); if (f.hidden) return; f.classList.remove('on');
  setTimeout(() => { if (!f.classList.contains('on')) f.hidden = true; }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 380);
}

/* ---------- servidor ---------- */
let AUTH = LS.get('auth', null);
async function api(acao, dados, silencioso) {
  if (!API || API.indexOf('http') !== 0) throw new Error('Endereço do servidor não configurado em config.js.');
  if (!silencioso) progresso(1);
  let j;
  try {
    const r = await fetch(API, { method: 'POST', body: JSON.stringify(Object.assign({ acao, token: AUTH && AUTH.token }, dados || {})) });
    j = await r.json();
  } catch (e) { throw new Error('Sem conexão com o servidor. Verifique a internet.'); }
  finally { if (!silencioso) progresso(-1); }
  if (!j.ok) {
    if (j.erro === 'SESSAO_EXPIRADA') { sair('Seu acesso expirou. Entre de novo com o PIN.'); throw new Error('Acesso expirado.'); }
    throw new Error(j.erro || 'Erro no servidor.');
  }
  return j;
}

/* ---------- catálogo ---------- */
let CAT = [], porCod = {}, porBar = {}, porNorm = {};
const norm = s => s.replace(/^0+(?=\d)/, '');
function indexar(lista) {
  CAT = lista || []; porCod = {}; porBar = {}; porNorm = {}; const amb = new Set();
  for (const p of CAT) { p.gr = grupo(p.g); porCod[p.c] = p; for (const b of p.b) { porBar[b] = p; const n = norm(b); if (porNorm[n] && porNorm[n] !== p) amb.add(n); porNorm[n] = p; } }
  for (const n of amb) delete porNorm[n];
}
const achar = v => porBar[v] || porCod[v] || porNorm[norm(v)] || null;
const nomeDe = c => porCod[c] ? porCod[c].n : 'Produto ' + c;

/* ---------- telas ---------- */
const TELAS = ['login', 'inicio', 'novo', 'leitura', 'finalizar', 'reqnova', 'req', 'pin', 'conferencia', 'exportar', 'produtos', 'usuarios', 'usuario', 'revisar', 'posicao'];
// profundidade de cada tela: define se a transição avança (entra pela direita) ou volta
const PROF = { login: 0, inicio: 0, novo: 1, reqnova: 1, req: 1, pin: 1, conferencia: 1, exportar: 1, produtos: 1, usuarios: 1, usuario: 2, leitura: 2, finalizar: 3, revisar: 3, posicao: 1 };
let TELA = '';
function animar(el, cls) { el.classList.remove('anim-frente', 'anim-volta', 'anim-suave', 'anim-aba'); void el.offsetWidth; el.classList.add(cls); }
function mostrarTela(t) {
  const ant = TELA; TELA = t;
  for (const x of TELAS) $('v-' + x).hidden = x !== t;
  const nav = $('abas'), tinha = !nav.hidden; nav.hidden = t !== 'inicio'; document.body.classList.toggle('com-abas', t === 'inicio');
  if (t === 'inicio' && !tinha) animar(nav, 'entra');
  if (ant === t) return;
  animar($('v-' + t), !ant || ant === 'login' || t === 'login' ? 'anim-suave' : PROF[t] > PROF[ant] ? 'anim-frente' : PROF[t] < PROF[ant] ? 'anim-volta' : 'anim-suave');
  window.scrollTo(0, 0);
}
function rota() {
  if (!AUTH) { telaLogin(); return; }
  const h = (location.hash || '#inicio').slice(1);
  const adm = pode('gestao');
  if (h !== 'leitura') pararCamera();
  if (folhaAberta('mv')) fecharMov();
  if (h === 'novo-requisicao' && pode('requisitar')) { mostrarTela('reqnova'); prepReqNova(); return; }
  if (h === 'req' && REQ_ID) { mostrarTela('req'); prepReq(); return; }
  if (h === 'pin') { mostrarTela('pin'); for (const k of ['pn-atual', 'pn-novo', 'pn-conf']) $(k).value = ''; $('pn-msg').textContent = ''; return; }
  if (h === 'novo-transferencia' || h === 'novo-contagem') { prepNovo(h.slice(5)); mostrarTela('novo'); return; }
  if (h === 'leitura' && ATUAL) { mostrarTela('leitura'); entrarLeitura(); return; }
  if (h === 'finalizar' && ATUAL) { mostrarTela('finalizar'); prepFinalizar(); return; }
  if (adm && h === 'posicao') { mostrarTela('posicao'); prepPosicao(); return; }
  if (adm && h === 'revisar' && REV) { mostrarTela('revisar'); prepRevisar(); return; }
  if (adm && h === 'conferencia') { mostrarTela('conferencia'); prepConferencia(); return; }
  if (adm && h === 'exportar') { mostrarTela('exportar'); prepExportar(); return; }
  if (pode('produtos') && h === 'produtos') { mostrarTela('produtos'); prepProdutos(); return; }
  if (pode('acessos') && h === 'usuarios') { mostrarTela('usuarios'); prepUsuarios(); return; }
  if (pode('acessos') && h === 'usuario' && USU_ALVO !== null) { mostrarTela('usuario'); prepUsuario(); return; }
  const antes = ABA, estava = TELA === 'inicio';
  if (ABAS_RAIZ[h]) ABA = h; else { ABA = 'inicio'; if (location.hash && location.hash !== '#inicio') history.replaceState(null, '', '#inicio'); }
  mostrarTela('inicio'); desenharInicio();
  if (estava && antes !== ABA) { window.scrollTo(0, 0); animar(document.querySelector(`.painel-aba[data-aba="${ABA}"]`), 'anim-aba'); animar($('tit-aba'), 'anim-aba'); }
}
window.addEventListener('hashchange', rota);

/* ---------- entrada ---------- */
async function telaLogin(msg) {
  mostrarTela('login'); $('l-msg').textContent = msg || '';
  const sel = $('l-nome'); if (sel.options.length < 2) sel.classList.add('carregando');
  try {
    const j = await api('nomes'); const atual = $('l-nome').value; sel.classList.remove('carregando');
    $('l-nome').innerHTML = '<option value="">Escolha seu nome</option>' + j.nomes.map(n => `<option>${esc(n)}</option>`).join('');
    const ult = atual || LS.get('ultimoNome', ''); if (ult && j.nomes.includes(ult)) $('l-nome').value = ult;
  } catch (e) { sel.classList.remove('carregando'); $('l-nome').innerHTML = '<option value="">Sem conexão</option>'; $('l-msg').textContent = e.message; }
}
$('l-entrar').onclick = async () => {
  const nome = $('l-nome').value, pin = $('l-pin').value.trim();
  if (!nome || !pin) { $('l-msg').textContent = 'Escolha o nome e digite o PIN.'; return; }
  ocupado($('l-entrar'), true); $('l-msg').textContent = '';
  try {
    const j = await api('login', { nome, pin });
    AUTH = { token: j.token, nome: j.nome, papel: j.papel }; LS.set('auth', AUTH); LS.set('ultimoNome', j.nome);
    $('l-pin').value = ''; $('l-msg').textContent = ''; history.replaceState(null, '', '#inicio'); iniciar();
  } catch (e) { $('l-msg').textContent = e.message; }
  ocupado($('l-entrar'), false);
};
$('l-pin').addEventListener('keydown', e => { if (e.key === 'Enter') $('l-entrar').click(); });
function sair(msg) { clearTimeout(toastT); $('toast').classList.remove('on'); $('toast').hidden = true; pararCamera(); AUTH = null; ATUAL = null; USUARIOS = []; USU_ALVO = null; LS.del('auth'); LS.del('atual'); telaLogin(msg); }
$('sair').onclick = () => {
  if (fila().length) { toast('Há ' + fila().length + ' leitura(s) ainda não enviada(s). Conecte-se à internet e aguarde o envio antes de sair.'); agendarEnvio(0); return; }
  if (!confirmarDuplo($('sair'), 'Toque de novo para sair')) return; sair();
};

/* ---------- início ---------- */
let ABERTAS = LS.get('abertas', []), PENDENTES = LS.get('pendentes', []), EXP_ALVO = '';
const ABAS_RAIZ = { inicio: 'Início', gestao: 'Gestão', conta: 'Conta' };
let ABA = 'inicio', CARREGADO = false;
const abaPermitida = a => a === 'inicio' || a === 'conta' || (a === 'gestao' && pode('gestao'));
// barra com três posições: Início, Movimentar e a terceira, que é Gestão para quem aprova e Conta para os demais.
// Conta continua sempre a um toque, no círculo com as iniciais.
const foraDaBarra = a => (a === 'gestao' && !pode('gestao')) || (a === 'conta' && pode('gestao'));
const pl = (n, um, varios) => `<b>${n}</b> ${n === 1 ? um : varios}`;
const iniciais = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
function desenharInicio() {
  if (!abaPermitida(ABA)) ABA = 'inicio';
  $('tit-aba').textContent = ABAS_RAIZ[ABA];
  for (const p of document.querySelectorAll('.painel-aba')) p.hidden = p.dataset.aba !== ABA;
  for (const a of document.querySelectorAll('#abas a')) { a.hidden = !abaPermitida(a.dataset.aba) || foraDaBarra(a.dataset.aba); a.setAttribute('aria-current', a.dataset.aba === ABA ? 'page' : 'false'); }
  $('avatar-ini').textContent = iniciais(AUTH.nome); $('avatar-2').textContent = iniciais(AUTH.nome);
  $('avatar').hidden = ABA === 'conta';
  $('conta-nome').textContent = AUTH.nome; $('quem').textContent = nomePapel(AUTH.papel) + ' · Casa Francinete';
  $('li-produtos').hidden = !pode('produtos'); $('li-pessoas').hidden = !pode('acessos');
  $('g-prod').textContent = CAT.length ? CAT.length + ' produtos carregados' : 'Lista do Cloudfy';
  desenharReqs();
  const ab = ABERTAS.filter(s => !s.requisicao && (!pode('gestao') || s.status !== 'finalizada')).sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  const esperando = !CARREGADO && !ab.length;
  $('andamento-bloco').hidden = !ab.length && !esperando;
  $('andamento').innerHTML = esperando ? esqueleto(2) : ab.map(s => `<li class="${pode('gestao') ? 'com-mais' : ''}"><button data-ses="${esc(s.id)}"><svg class="ic"><use href="${s.tipo.indexOf('transf') === 0 ? '#i-transf' : '#i-contar'}"/></svg><span class="txt"><strong>${esc(nomeS(s))}</strong><small>${esc(dataBR(s.data))} · ${s.status === 'finalizada' ? 'por ' + esc(s.finalizadaPor) : 'aberta por ' + esc(s.abertaPor)}${ATUAL && ATUAL.sessao.id === s.id ? ' · neste aparelho' : ''}</small>${pill(s)}</span>${pode('gestao') ? '' : '<svg class="seta"><use href="#i-seta"/></svg>'}</button>${botoesLinha('ses', s)}</li>`).join('');
  const pd = PENDENTES.slice().sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  $('pend-bloco').hidden = !pode('gestao') || !pd.length;
  $('pendentes').innerHTML = pd.map(s => `<li class="com-mais"><button data-exp="${esc(s.id)}"><svg class="ic"><use href="${s.tipo.indexOf('transf') === 0 ? '#i-transf' : '#i-contar'}"/></svg><span class="txt"><strong>${esc(nomeS(s))}</strong><small>${esc(dataBR(s.data))} · finalizada por ${esc(s.finalizadaPor)}</small><span class="st st-parcial">Aguardando aprovação</span></span></button>${botoesLinha('ses', s)}</li>`).join('');
  desenharTarefas();
  statusSync();
  if (ABA === 'gestao') carregarHistorico();
}
/* histórico da gestão: requisições, transferências e contagens, cada uma abre a própria página */
let HIST = LS.get('hist', null), HIST_F = LS.get('histF', ''), HIST_ST = LS.get('histSt', ''), HIST_PER = LS.get('histPer', '30'), HIST_N = 30, HIST_T = 0;
async function carregarHistorico(forcar) {
  desenharHistorico();
  if (!forcar && Date.now() - HIST_T < 8000) return;
  HIST_T = Date.now();
  try { HIST = await api('historico', {}, !!HIST); LS.set('hist', HIST); desenharHistorico(); } catch (e) { if (!HIST) $('historico').innerHTML = `<p class="ajuda">${esc(e.message)}</p>`; }
}
const isoLocal = d => { const x = new Date(d); return isNaN(x) ? '' : x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const semAcentoTxt = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const GRUPO_ST = { aberta: 'andamento', pendente: 'andamento', em_separacao: 'andamento', finalizada: 'aguardando', liberada: 'aguardando', aprovada: 'concluida', recebida: 'concluida', cancelada: 'cancelada' };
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
  const termos = semAcentoTxt($('hist-busca').value).split(/\s+/).filter(Boolean);
  const passa = (st, dia, texto) => (!HIST_ST || GRUPO_ST[st] === HIST_ST) && (!limite || dia >= limite) && termos.every(t => texto.includes(t));
  const itens = [];
  if (!HIST_F || HIST_F === 'req') for (const q of HIST.requisicoes) {
    const dia = isoLocal(q.criadaEm), txt = semAcentoTxt(['requisicao', q.numero, q.criadaPor, q.separadaPor, q.recebidaPor, dataBR(dia), (REQST[q.status] || [''])[0]].join(' '));
    if (!passa(q.status, dia, txt)) continue;
    const mais = botoesLinha('req', q);
    itens.push({ dia, t: q.criadaEm, h: `<li class="${mais ? 'com-mais' : ''}"><button data-hreq="${esc(q.id)}"><svg class="ic"><use href="#i-pedido"/></svg><span class="txt"><strong>Requisição ${q.numero}</strong><small>pedida por ${esc(q.criadaPor)}${q.recebidaPor ? ' · recebida por ' + esc(q.recebidaPor) : ''}</small>${reqPill(q)}</span>${mais ? '' : '<svg class="seta"><use href="#i-seta"/></svg>'}</button>${mais}</li>` });
  }
  for (const s of HIST.sessoes) {
    if (HIST_F === 'req' || (HIST_F === 'transf' && !ehTransf(s)) || (HIST_F === 'inv' && ehTransf(s))) continue;
    const dia = s.data || isoLocal(s.abertaEm), txt = semAcentoTxt([nomeS(s), s.abertaPor, s.finalizadaPor, s.aprovadaPor, dataBR(dia), 'lote ' + (s.lote || 1), ST[s.status] ? ST[s.status][0] : ''].join(' '));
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
  if (pode('gestao') && PENDENTES.length) ts.push(['gestao', '#i-arquivo', PENDENTES.length === 1 ? '1 contagem para aprovar' : PENDENTES.length + ' contagens para aprovar', 'Finalizadas parcialmente pela equipe', PENDENTES.length]);
  const minhas = ABERTAS.filter(s => !s.requisicao && s.status === 'aberta' && ATUAL && ATUAL.sessao.id === s.id);
  if (minhas.length) ts.push(['continuar', '#i-contar', 'Continuar ' + titS(minhas[0]).toLowerCase(), dataBR(minhas[0].data) + ' · ' + (TIPOS[minhas[0].tipo] || ['', ''])[1], 0]);
  $('tarefas').innerHTML = ts.length ? ts.map(x => `<li><button data-ir="${x[0]}"><svg class="ic"><use href="${x[1]}"/></svg><span class="txt"><strong>${esc(x[2])}</strong><small>${esc(x[3])}</small></span>${x[4] ? `<b class="contador">${x[4]}</b>` : ''}<svg class="seta"><use href="#i-seta"/></svg></button></li>`).join('')
    : !CARREGADO ? esqueleto(2)
    : '<li><div class="linha-info"><svg class="ic"><use href="#i-ok"/></svg><span class="txt"><strong>Tudo em dia</strong><small>Nada esperando por você. Para começar algo, toque em Movimentar.</small></span></div></li>';
  const badge = (aba, n) => { const b = document.querySelector(`#abas a[data-aba="${aba}"] .badge`); if (b) { b.hidden = !n; b.textContent = n; } };
  badge('gestao', pode('gestao') ? PENDENTES.length : 0);
}
$('tarefas').onclick = e => {
  const b = e.target.closest('button[data-ir]'); if (!b) return; const ir = b.dataset.ir;
  if (ir === 'continuar') location.hash = '#leitura';
  else if (ir === 'reqs') $('req-bloco').scrollIntoView({ behavior: 'smooth', block: 'start' });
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
  if (ATUAL && ATUAL.sessao && ATUAL.sessao.status === 'aberta') ops.push(['continuar', '#i-contar', 'Continuar ' + (ATUAL.req ? 'requisição ' + ATUAL.req.numero : titS(ATUAL.sessao).toLowerCase()), 'Voltar para a leitura em andamento']);
  if (pode('requisitar')) ops.push(['requisicao', '#i-pedido', 'Requisição', 'Pedir produtos ao estoque']);
  if (pode('separar')) ops.push(['transferencia', '#i-transf', 'Transferência', 'Entre Estoque Padrão e Loja']);
  if (pode('contar')) ops.push(['contagem', '#i-contar', 'Contagem', 'Loja ou Estoque Padrão']);
  $('mv-lista').innerHTML = ops.map(o => `<li class="mv-op"><button data-mv="${o[0]}"><svg class="ic"><use href="${o[1]}"/></svg><span class="txt"><strong>${esc(o[2])}</strong><small>${esc(o[3])}</small></span><svg class="seta"><use href="#i-seta"/></svg></button></li>`).join('');
  $('mov').setAttribute('aria-expanded', 'true'); abrirFolha('mv');
}
function fecharMov() { $('mov').setAttribute('aria-expanded', 'false'); fecharFolha('mv'); }
$('mov').onclick = () => (folhaAberta('mv') ? fecharMov() : abrirMov());
$('mv-fechar').onclick = fecharMov;
$('mv').onclick = e => { if (e.target === $('mv')) fecharMov(); };
$('mv-lista').onclick = e => { const b = e.target.closest('button[data-mv]'); if (!b) return; fecharMov(); location.hash = b.dataset.mv === 'continuar' ? '#leitura' : '#novo-' + b.dataset.mv; };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && folhaAberta('mv')) fecharMov(); });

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
  const t = $('rq-busca').value.trim().toUpperCase().split(/\s+/).filter(Boolean); if (!t.length || /^\d{6,}$/.test(t[0])) { $('rq-res').innerHTML = ''; return; }
  const r = CAT.filter(p => t.every(w => p.n.toUpperCase().includes(w) || p.c === w)).slice(0, 20);
  $('rq-res').innerHTML = r.map(p => `<li><button data-c="${esc(p.c)}">${esc(p.n)} <small>· ${esc(p.c)} · ${esc(p.gr)}</small></button></li>`).join('');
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
  catch (e) { if (!q) { toast(e.message); location.hash = '#inicio'; } }
}
let REQ_ATUAL = null;
function desenharReq(q) {
  REQ_ATUAL = q;
  $('rd-ger').hidden = !pode('gestao') || q.status === 'excluida';
  $('rd-adm').hidden = !pode('gestao') || !q.sessao || ['cancelada', 'excluida', 'pendente'].includes(q.status);
  $('rd-txt').hidden = q.status !== 'recebida'; $('rd-rev').hidden = false;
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

/* trocar PIN */
$('pn-ok').onclick = async () => {
  const a = $('pn-atual').value, n = $('pn-novo').value, c = $('pn-conf').value;
  if (!/^\d{4,6}$/.test(n)) { $('pn-msg').textContent = 'O novo PIN precisa ter de 4 a 6 números.'; return; }
  if (n !== c) { $('pn-msg').textContent = 'A repetição não confere com o novo PIN.'; return; }
  ocupado($('pn-ok'), true);
  try { await api('trocarPin', { atual: a, novo: n }); toast('PIN alterado.'); location.hash = '#conta'; } catch (e) { $('pn-msg').textContent = e.message; }
  ocupado($('pn-ok'), false);
};
async function atualizarInicio() {
  try {
    const j = await api('inicio', { versaoCat: CAT.length ? LS.get('versaoCat', '') : '' });
    if (j.produtos) { LS.set('cat', j.produtos); indexar(j.produtos); }
    LS.set('versaoCat', j.versaoCat); AUTH.papel = j.papel; LS.set('auth', AUTH);
    ABERTAS = j.abertas || []; LS.set('abertas', ABERTAS);
    PENDENTES = j.pendentes || []; LS.set('pendentes', PENDENTES);
    REQS = j.requisicoes || []; LS.set('reqs', REQS);
    CARREGADO = true;
    if (!$('v-inicio').hidden) desenharInicio();
  } catch (e) { CARREGADO = true; if (AUTH) { if (!$('v-inicio').hidden) desenharInicio(); toast('Sem conexão. As leituras ficam guardadas no aparelho.'); } }
}

/* ---------- nova contagem ---------- */
let NOVO = 'transferencia';
function prepNovo(qual) {
  NOVO = qual; const t = qual === 'transferencia';
  $('n-tit').textContent = t ? 'Nova transferência' : 'Nova contagem';
  $('n-sub').textContent = t ? 'Entre Estoque e Loja' : 'Inventário';
  $('n-local-bloco').hidden = t; $('n-dir-bloco').hidden = !t;
  for (const r of document.querySelectorAll('input[name=dir]')) r.checked = r.value === 'transferencia';
  $('n-data').value = ''; $('n-msg').textContent = '';
  for (const r of document.querySelectorAll('input[name=local]')) r.checked = false;
  const m = LS.get('modo', ''); for (const r of document.querySelectorAll('input[name=modo]')) r.checked = r.value === m;
}
$('n-ir').onclick = async () => {
  const data = $('n-data').value;
  const local = (document.querySelector('input[name=local]:checked') || {}).value;
  const modo = (document.querySelector('input[name=modo]:checked') || {}).value;
  const dir = (document.querySelector('input[name=dir]:checked') || {}).value;
  const tipo = NOVO === 'transferencia' ? dir : local;
  if (!data) { $('n-msg').textContent = 'Informe a data.'; $('n-data').focus(); return; }
  if (!tipo) { $('n-msg').textContent = NOVO === 'transferencia' ? 'Escolha a origem e o destino.' : 'Escolha o local: Loja ou Estoque Padrão.'; return; }
  if (!modo) { $('n-msg').textContent = 'Escolha como vai ler os produtos.'; return; }
  ocupado($('n-ir'), true); $('n-msg').textContent = '';
  try {
    const j = await api('abrir', { tipo, data });
    LS.set('modo', modo);
    ATUAL = { sessao: j.sessao, modo }; LS.set('atual', ATUAL);
    if (!LS.get('meus_' + j.sessao.id, null)) LS.set('meus_' + j.sessao.id, j.minhas || {});
    if (!ABERTAS.find(s => s.id === j.sessao.id)) { ABERTAS.push(j.sessao); LS.set('abertas', ABERTAS); }
    if (j.sessao.status === 'finalizada' || j.sessao.status === 'aprovada') toast('Esta contagem já está ' + ST[j.sessao.status][0].toLowerCase() + '. Reabra para alterar.');
    else if (j.sessao.abertaPor !== AUTH.nome) toast('Você entrou na ' + titS(j.sessao) + ', aberta por ' + j.sessao.abertaPor + '. As leituras somam.');
    else if (ehTransf(j.sessao) && (j.sessao.lote || 1) > 1) toast(titS(j.sessao) + ' de ' + dataBR(j.sessao.data) + ' aberta.');
    location.hash = '#leitura';
  } catch (e) { $('n-msg').textContent = e.message; }
  ocupado($('n-ir'), false);
};

/* ---------- leitura ---------- */
let ATUAL = LS.get('atual', null);
const SID = () => ATUAL && ATUAL.sessao.id;
const meus = () => LS.get('meus_' + SID(), {});
const ordem = () => LS.get('ord_' + SID(), []);
const fila = () => LS.get('fila', []);

function entrarLeitura() {
  const s = ATUAL.sessao;
  const rq = ATUAL.req;
  $('r-tit').textContent = rq ? 'Requisição ' + rq.numero : titS(s);
  $('r-sub').textContent = rq ? 'Separação · pedida por ' + rq.criadaPor : dataBR(s.data).slice(0, 5) + ' · ' + (TIPOS[s.tipo] || ['', ''])[1];
  $('r-final').textContent = rq ? 'Liberar para a loja' : 'Terminei · Finalizar';
  const vl = document.querySelector('#v-leitura a.voltar'); vl.href = rq ? '#inicio' : '#inicio'; vl.lastChild.textContent = 'Voltar';
  ULT = null; ultimoVazio(); lista(); statusSync(); aplicarTrava(); atualizarCancelar();
  $('r-ger').hidden = true;
  if (rq) { api('reqIniciar', { req: rq.id }, true).then(j => { if (!ATUAL || j.sessao.id !== s.id) return; ATUAL.req = j.requisicao; ATUAL.sessao = j.sessao; LS.set('atual', ATUAL); const m = meus(); if (!Object.keys(m).length && j.minhas && Object.keys(j.minhas).length) LS.set('meus_' + s.id, j.minhas); lista(); aplicarTrava(); }).catch(() => {}); return; }
  $('r-ger').hidden = !pode('gestao') || !!s.requisicao;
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
  $('r-cancel').hidden = !(s.status === 'aberta' && vazio && (s.abertaPor === AUTH.nome || AUTH.papel === 'admin'));
}
$('r-cancel').onclick = async () => {
  if (!confirmarDuplo($('r-cancel'), 'Toque de novo para cancelar')) return;
  try {
    await api('cancelar', { sessao: SID() });
    ABERTAS = ABERTAS.filter(x => x.id !== SID()); LS.set('abertas', ABERTAS);
    ATUAL = null; LS.del('atual'); toast('Contagem cancelada.'); location.hash = '#inicio';
  } catch (e) { toast(e.message); }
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
  } catch (e) { toast(e.message); }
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
  } catch (e) { toast(e.message); }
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
    $('lista').innerHTML = ks.length ? ks.map(k => `<li><div class="l-nome">${esc(nomeDe(k))}<small>${esc(k)}</small></div><div class="l-qt">${r.totais[k]}</div></li>`).join('') : '<li class="vazio">Nenhum produto lido.</li>';
  } catch (e) { $('lista').innerHTML = '<li class="vazio">' + esc(e.message) + '</li>'; }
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
function registrar(c, q, lido) {
  const f = fila(); f.push({ id: uid(), s: SID(), c, q, lido: lido || '', t: new Date().toISOString() }); LS.set('fila', f);
  const m = meus(); m[c] = (m[c] || 0) + q; if (m[c] <= 0) delete m[c]; LS.set('meus_' + SID(), m);
  // só produto lido pela primeira vez entra no topo; somar, tirar ou informar quantidade não muda a posição
  if (q > 0 && !ordem().includes(c)) { const o = ordem(); o.unshift(c); LS.set('ord_' + SID(), o.slice(0, 1000)); }
  lista(c); agendarEnvio(); atualizarCancelar();
}
function ler(valor, origem) {
  const v = String(valor).replace(/\s+/g, ''); if (!v || !ATUAL) return false;
  if (travada()) { som(false); toast('Contagem finalizada. Reabra para alterar.'); return false; }
  if (folhaAberta('tf')) return false;
  const q = 1;
  const p = achar(v);
  if (!p) {
    const k = 'nr_' + SID(); const nr = LS.get(k, {}); nr[v] = (nr[v] || 0) + 1; LS.set(k, nr);
    som(false); mostrar('err', 'Código não cadastrado', v + ' · não entrou na contagem', '!'); lista(); return false;
  }
  registrar(p.c, q, v); som(true); ULT = { c: p.c, n: p.n, gr: p.gr, q: 1, origem: origem || '' };
  mostrar('ok', p.n, 'Cód. ' + p.c + ' · ' + p.gr + (q > 1 ? ' · +' + q + ' de uma vez' : '') + (origem ? ' · ' + origem : ''), meus()[p.c] || 0);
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
  $('lista').innerHTML = ks.length ? ks.map(k => `<li class="${k === destaque ? 'novo' : ''}"><div class="l-nome">${esc(nomeDe(k))}<small>${esc(k)}${porCod[k] ? ' · ' + esc(porCod[k].gr) : ''}</small></div><div class="l-qt">${m[k]}</div><div class="l-aj"><button data-c="${esc(k)}" data-q="-1" aria-label="Tirar um de ${esc(nomeDe(k))}">−</button><button data-c="${esc(k)}" data-q="1" aria-label="Somar um em ${esc(nomeDe(k))}">+</button></div></li>`).join('')
    : '<li class="vazio">Os produtos lidos aparecem aqui. Cada produto novo entra no topo e depois fica no lugar.</li>';
  const nr = LS.get('nr_' + SID(), {}); const nk = Object.keys(nr);
  $('nr-bloco').hidden = !nk.length; $('nr').textContent = nk.map(k => k + (nr[k] > 1 ? ' (' + nr[k] + 'x)' : '')).join(', ');
}
$('lista').onclick = e => {
  const b = e.target.closest('button[data-c]'); if (!b) return; const c = b.dataset.c, q = +b.dataset.q;
  if (travada()) { toast('Contagem finalizada. Reabra para alterar.'); return; }
  if (q < 0 && !(meus()[c] > 0)) return;
  registrar(c, q, 'ajuste manual'); som(true);
};
/* quantidade de uma leitura: toque no número do último lido */
let ULT = null, TF = '';
let TF_CB = null, TF_MIN = 1;
function abrirTecladoPara(nome, q, cb, rotulo, minimo) {
  TF = ''; TF_CB = cb; TF_MIN = minimo === 0 ? 0 : 1; $('tf-nome').textContent = nome; $('tf-visor').textContent = q;
  $('tf-rot').textContent = rotulo || 'Quantas unidades nesta leitura?';
  abrirFolha('tf'); if (document.activeElement) document.activeElement.blur();
}
function abrirTeclado() {
  if (!ULT || travada()) return;
  abrirTecladoPara(ULT.n, ULT.q, n => {
    const d = n - ULT.q;
    if (d) { registrar(ULT.c, d, 'quantidade informada'); ULT.q = n; som(true); }
    mostrar('ok', ULT.n, 'Cód. ' + ULT.c + ' · ' + ULT.gr + ' · leitura de ' + n + (n > 1 ? ' unidades' : ' unidade'), meus()[ULT.c] || 0);
  });
}
function fecharTeclado() {
  fecharFolha('tf');
  if (ATUAL && ATUAL.modo === 'digitar' && !$('v-leitura').hidden) { setTimeout(() => $('dig').focus({ preventScroll: true }), 30); return; }
  focarPistola(); setTimeout(focarPistola, 30);
}
function tecla(k) {
  if (k === 'C') TF = ''; else if (k === 'B') TF = TF.slice(0, -1); else if (TF.length < 4) TF = (TF === '0' ? '' : TF) + k;
  $('tf-visor').textContent = TF || '0';
}
function confirmarQtd() {
  const n = parseInt(TF || $('tf-visor').textContent, 10);
  if (!(n >= TF_MIN)) { toast(TF_MIN ? 'Informe pelo menos 1. Para retirar, use o − na lista.' : 'Informe a quantidade.'); return; }
  const cb = TF_CB; fecharTeclado(); if (cb) cb(n);
}
$('ultimo').onclick = () => { if ($('ultimo').classList.contains('ok')) abrirTeclado(); };
$('tf-teclas').onclick = e => { const b = e.target.closest('button[data-k]'); if (b) tecla(b.dataset.k); };
$('tf-ok').onclick = confirmarQtd;
$('tf-cancel').onclick = fecharTeclado;
$('tf').onclick = e => { if (e.target === $('tf')) fecharTeclado(); };
document.addEventListener('keydown', e => {
  if (!folhaAberta('tf')) return;
  if (/^[0-9]$/.test(e.key)) { tecla(e.key); e.preventDefault(); }
  else if (e.key === 'Backspace') { tecla('B'); e.preventDefault(); }
  else if (e.key === 'Enter') { confirmarQtd(); e.preventDefault(); }
  else if (e.key === 'Escape') fecharTeclado();
});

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
  if (fila().some(l => l.s === s.id)) {
    $('f-pend').textContent = 'Enviando as últimas leituras…';
    await enviar();
    if (fila().some(l => l.s === s.id)) { $('f-pend').textContent = 'Há leituras que ainda não chegaram ao servidor. Verifique a internet e tente de novo.'; $('f-det').textContent = 'Data ' + dataBR(s.data); return; }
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
    $('f-lista').innerHTML = ks.length ? ks.map(k => `<li><div class="l-nome">${esc(nomeDe(k))}<small>${esc(k)}</small></div><div class="l-qt">${r.totais[k]}</div><div></div></li>`).join('') : '<li class="vazio">Nenhum produto lido nesta contagem.</li>';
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
    LS.del('nr_' + s.id); // códigos não cadastrados são aviso para quem opera; não vão para a gestão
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
    mostrar('ok', p.n, 'Cód. ' + p.c + ' · +' + n + ' agora' + (ja ? ' · ' + ja + ' antes' : ''), meus()[p.c] || 0);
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
  try { await cam.start({ facingMode: 'environment' }, { fps: 12, aspectRatio: 1.333334, qrbox: (w, h) => ({ width: Math.floor(w * .85), height: Math.max(60, Math.floor(Math.min(h * .5, 170))) }) }, lidoCamera, () => {}); }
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
  const f = fila(), n = f.length;
  for (const el of [$('sync-1'), $('sync-2')]) { el.className = 'sync' + (SYNC_ERRO && n ? ' off' : n ? ' pend' : ''); el.textContent = el.id === 'sync-2' ? (SYNC_ERRO ? 'Offline · ' : '') + n : SYNC_ERRO && n ? 'Sem conexão · ' + n : n ? n + ' para enviar' : 'Em dia'; el.title = n ? n + ' leitura(s) aguardando envio' : ''; }
  $('sync-2').hidden = !n;
  const velha = n ? Math.min(...f.map(l => Date.parse(l.t) || Date.now())) : 0;
  const min = velha ? Math.floor((Date.now() - velha) / 60000) : 0;
  $('conta-sync-txt').textContent = n ? n + ' leitura(s) aguardando envio' + (min ? ' há ' + min + ' min' : '') : 'Todas as leituras chegaram ao servidor';
  const txt = n && min >= 10 ? 'Há ' + n + ' leitura(s) não enviada(s) há ' + min + ' minutos. Verifique a internet e não feche nem limpe o navegador até o envio.' : '';
  for (const a of [$('alerta-1'), $('alerta-2')]) { a.hidden = !txt; a.textContent = txt; }
  const b = document.querySelector('#abas a[data-aba="conta"] .badge'); if (b) { b.hidden = !n; b.textContent = n ? '!' : ''; }
  $('avatar-ponto').hidden = !n;
}
setInterval(() => statusSync(), 60000);
async function enviar() {
  if (enviando || !AUTH) return; const f = fila(); if (!f.length) { statusSync(); return; }
  enviando = true; let erro = false;
  const porSes = {}; for (const l of f) (porSes[l.s] = porSes[l.s] || []).push(l);
  const bloq = LS.get('bloq', []);
  for (const s of Object.keys(porSes)) {
    if (bloq.includes(s) && !(SID() === s && !travada())) continue;
    try {
      const j = await api('enviar', { sessao: s, leituras: porSes[s].slice(0, 200) }, true);
      const ok = new Set(j.recebidos); LS.set('fila', fila().filter(l => !ok.has(l.id)));
      if (bloq.includes(s)) LS.set('bloq', LS.get('bloq', []).filter(x => x !== s));
    } catch (e) {
      if (e.message === 'CONTAGEM_FINALIZADA') {
        const b = LS.get('bloq', []); if (!b.includes(s)) { b.push(s); LS.set('bloq', b); }
        if (SID() === s) { ATUAL.sessao.status = 'finalizada'; LS.set('atual', ATUAL); if (!$('v-leitura').hidden) aplicarTrava(); }
        toast('A contagem foi finalizada por outra pessoa. Suas últimas leituras ficaram guardadas: reabra para enviar.');
      } else if (/já foi/.test(e.message)) {
        LS.set('fila', fila().filter(l => l.s !== s));
        for (const k of ['meus_', 'ord_', 'nr_']) LS.del(k + s);
        ABERTAS = ABERTAS.filter(x => x.id !== s); LS.set('abertas', ABERTAS);
        if (SID() === s) { ATUAL = null; LS.del('atual'); toast('Esta contagem já foi finalizada. Leituras feitas depois disso não entraram.'); location.hash = '#inicio'; }
      } else erro = true;
    }
  }
  enviando = false; statusSync(erro);
  const b2 = LS.get('bloq', []);
  if (fila().some(l => !b2.includes(l.s))) agendarEnvio(erro ? 8000 : 300);
}
window.addEventListener('online', () => agendarEnvio(0));
setInterval(() => { const b = LS.get('bloq', []); if (fila().some(l => !b.includes(l.s))) agendarEnvio(0); }, 20000);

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
    $('c-loja').innerHTML = optSes(SESSOES.filter(s => s.tipo === 'inv_loja'), 'Não usar');
    $('c-est').innerHTML = optSes(SESSOES.filter(s => s.tipo === 'inv_estoque'), 'Não usar');
    POSICOES = (await api('posicoes', {}, true)).posicoes;
    $('c-posicao').innerHTML = POSICOES.map((p, i) => `<option value="${esc(p.id)}">Posição de ${esc(quandoBR(p.quando))}${i ? '' : ' (mais recente)'} · ${esc(p.arquivo || '')}</option>`).join('') + '<option value="cadastro">Estoque da lista de produtos</option>';
    if (POS_ALVO) { $('c-posicao').value = POS_ALVO; POS_ALVO = ''; }
  } catch (e) { $('c-pos').textContent = e.message; }
}
let DADOS_CONF = null;
$('c-ir').onclick = async () => {
  const loja = $('c-loja').value, est = $('c-est').value;
  if (!loja && !est) { $('c-pos').textContent = 'Escolha pelo menos uma contagem.'; return; }
  $('c-pos').textContent = ''; ocupado($('c-ir'), true);
  $('c-tab').innerHTML = Array.from({ length: 4 }, () => '<tr class="esq"><td colspan="6"><span class="esq-l t"></span></td></tr>').join('');
  try { DADOS_CONF = await api('conferencia', { loja, estoque: est, posicao: $('c-posicao').value }); desenharConf(); } catch (e) { $('c-pos').textContent = e.message; $('c-tab').innerHTML = ''; }
  ocupado($('c-ir'), false);
};
for (const id of ['c-grupo', 'c-ver', 'c-zero']) $(id).onchange = () => DADOS_CONF && desenharConf();
function desenharConf() {
  const j = DADOS_CONF, g = $('c-grupo').value, todos = $('c-ver').value === 'todos', inc = $('c-zero').checked;
  const P = {}; for (const p of j.produtos) { p.gr = grupo(p.g); P[p.c] = p; }
  const ks = new Set([...Object.keys(j.loja), ...Object.keys(j.estoque)]);
  if (inc) for (const p of j.produtos) if (!g || p.gr === g) ks.add(p.c);
  let rows = [...ks].map(k => { const p = P[k], l = j.loja[k] || 0, e = j.estoque[k] || 0, sis = p && p.e != null ? p.e : 0; return { k, p, l, e, t: l + e, sis, d: l + e - sis }; }).filter(r => !g || (r.p && r.p.gr === g));
  const n = rows.length, bat = rows.filter(r => !r.d).length, fal = rows.filter(r => r.d < 0).length, sob = rows.filter(r => r.d > 0).length;
  $('c-kpis').innerHTML = `<div><b>${n}</b><span>conferidos</span></div><div><b class="pos">${bat}</b><span>bateram</span></div><div><b class="neg">${fal}</b><span>com falta</span></div><div><b>${sob}</b><span>com sobra</span></div>`;
  if (!todos) rows = rows.filter(r => r.d);
  rows.sort((a, b) => Math.abs(b.d) - Math.abs(a.d) || (a.p ? a.p.n : '').localeCompare(b.p ? b.p.n : '', 'pt'));
  const f = x => x > 0 ? `<span class="pos">+${x}</span>` : x < 0 ? `<span class="neg">${x}</span>` : '0';
  $('c-tab').innerHTML = rows.length ? rows.map(r => `<tr><td>${esc(r.p ? r.p.n : 'Produto ' + r.k)} <small>${esc(r.k)}${r.sis < 0 ? ' · saldo negativo no sistema' : ''}</small></td><td class="n">${r.l}</td><td class="n">${r.e}</td><td class="n"><b>${r.t}</b></td><td class="n">${r.sis}</td><td class="n">${f(r.d)}</td></tr>`).join('')
    : `<tr><td colspan="6" class="vazio">${n ? 'Nenhuma divergência.' : 'Nada contado neste grupo.'}</td></tr>`;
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
  const tr = s.tipo.indexOf('transf') === 0;
  const ordem = ['aberta', 'finalizada', 'aprovada'], pos = ordem.indexOf(s.status);
  for (const li of $('e-etapas').children) { const k = ordem.indexOf(li.dataset.st); li.className = k < pos ? 'feita' : k === pos ? 'atual' : ''; }
  $('e-status').textContent = s.status === 'aberta' ? 'A equipe ainda está lendo. Aberta por ' + s.abertaPor + '.' : s.status === 'finalizada' ? 'Finalizada por ' + s.finalizadaPor + '. Confira o resumo e aprove para gerar o arquivo.' : 'Aprovada por ' + (s.aprovadaPor || 'administrador') + '. Gere o arquivo e importe no Cloudfy.';
  $('e-imp').hidden = s.status !== 'finalizada'; $('e-final').hidden = s.status !== 'aberta';
  $('e-reabrir').hidden = s.status === 'aberta'; $('e-cancel').hidden = s.status === 'aprovada';
  $('e-arquivo').hidden = s.status !== 'aprovada';
  $('e-zeros').hidden = tr;
  $('e-aviso').textContent = tr ? 'Importe no Cloudfy como transferência ' + (s.tipo === 'transferencia' ? 'do Estoque Padrão para a Loja.' : 'da Loja para o Estoque Padrão.') : 'No inventário, produtos fora do arquivo mantêm o saldo atual no Cloudfy. Use a opção de zeros só no grupo contado por inteiro.';
  $('e-info').innerHTML = '<span class="esq-l t" style="display:block"></span><span class="esq-l s" style="display:block"></span>';
  try {
    const r = await api('resumo', { sessao: id });
    const ks = Object.keys(r.totais).filter(k => r.totais[k] > 0), un = ks.reduce((a, k) => a + r.totais[k], 0);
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
    $('p-msg').textContent = ''; mostrarPrevia(true); desenharPrevia();
  } catch (err) { $('p-msg').className = 'aviso-txt erro'; $('p-msg').textContent = err.message; }
};
function desenharPrevia() {
  const { d, mapa } = PV;
  $('pv-arq').textContent = PV.arquivo + ' · ' + d.dados.length + ' linhas';
  $('pv-aviso').hidden = !d.aviso; $('pv-aviso').textContent = d.aviso;
  const op = (k) => `<select data-campo="${k}" aria-label="${Planilha.ROTULO[k]}"><option value="-1">Não usar</option>${d.colunas.map(c => `<option value="${c.i}"${mapa[k] === c.i ? ' selected' : ''}>${esc(c.titulo)}: ${esc(c.exemplo[0] || '')}</option>`).join('')}</select>`;
  $('pv-mapa').innerHTML = Planilha.CAMPOS.map(k => `<li><div class="linha-info pv-campo"><span class="txt"><strong>${Planilha.ROTULO[k]}${k === 'codigo' || k === 'nome' ? '' : ' <small>opcional</small>'}</strong>${op(k)}<small>${mapa[k] >= 0 ? 'Ex.: ' + esc((d.colunas.find(c => c.i === mapa[k]) || { exemplo: [] }).exemplo.join(' · ')) : k === 'estoque' ? 'Sem esta coluna, o estoque do sistema fica como estava.' : k === 'barras' ? 'Sem esta coluna, só os códigos de barras já cadastrados funcionam.' : k === 'grupo' ? 'Sem esta coluna, o grupo fica como estava.' : 'Obrigatória.'}</small></span></div></li>`).join('');
  let m, c, erro = '';
  try { m = Planilha.montar(d.dados, mapa); c = Planilha.comparar(m.itens, CAT); } catch (e) { erro = e.message; }
  $('pv-msg').textContent = erro; $('pv-ok').disabled = !!erro || !m || !m.itens.length;
  if (erro) { $('pv-kpis').innerHTML = ''; $('pv-alertas').innerHTML = ''; $('pv-novos-b').hidden = $('pv-alt-b').hidden = true; return; }
  PV.m = m;
  const subst = $('pv-subst').checked;
  $('pv-kpis').innerHTML = `<div><b>${m.itens.length}</b><span>na lista</span></div><div><b>${c.novos.length}</b><span>novos</span></div><div><b>${c.alterados.length}</b><span>atualizados</span></div>` + (subst ? `<div><b class="${c.mantidos ? 'neg' : ''}">${c.mantidos}</b><span>saem do app</span></div>` : `<div><b>${c.mantidos}</b><span>ficam como estão</span></div>`);
  const al = [];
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
  if (subst && !confirmarDuplo($('pv-ok'), 'Toque de novo: o que não está na lista sai do app')) return;
  ocupado($('pv-ok'), true); $('pv-msg').textContent = '';
  try {
    const j = await api('produtosAtualizar', { itens: PV.m.itens, temEstoque: PV.mapa.estoque >= 0, arquivo: PV.arquivo, substituir: subst });
    LS.del('versaoCat'); const c = await api('catalogo'); LS.set('cat', c.produtos); indexar(c.produtos);
    ocupado($('pv-ok'), false); toast(`Lista gravada: ${j.novos} novos, ${j.atualizados} atualizados` + (j.removidos ? `, ${j.removidos} removidos.` : `, ${j.mantidos} mantidos.`), 5000);
    await prepProdutos();
  } catch (err) { ocupado($('pv-ok'), false); $('pv-msg').textContent = err.message; }
};
$('p-desfazer').onclick = async () => {
  if (!confirmarDuplo($('p-desfazer'), 'Toque de novo para desfazer')) return;
  ocupado($('p-desfazer'), true);
  try { const j = await api('produtosDesfazer'); LS.del('versaoCat'); const c = await api('catalogo'); LS.set('cat', c.produtos); indexar(c.produtos); toast('Lista anterior restaurada: ' + j.total + ' produtos.'); await prepProdutos(); }
  catch (err) { $('p-msg').className = 'aviso-txt erro'; $('p-msg').textContent = err.message; }
  ocupado($('p-desfazer'), false); $('p-desfazer').textContent = 'Desfazer a última atualização';
};

/* ---------- gerenciar: ações da gestão direto na página ---------- */
let GER_OPS = [], GER_ARM = null;
function abrirGer(tit, sub, ops) {
  GER_OPS = ops; $('ger-tit').textContent = tit; $('ger-sub').textContent = sub; $('ger-msg').textContent = ''; $('ger-lista').classList.remove('ocupada');
  $('ger-lista').innerHTML = ops.map((o, k) => `<li class="ger-op mv-op${o.perigo ? ' perigo' : ''}"><button data-k="${k}"><svg class="ic"><use href="${o.ic}"/></svg><span class="txt"><strong>${esc(o.t)}</strong><small>${esc(o.s)}</small></span></button></li>`).join('');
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
const ARQ = { transferencia: 'transferencia_estoque_loja', transf_retorno: 'transferencia_loja_estoque', inv_loja: 'inventario_loja', inv_estoque: 'inventario_estoque' };
const arqSessao = s => (ARQ[s.tipo] || s.tipo) + (ehTransf(s) ? '_lote' + (s.lote || 1) : '') + '_' + (s.data || s.id) + '.txt';
async function txtSessao(s, nome) {
  const j = await api('exportar', { sessao: s.id });
  if (!j.texto) throw new Error('Nada para exportar: nenhum produto lido.');
  baixarTxt(nome || arqSessao(s), j.texto); toast('Arquivo ' + (nome || arqSessao(s)) + ' baixado. ' + j.texto.split('\r\n').length + ' linhas no formato código;quantidade.', 5000);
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
  const garantirEnvio = async () => { if (fila().some(l => l.s === s.id)) { await enviar(); if (fila().some(l => l.s === s.id)) throw new Error('Há leituras deste aparelho ainda não enviadas. Verifique a internet e tente de novo.'); } };
  if (s.status === 'aprovada') ops.push({ ic: '#i-baixar', t: 'Baixar txt para o Cloudfy', s: 'Uma linha por produto: código;quantidade', fn: () => txtSessao(s) });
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
  if (q.status === 'recebida') ops.push({ ic: '#i-baixar', t: 'Baixar txt para o Cloudfy', s: 'O que foi enviado à loja: código;quantidade', fn: () => txtSessao({ id: q.sessao }, arqReq(q)) });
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
$('rd-txt').onclick = async () => { const q = REQ_ATUAL; if (!q) return; ocupado($('rd-txt'), true); try { await txtSessao({ id: q.sessao }, arqReq(q)); } catch (e) { $('rd-msg').textContent = e.message; } ocupado($('rd-txt'), false); };
$('rd-rev').onclick = () => REQ_ATUAL && abrirRevisao({ tipo: 'req', q: REQ_ATUAL, volta: '#req' });

/* botões de gerenciar e de txt nas linhas das listas (só gestão) */
const acharSes = id => [...ABERTAS, ...PENDENTES, ...(HIST ? HIST.sessoes : [])].find(x => x.id === id);
const acharReq = id => [...REQS, ...(HIST ? HIST.requisicoes : [])].find(x => x.id === id);
function botoesLinha(tipo, o) {
  if (!pode('gestao')) return '';
  const txt = tipo === 'ses' ? o.status === 'aprovada' : o.status === 'recebida';
  return (txt ? `<button class="linha-mais txt-b" data-txt-${tipo}="${esc(o.id)}" aria-label="Baixar txt"><svg><use href="#i-baixar"/></svg></button>` : '') + `<button class="linha-mais" data-mais-${tipo}="${esc(o.id)}" aria-label="Gerenciar"><svg><use href="#i-mais-h"/></svg></button>`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-mais-ses],[data-mais-req],[data-txt-ses],[data-txt-req]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const d = b.dataset;
  if (d.maisSes) { const s = acharSes(d.maisSes); if (s) abrirGer(nomeS(s), dataBR(s.data) + ' · ' + ST[s.status][0], opsSessao(s, aplicarNaLista)); return; }
  if (d.maisReq) { const q = acharReq(d.maisReq); if (q) abrirGer('Requisição ' + q.numero, (REQST[q.status] || [q.status])[0], opsReq(q, (j, msg) => { atualizarCacheReq(j.requisicao); toast(msg); desenharInicio(); })); return; }
  b.classList.add('indo');
  try { if (d.txtSes) await txtSessao(acharSes(d.txtSes)); else { const q = acharReq(d.txtReq); await txtSessao({ id: q.sessao }, arqReq(q)); } } catch (err) { toast(err.message); }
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
    PSV = { arquivo: f.name, d, mapa: Object.assign({}, d.mapa, { local: -1 }) }; $('psv-local').value = '';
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

/* ---------- gestão: pessoas e acessos (administrador) ---------- */
let USUARIOS = [], USU_ALVO = null; // USU_ALVO: nome em edição; '' para nova pessoa
async function prepUsuarios() {
  $('us-msg').textContent = '';
  const linha = u => `<li class="pessoa${u.ativo ? '' : ' inativa'}"><button data-us="${esc(u.nome)}"><span class="avatar">${esc(iniciais(u.nome))}</span><span class="txt"><strong>${esc(u.nome)}${u.nome === AUTH.nome ? ' · você' : ''}</strong><small>${esc(nomePapel(u.papel))}</small></span><svg class="seta"><use href="#i-seta"/></svg></button></li>`;
  const desenhar = () => {
    const at = USUARIOS.filter(u => u.ativo), ina = USUARIOS.filter(u => !u.ativo);
    $('us-ativos').innerHTML = at.map(linha).join('');
    $('us-inativos-bloco').hidden = !ina.length; $('us-inativos').innerHTML = ina.map(linha).join('');
  };
  if (USUARIOS.length) desenhar(); else { $('us-ativos').innerHTML = esqueleto(4); $('us-inativos-bloco').hidden = true; }
  try { USUARIOS = (await api('usuListar')).usuarios; desenhar(); }
  catch (e) { $('us-msg').textContent = e.message; if (!USUARIOS.length) $('us-ativos').innerHTML = ''; }
}
$('us-ativos').onclick = $('us-inativos').onclick = e => { const b = e.target.closest('button[data-us]'); if (!b) return; USU_ALVO = b.dataset.us; location.hash = '#usuario'; };
$('us-novo').onclick = () => { USU_ALVO = ''; location.hash = '#usuario'; };
function prepUsuario() {
  const novo = !USU_ALVO, u = novo ? { nome: '', papel: 'vendedora', ativo: true } : USUARIOS.find(x => x.nome === USU_ALVO);
  if (!u) { location.hash = '#usuarios'; return; }
  const eu = !novo && u.nome === AUTH.nome;
  $('uz-tit').textContent = novo ? 'Nova pessoa' : u.nome;
  $('uz-nome').value = u.nome; $('uz-nome').disabled = !novo;
  $('uz-papeis').innerHTML = PAPEIS.map(p => `<label class="opcao"><input type="radio" name="uz-papel" value="${p[0]}"${p[0] === u.papel ? ' checked' : ''}${eu && p[0] !== 'admin' ? ' disabled' : ''}><span><strong>${p[1]}</strong><small>${p[2]}</small></span></label>`).join('');
  $('uz-ativo').checked = u.ativo; $('uz-ativo').disabled = eu; $('uz-ativo-c').hidden = novo;
  $('uz-pin').value = '';
  $('uz-pin-rot').textContent = novo ? 'PIN de acesso' : 'Redefinir PIN';
  $('uz-pin').placeholder = novo ? '4 a 6 números' : 'Em branco, mantém o atual';
  $('uz-pin-ajuda').textContent = novo ? 'Toque em Gerar e entregue o PIN à pessoa. Ela pode trocar depois, em Conta.' : eu ? 'Você continua conectado neste aparelho. Os outros aparelhos saem e pedem o PIN novo.' : 'Ao salvar um PIN novo, ' + u.nome + ' sai de todos os aparelhos e entra de novo com ele.';
  $('uz-msg').textContent = ''; $('uz-salvar').textContent = novo ? 'Adicionar pessoa' : 'Salvar alterações';
  if (novo) setTimeout(() => $('uz-nome').focus(), 350);
}
$('uz-gerar').onclick = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); $('uz-pin').value = String(1000 + (a[0] % 9000)); };
$('uz-pin').oninput = () => { $('uz-pin').value = $('uz-pin').value.replace(/\D/g, '').slice(0, 6); };
$('uz-salvar').onclick = async () => {
  const novo = !USU_ALVO, nome = novo ? $('uz-nome').value.trim() : USU_ALVO;
  const papel = (document.querySelector('input[name=uz-papel]:checked') || {}).value, pin = $('uz-pin').value.trim();
  const erro = !nome ? 'Informe o nome.' : !papel ? 'Escolha o perfil.' : novo && !pin ? 'Defina o PIN. Toque em Gerar para criar um.' : pin && !/^\d{4,6}$/.test(pin) ? 'O PIN precisa ter de 4 a 6 números.' : '';
  if (erro) { $('uz-msg').textContent = erro; return; }
  ocupado($('uz-salvar'), true); $('uz-msg').textContent = '';
  try {
    const j = await api('usuSalvar', { novo, nome, papel, ativo: novo ? true : $('uz-ativo').checked, pin });
    USUARIOS = j.usuarios; if (j.token) { AUTH.token = j.token; LS.set('auth', AUTH); }
    ocupado($('uz-salvar'), false);
    toast(novo ? nome + ' adicionada com o PIN ' + pin + '.' : pin ? 'PIN de ' + nome + ' redefinido para ' + pin + '.' : 'Alterações de ' + nome + ' salvas.', pin ? 7000 : 3400);
    location.hash = '#usuarios';
  } catch (e) { $('uz-msg').textContent = e.message; ocupado($('uz-salvar'), false); }
};

/* ---------- utilidades ---------- */
const pend = new WeakMap();
function confirmarDuplo(btn, texto) {
  if (pend.get(btn)) { clearTimeout(pend.get(btn).t); btn.textContent = pend.get(btn).orig; pend.delete(btn); return true; }
  const orig = btn.textContent; btn.textContent = texto;
  pend.set(btn, { orig, t: setTimeout(() => { btn.textContent = orig; pend.delete(btn); }, 3500) });
  return false;
}
new MutationObserver(() => { for (const c of document.querySelectorAll('.stack td:not([data-l])')) { let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan; c.dataset.l = ([...c.closest('table').rows[0].cells].filter(h => !h.hidden)[i] || {}).textContent || ''; } }).observe(document.body, { childList: true, subtree: true });

/* ---------- início ---------- */
function iniciar() { indexar(LS.get('cat', [])); rota(); atualizarInicio(); agendarEnvio(0); }
if (AUTH && AUTH.token) iniciar(); else telaLogin();
})();
