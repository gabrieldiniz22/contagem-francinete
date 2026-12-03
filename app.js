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
const TIPOS = { transferencia: 'Transferência Estoque para Loja', inv_loja: 'Inventário Loja', inv_estoque: 'Inventário Estoque Padrão' };
const grupo = g => { const u = String(g).toUpperCase(); for (const [k, v] of [['BARRO', 'Barro'], ['MADEIRA', 'Madeira'], ['CACHACA', 'Cachaças'], ['DOCES', 'Doces'], ['BALAS', 'Balas'], ['PIMENTA', 'Pimentas'], ['MINIATURA', 'Miniaturas'], ['PANOS', 'Panos'], ['PANELA', 'Panelas'], ['FRIOS', 'Frios'], [' MEL', 'Mel']]) if (u.includes(k)) return v; return g && /^[A-ZÀ-ú][a-zà-ú]/.test(g) ? g : 'Outros'; };
const fmtData = iso => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };

/* ---------- servidor ---------- */
let AUTH = LS.get('auth', null);
async function api(acao, dados) {
  if (!API || API.indexOf('http') !== 0) throw new Error('Endereço do servidor não configurado em config.js.');
  const r = await fetch(API, { method: 'POST', body: JSON.stringify(Object.assign({ acao, token: AUTH && AUTH.token }, dados || {})) });
  const j = await r.json();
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
async function carregarCatalogo() {
  try { const j = await api('catalogo'); LS.set('cat', j.produtos); indexar(j.produtos); }
  catch (e) { indexar(LS.get('cat', [])); if (!CAT.length) throw e; }
}

/* ---------- login ---------- */
async function telaLogin(msg) {
  $('v-app').hidden = true; $('v-login').hidden = false; $('l-msg').textContent = msg || '';
  try {
    const j = await api('nomes');
    $('l-nome').innerHTML = '<option value="">Escolha seu nome</option>' + j.nomes.map(n => `<option>${esc(n)}</option>`).join('');
    const ult = LS.get('ultimoNome', ''); if (ult && j.nomes.includes(ult)) $('l-nome').value = ult;
  } catch (e) { $('l-nome').innerHTML = '<option value="">Sem conexão</option>'; $('l-msg').textContent = e.message; }
}
$('l-entrar').onclick = async () => {
  const nome = $('l-nome').value, pin = $('l-pin').value.trim();
  if (!nome || !pin) { $('l-msg').textContent = 'Escolha o nome e digite o PIN.'; return; }
  $('l-entrar').disabled = true; $('l-msg').textContent = 'Entrando…';
  try {
    const j = await api('login', { nome, pin });
    AUTH = { token: j.token, nome: j.nome, papel: j.papel }; LS.set('auth', AUTH); LS.set('ultimoNome', j.nome);
    $('l-pin').value = ''; await iniciar();
  } catch (e) { $('l-msg').textContent = e.message; }
  $('l-entrar').disabled = false;
};
$('l-pin').addEventListener('keydown', e => { if (e.key === 'Enter') $('l-entrar').click(); });
function sair(msg) { pararCamera(); AUTH = null; LS.del('auth'); LS.del('cat'); telaLogin(msg); }
$('sair').onclick = () => { if (fila().length && !confirmarDuplo($('sair'), 'Há leituras não enviadas. Toque de novo para sair')) return; sair(); };

/* ---------- navegação ---------- */
const ABAS = [['transferencia', 'Transferência', 'leitura'], ['contagem', 'Contagem', 'leitura'], ['conferencia', 'Conferência', 'conferencia', 1], ['exportar', 'Gerar txt', 'exportar', 1], ['produtos', 'Produtos', 'produtos', 1]];
let abaAtual = 'transferencia';
function montarNav() {
  const adm = AUTH.papel === 'admin';
  $('nav').innerHTML = ABAS.filter(a => adm || !a[3]).map(a => `<button data-a="${a[0]}" aria-selected="${a[0] === abaAtual}">${a[1]}</button>`).join('');
}
$('nav').onclick = e => { const b = e.target.closest('button[data-a]'); if (b) irPara(b.dataset.a); };
function irPara(a) {
  if (AUTH.papel !== 'admin' && ABAS.find(x => x[0] === a)[3]) a = 'transferencia';
  abaAtual = a; montarNav();
  const sec = ABAS.find(x => x[0] === a)[2];
  for (const s of document.querySelectorAll('.tab')) s.hidden = s.id !== 't-' + sec;
  if (sec !== 'leitura') pararCamera();
  if (a === 'transferencia') entrarLeitura('transferencia');
  if (a === 'contagem') entrarLeitura(LS.get('invTipo', 'inv_loja'));
  if (a === 'conferencia') prepConferencia();
  if (a === 'exportar') prepExportar();
  if (a === 'produtos') prepProdutos();
}

/* ---------- leitura ---------- */
let TIPO = null, SES = null;
const meus = () => LS.get('meus_' + (SES && SES.id), {});
const setMeus = v => LS.set('meus_' + SES.id, v);
const logS = () => LS.get('log_' + (SES && SES.id), []);
const fila = () => LS.get('fila', []);

async function entrarLeitura(tipo) {
  TIPO = tipo;
  $('seg-inv').hidden = tipo === 'transferencia';
  for (const b of $('seg-inv').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.tipo === tipo);
  SES = LS.get('ses_' + tipo, null);
  infoSessao(); lista();
  try {
    if (PRE && PRE.tipo === tipo) { const p = PRE; PRE = null; aplicarSessao(p.sessao, p.minhas); }
    else { const nova = !SES; const j = await api('abrir', { tipo, comMinhas: true }); aplicarSessao(j.sessao, nova || SES.id !== j.sessao.id ? j.minhas : null); }
  } catch (e) { if (!SES) $('sessao-info').textContent = 'Sem conexão para abrir a contagem. ' + e.message; }
  focar();
}
let PRE = null;
function aplicarSessao(s, minhas) {
  if (!s) return; const trocou = !SES || SES.id !== s.id;
  SES = s; LS.set('ses_' + TIPO, SES);
  if (minhas && (trocou || !Object.keys(meus()).length)) setMeus(minhas);
  infoSessao(); lista();
}
function infoSessao() {
  $('sessao-info').innerHTML = SES ? `<b>${esc(TIPOS[SES.tipo])}</b> · aberta por ${esc(SES.abertaPor)} em ${esc(fmtData(SES.abertaEm))}` : 'Abrindo contagem…';
}
$('seg-inv').onclick = e => { const b = e.target.closest('button[data-tipo]'); if (!b) return; LS.set('invTipo', b.dataset.tipo); entrarLeitura(b.dataset.tipo); };

let ac = null;
function som(ok) {
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = ok ? 1250 : 210; o.type = ok ? 'sine' : 'square'; g.gain.value = .1; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + (ok ? .07 : .4)); } catch (e) {}
  try { navigator.vibrate && navigator.vibrate(ok ? 40 : [90, 60, 90]); } catch (e) {}
}
function mostrar(cls, nome, cod, qt) { const u = $('ultimo'); u.className = 'ultimo ' + cls; u.innerHTML = `<div class="nome">${esc(nome)}</div><div class="cod">${esc(cod)}</div><div class="qt">${esc(qt)}</div>`; }

