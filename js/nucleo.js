/* Ethos Controle · Núcleo: constantes, armazenamento local, servidor, catálogo, navegação entre telas, entrada e utilidades usadas por todos os módulos. */
'use strict';
/* unidades: um só servidor (config.js) atende todas. A pessoa entra com nome e PIN e, se trabalha em mais de uma
   unidade, escolhe em qual vai trabalhar. O aparelho guarda os dados de cada unidade separados. */
const API = (window.CONFIG || {}).API_URL;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// guardado do aparelho que vale para todas as unidades: acesso, unidades da pessoa e a escolhida
const LSG = {
  get(k, d) { try { const v = localStorage.getItem('ethos_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('ethos_' + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem('ethos_' + k); } catch (e) {} }
};
const LOCAIS_PADRAO = [{ id: 'estoque', nome: 'Estoque Padrão' }, { id: 'loja', nome: 'Loja' }];
let UNIS = LSG.get('unidades', []);
let UNI_ID = LSG.get('unidade', '') || (UNIS.length === 1 ? UNIS[0].id : '') || 'francinete';
let UNI = UNIS.find(u => u.id === UNI_ID) || { id: UNI_ID, nome: 'Casa Francinete', tipo: 'loja', locais: LOCAIS_PADRAO };
const PFX = UNI_ID === 'francinete' ? 'cf_' : 'cf_' + UNI_ID + '_';   // a Casa Francinete mantém o que já estava no aparelho
// dados da unidade escolhida
const LS = {
  get(k, d) { try { const v = localStorage.getItem(PFX + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(PFX + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(PFX + k); } catch (e) {} }
};
const cozinha = () => UNI.tipo === 'cozinha';
function definirUnidade(x) {
  if (!x || !x.id) return;
  UNI = Object.assign({}, UNI, x); if (!UNI.locais || !UNI.locais.length) UNI.locais = LOCAIS_PADRAO;
  UNIS = UNIS.map(u => u.id === UNI.id ? Object.assign({}, u, x) : u); LSG.set('unidades', UNIS);
  document.body.classList.toggle('casa-cozinha', cozinha());
}
// trocar de unidade recarrega o app: cada módulo lê de novo os dados guardados daquela unidade
function entrarUnidade(id) {
  if (!UNIS.some(u => u.id === id)) return;
  if (id === UNI_ID && LSG.get('unidade', '') === id) { iniciar(); return; }
  LSG.set('unidade', id); history.replaceState(null, '', '#inicio'); location.reload();
}
/* quantidades: até 3 casas decimais (kg), mostradas com vírgula */
const arred = n => Math.round(Number(n) * 1000) / 1000;
const fq = n => { const v = arred(n); return isFinite(v) ? String(v).replace('.', ',') : ''; };
/* locais e tipos de operação: 'tr:origem>destino' e 'inv:local'; a Casa Francinete usa os nomes antigos */
const TIPOS_LEGADO = { transferencia: 'tr:estoque>loja', transf_retorno: 'tr:loja>estoque', inv_loja: 'inv:loja', inv_estoque: 'inv:estoque' };
function tipoInfo(t) {
  t = TIPOS_LEGADO[t] || String(t || '');
  let m = /^tr:([a-z0-9_]+)>([a-z0-9_]+)$/.exec(t);
  if (m) return { tr: true, de: m[1], para: m[2] };
  m = /^inv:([a-z0-9_]+)$/.exec(t);
  return m ? { tr: false, local: m[1] } : { tr: false, local: '' };
}
const nomeLocal = id => (UNI.locais.find(l => l.id === id) || { nome: id }).nome;
const subTipo = t => { const i = tipoInfo(t); return i.tr ? nomeLocal(i.de) + ' para ' + nomeLocal(i.para) : nomeLocal(i.local); };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const nomeTipo = t => (tipoInfo(t).tr ? 'Transferência' : 'Contagem') + ' · ' + subTipo(t);
const ST = { aberta: ['Em aberto', 'st-aberta'], finalizada: ['Finalizado parcialmente', 'st-parcial'], aprovada: ['Totalmente finalizada', 'st-total'], cancelada: ['Cancelada', 'st-cancelada'], excluida: ['Excluída', 'st-cancelada'] };
const pill = s => { const x = ST[s.status] || [s.status, '']; return `<span class="st ${x[1]}">${x[0]}</span>`; };
const PODE = { lancar: ['admin', 'gerente', 'estoquista'], requisitar: ['admin', 'gerente', 'vendedora', 'colaborador', 'requisitante'], separar: ['admin', 'gerente', 'estoquista', 'colaborador'], receber: ['admin', 'gerente', 'vendedora', 'colaborador'], contar: ['admin', 'gerente', 'estoquista', 'vendedora', 'colaborador'], gestao: ['admin', 'gerente'], produtos: ['admin'], acessos: ['admin'] };
const pode = a => !!(AUTH && PODE[a].includes(AUTH.papel));
const PAPEIS = [['admin', 'Administrador', 'Tudo, inclusive produtos e acessos'], ['gerente', 'Gerente', 'Operação, aprovação e arquivo do Cloudfy'], ['estoquista', 'Estoquista', 'Separa requisições, faz transferências e contagens'], ['vendedora', 'Vendedora', 'Pede ao estoque, recebe e faz contagens'], ['colaborador', 'Colaborador', 'Toda a operação, sem aprovação'], ['requisitante', 'Requisitante', 'Pede insumos ao estoque (cozinha, bar, salão)']];
const nomePapel = p => (PAPEIS.find(x => x[0] === p) || [p, 'Equipe'])[1];
const REQST = { pendente: ['Pedida', 'st-aberta'], em_separacao: ['Em separação', 'st-parcial'], liberada: ['A caminho da loja', 'st-roxo'], recebida: ['Recebida', 'st-total'], cancelada: ['Cancelada', 'st-cancelada'], excluida: ['Excluída', 'st-cancelada'] };
const reqPill = q => { const x = REQST[q.status] || [q.status, '']; return `<span class="st ${x[1]}">${x[0]}</span>`; };
const ehTransf = s => tipoInfo(s.tipo).tr;
const titS = s => (ehTransf(s) ? 'Transferência ' + (s.lote || 1) : 'Contagem');
const nomeS = s => titS(s) + ' · ' + subTipo(s.tipo);
const dataBR = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
// grupo para mostrar: na Casa Francinete, os grupos de sempre; nas outras unidades, a última parte do grupo do Cloudfy
const grupo = g => {
  const u = String(g || '').toUpperCase();
  if (u.includes('FRANCINETE')) { for (const [k, v] of [['BARRO', 'Barro'], ['MADEIRA', 'Madeira'], ['CACHACA', 'Cachaças'], ['DOCES', 'Doces'], ['BALAS', 'Balas'], ['PIMENTA', 'Pimentas'], ['MINIATURA', 'Miniaturas'], ['PANOS', 'Panos'], ['PANELA', 'Panelas'], ['FRIOS', 'Frios'], [' MEL', 'Mel']]) if (u.includes(k)) return v; return 'Outros'; }
  if (g && /^[A-ZÀ-ú][a-zà-ú]/.test(g)) return g;
  const t = String(g || '').split(' - ').pop().replace(/^\(\d+\)\s*/, '').trim().toLowerCase();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Outros';
};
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
// acesso: guardado para todas as unidades (aparelhos antigos tinham na área da Casa Francinete)
let AUTH = LSG.get('auth', null) || (() => { try { const v = JSON.parse(localStorage.getItem('cf_auth') || 'null'); if (v) LSG.set('auth', v); return v; } catch (e) { return null; } })();
if (AUTH && UNI.papel) AUTH.papel = UNI.papel;
const guardarAuth = () => LSG.set('auth', AUTH);
async function api(acao, dados, silencioso) {
  if (!API || API.indexOf('http') !== 0) throw new Error('Endereço do servidor não configurado em config.js.');
  if (!silencioso) progresso(1);
  let j;
  try {
    const r = await fetch(API, { method: 'POST', body: JSON.stringify(Object.assign({ acao, token: AUTH && AUTH.token, unidade: UNI_ID }, dados || {})) });
    j = await r.json();
  } catch (e) { throw new Error('Sem conexão com o servidor. Verifique a internet.'); }
  finally { if (!silencioso) progresso(-1); }
  if (!j.ok) {
    if (j.erro === 'SESSAO_EXPIRADA') { sair('Seu acesso expirou. Entre de novo com o PIN.'); throw new Error('Acesso expirado.'); }
    if (j.erro === 'SEM_ACESSO_UNIDADE') { semAcessoUnidade(); throw new Error('Você não tem mais acesso a esta unidade.'); }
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
const TELAS = ['unidade', 'rcznova', 'rcz', 'rczs', 'insumos', 'login', 'inicio', 'novo', 'leitura', 'finalizar', 'reqnova', 'req', 'pin', 'conferencia', 'exportar', 'produtos', 'usuarios', 'usuario', 'revisar', 'posicao', 'compras'];
// profundidade de cada tela: define se a transição avança (entra pela direita) ou volta
const PROF = { unidade: 0, rcznova: 1, rczs: 1, insumos: 1, rcz: 2, login: 0, inicio: 0, novo: 1, reqnova: 1, req: 1, pin: 1, conferencia: 1, exportar: 1, produtos: 1, usuarios: 1, usuario: 2, leitura: 2, finalizar: 3, revisar: 3, posicao: 1, compras: 1 };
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
  for (const f of ['pdf', 'cif', 'vdf', 'rcar', 'insf']) if (folhaAberta(f)) fecharFolha(f);
  if (cozinha()) {
    if (h === 'rcz-nova' && pode('requisitar')) { mostrarTela('rcznova'); prepRczNova(); return; }
    if (h === 'rcz' && RZ_ID) { mostrarTela('rcz'); prepRcz(); return; }
    if (h === 'rczs' && (pode('separar') || pode('lancar'))) { mostrarTela('rczs'); prepRczs(); return; }
    if (h === 'insumos' && pode('produtos')) { mostrarTela('insumos'); prepInsumos(); return; }
  }
  if (h === 'novo-requisicao' && pode('requisitar')) { mostrarTela('reqnova'); prepReqNova(); return; }
  if (h === 'req' && REQ_ID) { mostrarTela('req'); prepReq(); return; }
  if (h === 'pin') { mostrarTela('pin'); for (const k of ['pn-atual', 'pn-novo', 'pn-conf']) $(k).value = ''; $('pn-msg').textContent = ''; return; }
  if (h === 'novo-transferencia' || h === 'novo-contagem') { prepNovo(h.slice(5)); mostrarTela('novo'); return; }
  if (h === 'leitura' && ATUAL) { mostrarTela('leitura'); entrarLeitura(); return; }
  if (h === 'finalizar' && ATUAL) { mostrarTela('finalizar'); prepFinalizar(); return; }
  if (adm && h === 'compras') { mostrarTela('compras'); prepCompras(); return; }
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
    const ult = atual || LSG.get('ultimoNome', '') || LS.get('ultimoNome', ''); if (ult && j.nomes.includes(ult)) $('l-nome').value = ult;
  } catch (e) { sel.classList.remove('carregando'); $('l-nome').innerHTML = '<option value="">Sem conexão</option>'; $('l-msg').textContent = e.message; }
}
$('l-entrar').onclick = async () => {
  const nome = $('l-nome').value, pin = $('l-pin').value.trim();
  if (!nome || !pin) { $('l-msg').textContent = 'Escolha o nome e digite o PIN.'; return; }
  ocupado($('l-entrar'), true); $('l-msg').textContent = '';
  try {
    const j = await api('login', { nome, pin });
    AUTH = { token: j.token, nome: j.nome, papel: j.papel }; guardarAuth(); LSG.set('ultimoNome', j.nome);
    UNIS = j.unidades || []; LSG.set('unidades', UNIS);
    $('l-pin').value = ''; $('l-msg').textContent = '';
    // quem trabalha numa unidade só entra direto; quem tem mais de uma escolhe
    if (UNIS.length === 1) entrarUnidade(UNIS[0].id); else telaUnidades();
  } catch (e) { $('l-msg').textContent = e.message; }
  ocupado($('l-entrar'), false);
};
$('l-pin').addEventListener('keydown', e => { if (e.key === 'Enter') $('l-entrar').click(); });
function telaUnidades(msg) {
  mostrarTela('unidade');
  $('un-ola').textContent = 'Olá, ' + String(AUTH.nome || '').split(' ')[0] + '.';
  $('un-msg').textContent = msg || '';
  $('un-lista').innerHTML = UNIS.map(u => `<li><button data-un="${esc(u.id)}"${u.id === UNI_ID && LSG.get('unidade', '') ? ' aria-current="true"' : ''}><span class="un-ic">${esc(iniciais(u.nome))}</span><span class="txt"><strong>${esc(u.nome)}</strong><small>${esc(nomePapel(u.papel))} · ${esc(u.locais.map(l => l.nome).join(', '))}</small></span><svg class="seta"><use href="#i-seta"/></svg></button></li>`).join('');
}
$('un-lista').onclick = e => { const b = e.target.closest('button[data-un]'); if (!b) return; b.classList.add('indo'); entrarUnidade(b.dataset.un); };
$('un-sair').onclick = () => sair();
function semAcessoUnidade() {
  UNIS = UNIS.filter(u => u.id !== UNI_ID); LSG.set('unidades', UNIS); LSG.del('unidade');
  if (UNIS.length) telaUnidades('Seu acesso a ' + UNI.nome + ' foi retirado. Escolha outra unidade.'); else sair('Seu usuário não tem acesso a nenhuma unidade.');
}
function sair(msg) { clearTimeout(toastT); $('toast').classList.remove('on'); $('toast').hidden = true; pararCamera(); AUTH = null; ATUAL = null; USUARIOS = []; USU_ALVO = null; LSG.del('auth'); LSG.del('unidades'); LSG.del('unidade'); try { localStorage.removeItem('cf_auth'); } catch (e) {} LS.del('atual'); telaLogin(msg); }
$('sair').onclick = () => {
  if (fila().length) { toast('Há ' + fila().length + ' leitura(s) ainda não enviada(s). Conecte-se à internet e aguarde o envio antes de sair.'); agendarEnvio(0); return; }
  if (!confirmarDuplo($('sair'), 'Toque de novo para sair')) return; sair();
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
document.body.classList.toggle('casa-cozinha', cozinha());