function registrar(c, q, lido) {
  if (!SES) { som(false); mostrar('err', 'Contagem ainda não aberta', 'Verifique a internet e tente de novo', '!'); return false; }
  const f = fila(); f.push({ id: uid(), s: SES.id, c, q, lido: lido || '', t: new Date().toISOString() }); LS.set('fila', f);
  const m = meus(); m[c] = (m[c] || 0) + q; if (m[c] <= 0) delete m[c]; setMeus(m);
  const l = logS(); l.push([c, q]); if (l.length > 500) l.shift(); LS.set('log_' + SES.id, l);
  lista(); agendarEnvio(); return true;
}
function ler(valor, origem) {
  const v = String(valor).replace(/\s+/g, ''); if (!v) return;
  const q = Math.max(1, parseInt($('mult').value, 10) || 1);
  const p = achar(v);
  if (!p) {
    const nr = LS.get('nr_' + (SES && SES.id), {}); nr[v] = (nr[v] || 0) + 1; LS.set('nr_' + (SES && SES.id), nr);
    som(false); mostrar('err', 'Código não cadastrado', v + ' · não entrou na contagem', '!'); lista(); return;
  }
  if (!registrar(p.c, q, v)) return;
  som(true); $('mult').value = 1;
  mostrar('ok', p.n, 'Cód. ' + p.c + ' · ' + p.gr + (q > 1 ? ' · +' + q : '') + (origem ? ' · ' + origem : ''), meus()[p.c] || 0);
}
$('codigo').addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== 'Tab') return; e.preventDefault(); const v = e.target.value; e.target.value = ''; ler(v); });
$('teclado').checked = LS.get('teclado', false);
const kb = () => { $('codigo').inputMode = $('teclado').checked ? 'numeric' : 'none'; };
kb(); $('teclado').onchange = () => { LS.set('teclado', $('teclado').checked); kb(); $('codigo').blur(); $('codigo').focus(); };
$('desfazer').onclick = () => {
  if (!SES) return; const l = logS(); const u = l.pop(); if (!u) { mostrar('', 'Nada para desfazer', '', '0'); return; }
  LS.set('log_' + SES.id, l); const f = fila(); f.push({ id: uid(), s: SES.id, c: u[0], q: -u[1], lido: 'desfeito', t: new Date().toISOString() }); LS.set('fila', f);
  const m = meus(); m[u[0]] = (m[u[0]] || 0) - u[1]; if (m[u[0]] <= 0) delete m[u[0]]; setMeus(m);
  lista(); agendarEnvio(); mostrar('', 'Desfeito: ' + nomeDe(u[0]), 'Cód. ' + u[0], meus()[u[0]] || 0);
};
$('lista').onclick = e => {
  const b = e.target.closest('button[data-c]'); if (!b) return; const c = b.dataset.c, q = +b.dataset.q;
  if (q < 0 && !(meus()[c] > 0)) return;
  const f = fila(); f.push({ id: uid(), s: SES.id, c, q, lido: 'ajuste', t: new Date().toISOString() }); LS.set('fila', f);
  const m = meus(); m[c] = (m[c] || 0) + q; if (m[c] <= 0) delete m[c]; setMeus(m); lista(); agendarEnvio();
};
$('filtro').oninput = () => lista();
function lista() {
  const m = SES ? meus() : {}; const f = $('filtro').value.trim().toUpperCase();
  let ks = Object.keys(m).filter(k => m[k] > 0).sort((a, b) => nomeDe(a).localeCompare(nomeDe(b), 'pt'));
  const un = ks.reduce((a, k) => a + m[k], 0), n = ks.length;
  if (f) ks = ks.filter(k => nomeDe(k).toUpperCase().includes(f) || k === f);
  $('resumo').innerHTML = `<b>${n}</b> produtos · <b>${un}</b> unidades`;
  $('lista').innerHTML = ks.length ? ks.map(k => `<tr><td>${esc(nomeDe(k))} <small>${esc(k)}</small></td><td class="n"><b>${m[k]}</b></td><td class="n"><button class="mini" data-c="${esc(k)}" data-q="-1" aria-label="Menos um">−</button> <button class="mini" data-c="${esc(k)}" data-q="1" aria-label="Mais um">+</button></td></tr>`).join('')
    : `<tr><td colspan="3" class="vazio">${f ? 'Nada no filtro.' : 'Nenhuma leitura ainda nesta contagem.'}</td></tr>`;
  const nr = LS.get('nr_' + (SES && SES.id), {}); const nk = Object.keys(nr);
  $('nr-card').hidden = !nk.length; $('nr').innerHTML = nk.map(k => `<li>${esc(k)} <small>· ${nr[k]}x</small></li>`).join('');
}
$('q').oninput = () => {
  const t = $('q').value.trim().toUpperCase().split(/\s+/).filter(Boolean); if (!t.length) { $('qres').innerHTML = ''; return; }
  const r = CAT.filter(p => t.every(w => p.n.toUpperCase().includes(w) || p.c === w)).slice(0, 30);
  $('qres').innerHTML = r.length ? r.map(p => `<li><button data-c="${esc(p.c)}">${esc(p.n)} <small>· ${esc(p.c)} · ${esc(p.gr)}</small></button></li>`).join('') : '<li class="msg">Nenhum produto com esse nome.</li>';
};
$('qres').onclick = e => { const b = e.target.closest('button[data-c]'); if (b) ler(b.dataset.c, 'pela busca'); };
function focar() { if (!$('t-leitura').hidden && !CAM) $('codigo').focus({ preventScroll: true }); }
document.addEventListener('click', () => setTimeout(() => { const a = document.activeElement; if (!a || a === document.body) focar(); }, 0));

/* ---------- câmera ---------- */
let CAM = null, ultimoCod = '', ultimoVisto = 0, ultimaLeitura = 0;
const MESMO_MS = 1300, QUALQUER_MS = 450;
let libCam = null;
const carregarLib = () => libCam || (libCam = new Promise((ok, err) => { if (window.Html5Qrcode) return ok(); const s = document.createElement('script'); s.src = 'vendor/html5-qrcode.min.js'; s.onload = ok; s.onerror = () => { libCam = null; err(); }; document.head.appendChild(s); }));
async function abrirCamera() {
  $('cam-btn').textContent = 'Abrindo câmera…';
  try { await carregarLib(); } catch (e) { $('cam-btn').textContent = 'Abrir câmera'; mostrar('err', 'Leitor da câmera não carregou', 'Verifique a internet e tente de novo', '!'); return; }
  const F = window.Html5QrcodeSupportedFormats;
  $('camera').hidden = false; $('cam-btn').textContent = 'Fechar câmera';
  CAM = new Html5Qrcode('reader', { verbose: false, formatsToSupport: [F.CODE_128, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_39, F.ITF], experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
  try {
    await CAM.start({ facingMode: 'environment' }, { fps: 12, qrbox: (w, h) => ({ width: Math.floor(w * .85), height: Math.floor(Math.min(h, w) * .45) }), aspectRatio: 1.333 }, lidoCamera, () => {});
  } catch (e) {
    CAM = null; $('camera').hidden = true; $('cam-btn').textContent = 'Abrir câmera';
    mostrar('err', 'Não foi possível abrir a câmera', 'Permita o acesso à câmera para este site nas configurações do navegador', '!');
  }
}
function lidoCamera(txt) {
  const agora = Date.now(); const v = String(txt).trim();
  if (v === ultimoCod && agora - ultimoVisto < MESMO_MS) { ultimoVisto = agora; return; }
  if (agora - ultimaLeitura < QUALQUER_MS) return;
  ultimoCod = v; ultimoVisto = agora; ultimaLeitura = agora;
  $('camera').classList.add('flash'); setTimeout(() => $('camera').classList.remove('flash'), 250);
  ler(v, 'câmera');
}
async function pararCamera() {
  if (!CAM) return; const c = CAM; CAM = null;
  try { await c.stop(); c.clear(); } catch (e) {}
  $('camera').hidden = true; $('cam-btn').textContent = 'Abrir câmera';
}
$('cam-btn').onclick = () => CAM ? pararCamera() : abrirCamera();
document.addEventListener('visibilitychange', () => { if (document.hidden) pararCamera(); });

/* ---------- envio em segundo plano ---------- */
let timer = null, enviando = false;
function agendarEnvio(ms) { clearTimeout(timer); timer = setTimeout(enviar, ms == null ? 1500 : ms); statusSync(); }
function statusSync(erro) {
  const n = fila().length, el = $('sync');
  el.className = 'sync' + (erro ? ' off' : n ? ' pend' : '');
  el.textContent = erro ? 'Sem conexão · ' + n + ' guardadas' : n ? n + ' para enviar' : 'Tudo enviado';
}
async function enviar() {
  if (enviando || !AUTH) return; const f = fila(); if (!f.length) { statusSync(); return; }
  enviando = true;
  const porSes = {}; for (const l of f) (porSes[l.s] = porSes[l.s] || []).push(l);
  let erro = false;
  for (const s of Object.keys(porSes)) {
    const lote = porSes[s].slice(0, 200);
    try {
      const j = await api('enviar', { sessao: s, leituras: lote });
      const ok = new Set(j.recebidos); LS.set('fila', fila().filter(l => !ok.has(l.id)));
    } catch (e) {
      if (/já foi/.test(e.message)) {
        LS.set('fila', fila().filter(l => l.s !== s)); LS.del('meus_' + s); LS.del('log_' + s);
        mostrar('err', 'Esta contagem foi fechada pelo administrador', 'Abrindo uma nova contagem', '!');
        if (TIPO) { LS.del('ses_' + TIPO); entrarLeitura(TIPO); }
      } else erro = true;
    }
  }
  enviando = false; statusSync(erro);
  if (fila().length) agendarEnvio(erro ? 8000 : 300);
}
window.addEventListener('online', () => agendarEnvio(0));
setInterval(() => { if (fila().length) agendarEnvio(0); }, 20000);

/* ---------- administrador: conferência ---------- */
let SESSOES = [];
async function carregarSessoes() { const j = await api('sessoes'); SESSOES = j.sessoes; }
const optSes = (lista, vazio) => (vazio ? `<option value="">${vazio}</option>` : '') + lista.map(s => `<option value="${esc(s.id)}">${esc(TIPOS[s.tipo] || s.tipo)} · ${esc(fmtData(s.abertaEm))} · ${s.status === 'aberta' ? 'aberta' : 'finalizada'}</option>`).join('');
const grupos = () => [...new Set(CAT.map(p => p.gr))].sort((a, b) => a.localeCompare(b, 'pt'));
async function prepConferencia() {
  $('c-grupo').innerHTML = '<option value="">Todos os grupos</option>' + grupos().map(g => `<option>${esc(g)}</option>`).join('');
  try {
    await carregarSessoes();
    $('c-loja').innerHTML = optSes(SESSOES.filter(s => s.tipo === 'inv_loja'), 'Não usar');
    $('c-est').innerHTML = optSes(SESSOES.filter(s => s.tipo === 'inv_estoque'), 'Não usar');
  } catch (e) { $('c-pos').textContent = e.message; }
}
$('c-ir').onclick = async () => {
  const loja = $('c-loja').value, est = $('c-est').value;
  if (!loja && !est) { $('c-pos').textContent = 'Escolha pelo menos uma contagem.'; return; }
  $('c-pos').textContent = 'Conferindo…';
  try { const j = await api('conferencia', { loja, estoque: est }); DADOS_CONF = j; desenharConf(); }
  catch (e) { $('c-pos').textContent = e.message; }
};
let DADOS_CONF = null;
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
  $('c-pos').textContent = 'Saldo do sistema carregado em ' + (fmtData(j.posicaoEm) || 'data desconhecida') + '. Vendas posteriores aparecem como falta.';
}

/* ---------- administrador: exportar ---------- */
async function prepExportar() {
  $('e-grupo').innerHTML = grupos().map(g => `<option>${esc(g)}</option>`).join('');
  try { await carregarSessoes(); $('e-ses').innerHTML = optSes(SESSOES); await infoExport(); } catch (e) { $('e-info').textContent = e.message; }
}
async function infoExport() {
  const id = $('e-ses').value; $('e-saida').value = ''; $('e-baixar').disabled = $('e-copiar').disabled = true; $('e-msg').textContent = '';
  const s = SESSOES.find(x => x.id === id); if (!s) { $('e-info').textContent = 'Nenhuma contagem ainda.'; return; }
  $('e-zeros').hidden = s.tipo === 'transferencia';
  $('e-aviso').textContent = s.tipo === 'transferencia' ? 'Importe no Cloudfy na transferência do Estoque para a Loja, como já faz hoje com o txt.' : 'No inventário, produtos fora do arquivo mantêm o saldo atual no Cloudfy. Marque a opção de zeros só para o grupo contado por inteiro.';
  $('e-info').textContent = 'Carregando resumo…';
  try {
    const r = await api('resumo', { sessao: id });
    const ks = Object.keys(r.totais).filter(k => r.totais[k] > 0), un = ks.reduce((a, k) => a + r.totais[k], 0);
    const pu = Object.entries(r.porUsuario).map(([u, q]) => `${u}: ${q}`).join(' · ');
    $('e-info').textContent = `${ks.length} produtos, ${un} unidades, ${r.leituras} leituras. ${pu ? 'Por pessoa: ' + pu + '.' : ''} ${s.status === 'finalizada' ? 'Finalizada por ' + s.finalizadaPor + ' em ' + fmtData(s.finalizadaEm) + '.' : ''}`;
  } catch (e) { $('e-info').textContent = e.message; }
}
$('e-ses').onchange = infoExport;
let TXT = '';
const nomeArq = () => { const s = SESSOES.find(x => x.id === $('e-ses').value); return (s ? s.id : 'contagem') + '.txt'; };
$('e-gerar').onclick = async () => {
  const id = $('e-ses').value; if (!id) return;
  try {
    const j = await api('exportar', { sessao: id, grupoZeros: !$('e-zeros').hidden && $('e-zero').checked ? $('e-grupo').value : '' });
    TXT = j.texto; $('e-saida').value = TXT; $('e-baixar').disabled = $('e-copiar').disabled = !TXT;
    $('e-msg').textContent = TXT ? `${TXT.split('\r\n').length} linhas. Arquivo: ${nomeArq()}` : 'Nada para exportar.';
  } catch (e) { $('e-msg').textContent = e.message; }
};
$('e-baixar').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([TXT], { type: 'text/plain' })); a.download = nomeArq(); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
$('e-copiar').onclick = async () => { try { await navigator.clipboard.writeText(TXT); $('e-msg').textContent = 'Copiado.'; } catch (e) { $('e-saida').select(); $('e-msg').textContent = 'Texto selecionado para copiar.'; } };
async function mudarStatus(acao, botao, texto) {
  const id = $('e-ses').value; if (!id || !confirmarDuplo(botao, texto)) return;
  try { await api(acao, { sessao: id }); $('e-msg').textContent = acao === 'finalizar' ? 'Contagem finalizada.' : 'Contagem cancelada.'; await prepExportar(); } catch (e) { $('e-msg').textContent = e.message; }
}
$('e-final').onclick = () => mudarStatus('finalizar', $('e-final'), 'Toque de novo para finalizar');
$('e-cancel').onclick = () => mudarStatus('cancelar', $('e-cancel'), 'Toque de novo para cancelar');

/* ---------- administrador: produtos ---------- */
function prepProdutos() {
  $('p-info').textContent = `${CAT.length} produtos carregados no app.`;
  $('p-multi').innerHTML = CAT.filter(p => p.b.length > 1).map(p => `<tr><td>${esc(p.n)}</td><td>${esc(p.c)}</td><td><small>${p.b.map(esc).join(' · ')}</small></td></tr>`).join('') || '<tr><td colspan="3" class="vazio">Nenhum.</td></tr>';
}
$('p-arq').onchange = e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const ler = enc => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsText(f, enc); });
  (async () => {
    let t = await ler('utf-8'); if (t.includes(String.fromCharCode(65533))) t = await ler('iso-8859-1');
    $('p-msg').textContent = 'Enviando…';
    try { const j = await api('importar', { texto: t }); LS.del('versaoCat'); await carregarCatalogo(); prepProdutos(); $('p-msg').textContent = `${j.importados} produtos importados.`; }
    catch (err) { $('p-msg').textContent = err.message; }
  })();
};

/* ---------- utilidades ---------- */
const pend = new WeakMap();
function confirmarDuplo(btn, texto) {
  if (pend.get(btn)) { clearTimeout(pend.get(btn).t); btn.textContent = pend.get(btn).orig; pend.delete(btn); return true; }
  const orig = btn.textContent; btn.textContent = texto;
  pend.set(btn, { orig, t: setTimeout(() => { btn.textContent = orig; pend.delete(btn); }, 3500) });
  return false;
}

/* rótulos das tabelas empilhadas no celular */
new MutationObserver(() => { for (const c of document.querySelectorAll('.stack td:not([data-l])')) { let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan; c.dataset.l = (c.closest('table').rows[0].cells[i] || {}).textContent || ''; } }).observe(document.body, { childList: true, subtree: true });

/* ---------- início ---------- */
async function iniciar() {
  $('v-login').hidden = true; $('v-app').hidden = false;
  $('quem').textContent = AUTH.nome + (AUTH.papel === 'admin' ? ' · administrador' : '');
  indexar(LS.get('cat', []));
  const sesCache = LS.get('ses_transferencia', null);
  const req = { tipo: 'transferencia', versaoCat: CAT.length ? LS.get('versaoCat', '') : '', sessaoAtual: sesCache ? sesCache.id : '' };
  const pronto = api('inicio', req);
  TIPO = 'transferencia'; SES = sesCache; abaAtual = 'transferencia'; montarNav();
  for (const s of document.querySelectorAll('.tab')) s.hidden = s.id !== 't-leitura';
  $('seg-inv').hidden = true; infoSessao(); lista(); statusSync(); focar();
  try {
    const j = await pronto;
    if (j.produtos) { LS.set('cat', j.produtos); indexar(j.produtos); }
    LS.set('versaoCat', j.versaoCat); AUTH.papel = j.papel; LS.set('auth', AUTH);
    $('quem').textContent = AUTH.nome + (AUTH.papel === 'admin' ? ' · administrador' : '');
    montarNav();
    if (TIPO === 'transferencia') aplicarSessao(j.sessao, j.minhas); else PRE = null;
  } catch (e) { if (!AUTH) return; mostrar('err', 'Sem conexão', 'As leituras ficam guardadas e são enviadas quando a internet voltar', '!'); }
  agendarEnvio(0);
}
if (AUTH && AUTH.token) iniciar(); else telaLogin();
})();
