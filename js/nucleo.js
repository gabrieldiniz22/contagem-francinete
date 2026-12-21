/* Ethos Controle · Núcleo: constantes, armazenamento local, servidor, catálogo, navegação entre telas, entrada e utilidades usadas por todos os módulos. */
'use strict';
// proteção contra moldura (clickjacking): o GitHub Pages não deixa mandar o cabeçalho que proíbe abrir o Ethos dentro
// de outro site; se alguém tentar, a página fica em branco
if (window.top !== window.self) document.documentElement.hidden = true;
/* unidades: um só servidor (config.js) atende todas. A pessoa entra com nome e PIN e, se trabalha em mais de uma
   unidade, escolhe em qual vai trabalhar. O aparelho guarda os dados de cada unidade separados. */
const API = (window.CONFIG || {}).API_URL;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// guardado do aparelho que vale para todas as unidades: acesso, unidades da pessoa e a escolhida
const LSG = {
  get(k, d) { try { const v = localStorage.getItem('ethos_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('ethos_' + k, JSON.stringify(v)); return true; } catch (e) { console.error('armazenamento', k, e); return false; } },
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
  // devolve se gravou: o celular pode estar sem espaço ou com o armazenamento bloqueado
  set(k, v) { try { localStorage.setItem(PFX + k, JSON.stringify(v)); return true; } catch (e) { console.error('armazenamento', k, e); return false; } },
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
const PODE = { lancar: ['admin', 'gerente', 'estoquista'], requisitar: ['admin', 'gerente', 'vendedora', 'colaborador', 'requisitante'], separar: ['admin', 'gerente', 'estoquista', 'colaborador'], receber: ['admin', 'gerente', 'vendedora', 'colaborador'], contar: ['admin', 'gerente', 'estoquista', 'vendedora', 'colaborador'], gestao: ['admin', 'gerente'], produtos: ['admin'], cadastro: ['admin', 'gerente', 'estoquista'], insumos: ['admin', 'gerente', 'estoquista'], etiquetas: ['admin', 'gerente', 'estoquista'], acessos: ['admin'] };
const pode = a => !!(AUTH && PODE[a].includes(AUTH.papel));
// txt do Cloudfy e histórico: gestão e estoquista, em qualquer situação da operação
const podeTxt = () => pode('gestao') || pode('lancar');
const PAPEIS = [['admin', 'Administrador', 'Tudo, inclusive produtos e acessos'], ['gerente', 'Gerente', 'Operação, aprovação e arquivo do Cloudfy'], ['estoquista', 'Estoquista', 'Separa requisições, faz transferências e contagens'], ['vendedora', 'Vendedora', 'Pede ao estoque, recebe e faz contagens'], ['colaborador', 'Colaborador', 'Toda a operação, sem aprovação'], ['requisitante', 'Requisitante', 'Pede insumos ao estoque (cozinha, bar, salão)']];
const nomePapel = p => (PAPEIS.find(x => x[0] === p) || [p, 'Equipe'])[1];
const REQST = { pendente: ['Pedida', 'st-aberta'], em_separacao: ['Em separação', 'st-parcial'], liberada: ['A caminho da loja', 'st-roxo'], recebida: ['Recebida', 'st-total'], cancelada: ['Cancelada', 'st-cancelada'], excluida: ['Excluída', 'st-cancelada'] };
const reqPill = q => { const x = REQST[q.status] || [q.status, '']; return `<span class="st ${x[1]}">${x[0]}</span>`; };
const ehTransf = s => tipoInfo(s.tipo).tr;
const titS = s => s.nome || (ehTransf(s) ? 'Transferência ' + (s.lote || 1) : 'Contagem' + ((s.lote || 1) > 1 ? ' ' + s.lote : ''));
const nomeS = s => titS(s) + ' · ' + subTipo(s.tipo);
const dataBR = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
// grupo para mostrar: na Casa Francinete, os grupos de sempre; nas outras unidades, a última parte do grupo do Cloudfy
const grupo = g => {
  const u = String(g || '').toUpperCase();
  if (u.includes('FRANCINETE')) { for (const [k, v] of [['BARRO', 'Barro'], ['MADEIRA', 'Madeira'], ['CACHACA', 'Cachaças'], ['DOCES', 'Doces'], ['BALAS', 'Balas'], ['PIMENTA', 'Pimentas'], ['MINIATURA', 'Miniaturas'], ['PANOS', 'Panos'], ['PANELA', 'Panelas'], ['FRIOS', 'Frios'], [' MEL', 'Mel']]) if (u.includes(k)) return v; return 'Outros'; }
  if (g && /^[A-ZÀ-ú][a-zà-ú]/.test(g)) return g;
  const t = String(g || '').split(/ - |\|/).pop().replace(/^\(\d+\)\s*/, '').trim().toLowerCase();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Outros';
};
/* toast: aviso curto que some sozinho, para confirmar o que acabou de acontecer.
   toast(texto) | toast(texto, ms) | toast(texto, { tipo: 'ok' | 'erro' | 'aviso', ms, acao: { texto: 'Desfazer', fn } })
   Erros ficam mais tempo e são anunciados na hora para leitor de tela; com ação, o toast aceita toque. */
let toastT = null;
function toast(t, op) {
  if (typeof op === 'number') op = { ms: op };
  op = op || {};
  // erro de servidor que não respondeu: o mesmo aviso, vindo de quem chamou, ganha o Tentar de novo
  if (op.tipo === 'erro' && !op.acao && REPETIR && REPETIR.msg === t && Date.now() - REPETIR.em < 3000) op = Object.assign({}, op, { acao: { texto: 'Tentar de novo', fn: REPETIR.fn } });
  const el = $('toast'), tipo = op.tipo || '';
  el.className = 'toast' + (tipo ? ' t-' + tipo : '') + (op.acao ? ' com-acao' : '');
  el.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
  el.innerHTML = (tipo ? `<svg class="t-ic" aria-hidden="true"><use href="${tipo === 'erro' ? '#i-x' : tipo === 'aviso' ? '#i-alerta' : '#i-ok'}"/></svg>` : '') + `<span>${esc(t)}</span>` + (op.acao ? `<button type="button">${esc(op.acao.texto)}</button>` : '');
  if (op.acao) el.querySelector('button').onclick = () => { esconderToast(); op.acao.fn(); };
  el.hidden = false; clearTimeout(toastT);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  toastT = setTimeout(esconderToast, op.ms || (tipo === 'erro' ? 6000 : op.acao ? 5500 : 3400));
}
function esconderToast() { const el = $('toast'); clearTimeout(toastT); el.classList.remove('on'); toastT = setTimeout(() => { el.hidden = true; }, 350); }

/* modal: decisão que não pode passar despercebida (apaga, substitui, marca como lançado) ou informação para guardar (PIN).
   dialogo({ titulo, texto, itens: [[rótulo, valor]], ok, cancelar, perigo, copiar }) devolve true quando a pessoa confirma.
   Sem 'cancelar', vira aviso com um botão só. */
let DLG = null;
function dialogo(o) {
  return new Promise(ok => {
    const d = $('dlg'), antes = document.activeElement;
    $('dlg-tit').textContent = o.titulo || '';
    $('dlg-txt').textContent = o.texto || ''; $('dlg-txt').hidden = !o.texto;
    $('dlg-itens').innerHTML = (o.itens || []).map(([r, v]) => `<li><span>${esc(r)}</span><b>${esc(v)}</b></li>`).join(''); $('dlg-itens').hidden = !(o.itens || []).length;
    // campo: pede um texto; o resultado é o texto digitado (ou false ao cancelar)
    const cp = $('dlg-campo'); cp.hidden = !o.campo; if (o.campo) { cp.value = o.campo.valor || ''; cp.placeholder = o.campo.dica || ''; cp.maxLength = o.campo.max || 60; }
    $('dlg-copiar').hidden = !o.copiar; $('dlg-copiar').textContent = 'Copiar ' + (o.copiarRotulo || '');
    $('dlg-ok').textContent = o.ok || 'Confirmar'; $('dlg-ok').className = 'btn ' + (o.perigo ? 'perigo-cheio' : 'pri');
    $('dlg-cancel').textContent = o.cancelar || 'Cancelar'; $('dlg-cancel').hidden = o.cancelar === false;
    const fechar = v => { if (!DLG) return; DLG = null; fecharFolha('dlg'); document.removeEventListener('keydown', tecla, true); if (antes && antes.focus) setTimeout(() => antes.focus({ preventScroll: true }), 50); ok(v); };
    const tecla = e => {
      if (e.key === 'Escape') { e.preventDefault(); fechar(false); }
      else if (e.key === 'Tab') { const f = [...d.querySelectorAll('button:not([hidden])')]; const i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
    };
    DLG = fechar;
    $('dlg-ok').onclick = () => fechar(o.campo ? cp.value.trim() : true);
    cp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); fechar(cp.value.trim()); } }; $('dlg-cancel').onclick = () => fechar(false);
    $('dlg-copiar').onclick = async () => { try { await navigator.clipboard.writeText(o.copiar); $('dlg-copiar').textContent = 'Copiado'; } catch (e) { $('dlg-copiar').textContent = 'Não foi possível copiar'; } };
    d.onclick = e => { if (e.target === d) fechar(false); };
    document.addEventListener('keydown', tecla, true);
    // em ação perigosa o foco começa em Cancelar: Enter sem pensar não apaga nada
    abrirFolha('dlg'); setTimeout(() => { if (o.campo) { cp.focus(); cp.select(); } else $(o.perigo && o.cancelar !== false ? 'dlg-cancel' : 'dlg-ok').focus({ preventScroll: true }); }, 60);
  });
}

/* balão de escolha: uma lista de opções (radio) fica recolhida mostrando só a escolhida; tocar abre a mesma
   lista no lugar (expandir o mesmo elemento), escolher fecha de novo com um pulso de confirmação.
   Menos opções à vista de uma vez (lei de Hick) e o resto da tela continua no foco. */
function recolher(el, vazio) {
  if (!el) return;
  el.classList.add('recolhe', 'fechado');
  if (!el.querySelector('.opcao-vazia')) el.insertAdjacentHTML('afterbegin', `<button type="button" class="opcao opcao-vazia"><span><strong>${esc(vazio || 'Escolher')}</strong></span></button>`);
  else el.querySelector('.opcao-vazia strong').textContent = vazio || 'Escolher';
  if (el.dataset.recolhe) return; el.dataset.recolhe = '1';
  const animar = (abrir) => {
    const h0 = el.offsetHeight; el.classList.toggle('fechado', !abrir); const h1 = el.offsetHeight;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || h0 === h1) return;
    el.style.height = h0 + 'px'; el.offsetHeight; el.style.transition = 'height .34s var(--curva)'; el.style.height = h1 + 'px';
    setTimeout(() => { el.style.height = ''; el.style.transition = ''; }, 360);
  };
  el.addEventListener('click', e => {
    if (!el.classList.contains('fechado')) {
      // tocar de novo na que já estava escolhida também fecha
      if (e.target.closest('.opcao:not(.opcao-vazia)')) setTimeout(() => { if (!el.classList.contains('fechado')) animar(false); }, 260);
      return;
    }
    e.preventDefault(); e.stopPropagation(); animar(true);
  }, true);
  el.addEventListener('change', e => {
    if (!e.target.matches('input[type=radio]')) return;
    const op = e.target.closest('.opcao');
    setTimeout(() => { animar(false); op.classList.remove('pulso'); op.offsetWidth; op.classList.add('pulso'); }, 170);
  });
}

/* quando uma lista troca o esqueleto pelo conteúdo, o conteúdo entra revelado de cima para baixo */
function revelarAoCarregar(ids) {
  for (const id of ids) {
    const el = $(id); if (!el) continue; let tinha = !!el.querySelector('.esq');
    new MutationObserver(() => {
      const tem = !!el.querySelector('.esq');
      if (tinha && !tem && el.children.length) { el.classList.remove('revela'); el.offsetWidth; el.classList.add('revela'); setTimeout(() => el.classList.remove('revela'), 600); }
      tinha = tem;
    }).observe(el, { childList: true });
  }
}
document.addEventListener('DOMContentLoaded', () => revelarAoCarregar(['historico', 'rs-lista', 'in-lista', 'rn-lista', 'cp-lista', 'us-ativos', 'andamento', 'reqs', 'rz-itens', 'rv-lista', 'f-lista', 'lista', 'tarefas', 'rd-itens', 'ps-tab', 'c-tab']));

/* dica (tooltip): no computador, ao passar o mouse ou chegar pelo teclado em botões só de ícone e em elementos
   com data-dica; no celular, com toque longo (meio segundo) no mesmo elemento, como no iPhone, ou tocando no ícone
   de informação ao lado de um campo. O leitor de tela lê a dica junto com o elemento (aria-describedby). */
const COM_MOUSE = matchMedia('(hover: hover) and (pointer: fine)');
let DICA_T = null, DICA_EL = null, DICA_FECHA = null;
function mostrarDica(alvo, ms) {
  const t = alvo.dataset.dica || alvo.getAttribute('aria-label'); if (!t) return;
  if (DICA_EL && DICA_EL !== alvo) DICA_EL.removeAttribute('aria-describedby');
  const d = $('dica'); d.textContent = t; d.hidden = false; DICA_EL = alvo; alvo.setAttribute('aria-describedby', 'dica');
  clearTimeout(DICA_FECHA); if (ms) DICA_FECHA = setTimeout(esconderDica, ms);
  const r = alvo.getBoundingClientRect(), w = d.offsetWidth, h = d.offsetHeight;
  const cima = r.top > h + 14;
  d.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  d.style.top = (cima ? r.top - h - 8 : r.bottom + 8) + 'px';
  d.classList.add('on');
}
function esconderDica() { clearTimeout(DICA_T); clearTimeout(DICA_FECHA); if (DICA_EL) DICA_EL.removeAttribute('aria-describedby'); DICA_EL = null; $('dica').classList.remove('on'); $('dica').hidden = true; }
const ALVO_DICA = '[data-dica],.ger,.linha-mais,.ic-btn,.avatar[aria-label],#tf-teclas [aria-label]';
document.addEventListener('mouseover', e => {
  if (!COM_MOUSE.matches) return;
  const a = e.target.closest(ALVO_DICA); if (a === DICA_EL) return;
  esconderDica(); if (a) DICA_T = setTimeout(() => mostrarDica(a), 450);
});
document.addEventListener('focusin', e => { const a = e.target.closest && e.target.closest(ALVO_DICA); if (a && a.matches(':focus-visible')) mostrarDica(a); });
for (const ev of ['focusout', 'scroll', 'pointerdown', 'keydown']) document.addEventListener(ev, () => DICA_EL && esconderDica(), true);
// toque longo: a dica aparece sem acionar o botão; arrastar o dedo cancela (é rolagem)
// (no teclado de quantidade não: apertar devagar um número precisa valer como número)
let TOQUE_T = null, TOQUE_XY = null, TOQUE_LONGO = false, SEM_CLIQUE = 0;
document.addEventListener('touchstart', e => {
  clearTimeout(TOQUE_T); TOQUE_LONGO = false; if (e.touches.length !== 1) return;
  const a = e.target.closest && e.target.closest(ALVO_DICA); if (!a || a.closest('#tf-teclas') || !(a.dataset.dica || a.getAttribute('aria-label'))) return;
  TOQUE_XY = [e.touches[0].clientX, e.touches[0].clientY];
  TOQUE_T = setTimeout(() => { TOQUE_LONGO = true; mostrarDica(a, 4000); if (navigator.vibrate) navigator.vibrate(8); }, 500);
}, { passive: true });
document.addEventListener('touchmove', e => { if (TOQUE_XY && Math.hypot(e.touches[0].clientX - TOQUE_XY[0], e.touches[0].clientY - TOQUE_XY[1]) > 10) clearTimeout(TOQUE_T); }, { passive: true });
document.addEventListener('touchend', e => {
  clearTimeout(TOQUE_T); if (!TOQUE_LONGO) return;
  TOQUE_LONGO = false; SEM_CLIQUE = Date.now(); if (e.cancelable) e.preventDefault();
}, { passive: false });
document.addEventListener('touchcancel', () => { clearTimeout(TOQUE_T); TOQUE_LONGO = false; }, { passive: true });
// o toque que abriu a dica não vale como clique
document.addEventListener('click', e => { if (SEM_CLIQUE && Date.now() - SEM_CLIQUE < 700) { SEM_CLIQUE = 0; e.preventDefault(); e.stopPropagation(); } }, true);
document.addEventListener('contextmenu', e => { if (!COM_MOUSE.matches && e.target.closest && e.target.closest(ALVO_DICA)) e.preventDefault(); });
// ícone de informação: tocar mostra a explicação do campo
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.info'); if (!b) return; e.preventDefault(); e.stopPropagation(); mostrarDica(b, 6000); });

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
// envios de planilhas e arquivos podem levar mais tempo no servidor
const ACOES_LONGAS = { produtosAtualizar: 1, produtosDesfazer: 1, importar: 1, posicaoSalvar: 1, comprasImportar: 1, comprasConsumo: 1, comprasVincular: 1,
  insumosSalvar: 1, insumosDesfazer: 1, etiquetaDadosSalvar: 1, pdfEnviar: 1, conferencia: 1 };
// versão do app para o servidor: a partir da 3, acesso de 3 horas renovado a cada resposta e PIN de 6 números na gestão
const CLI = 3;
// consultas que só leem: podem ser repetidas sem risco quando o servidor não responde
const ACOES_LEITURA = new Set(['nomes', 'eu', 'inicio', 'catalogo', 'minhas', 'sessao', 'historico', 'reqObter', 'insumos', 'rczListar', 'rczObter', 'txtGrupos', 'etiquetas',
  'pdfListar', 'pdfBaixar', 'ncListar', 'embalagens', 'sessoes', 'resumo', 'conferencia', 'exportar', 'reqTxt', 'rczTxt', 'compras', 'posicoes', 'posicao', 'produtosInfo', 'usuListar', 'reqListar']);
/* servidor lento: aos 8 segundos aparece "O servidor está lento" sob a barra de progresso. Se o pedido falhar por tempo
   ou conexão, o aviso de erro traz Tentar de novo, que toca de novo o botão que começou a ação. Gravações só são
   repetidas quando o aparelho estava sem internet (o pedido nem saiu); com tempo esgotado, o servidor pode ter gravado,
   então o aviso pede para conferir e a tela é atualizada. Enquanto o pedido de gravação corre, o botão fica ocupado. */
let ULT_BTN = null, ULT_BTN_EM = 0, REPETIR = null, LENTOS = 0;
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b && !b.closest('#toast, #dlg')) { ULT_BTN = b; ULT_BTN_EM = Date.now(); } }, true);
function lento(d) { LENTOS = Math.max(0, LENTOS + d); const el = $('lento'); if (el) { el.hidden = !LENTOS; el.classList.toggle('on', !!LENTOS); } }
function oferecerRepetir(msg, btn) {
  REPETIR = btn ? { msg, em: Date.now(), fn: () => { if (btn.isConnected && !btn.disabled && btn.getClientRects().length) btn.click(); else toast('Toque de novo no botão para tentar outra vez.'); } } : null;
  toast(msg, { tipo: 'erro' });
}
async function api(acao, dados, silencioso) {
  if (!API || API.indexOf('http') !== 0) throw new Error('Endereço do servidor não configurado em config.js.');
  const leitura = ACOES_LEITURA.has(acao);
  // botão tocado agora há pouco que começou esta ação: fica ocupado durante a gravação e é o alvo do Tentar de novo
  const btn = !silencioso && ULT_BTN && Date.now() - ULT_BTN_EM < 1500 && ULT_BTN.isConnected ? ULT_BTN : null;
  const travar = btn && !leitura && !btn.disabled;
  if (travar) ocupado(btn, true);
  if (!silencioso) progresso(1);
  let j, lentoT = null, lentoOn = false;
  if (!silencioso) lentoT = setTimeout(() => { lentoOn = true; lento(1); }, 8000);
  // tempo limite: sem ele, um pedido preso com sinal fraco segura o envio automático até recarregar a página
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const limite = setTimeout(() => ctl && ctl.abort(), ACOES_LONGAS[acao] ? 180000 : 30000);
  try {
    const r = await fetch(API, { method: 'POST', body: JSON.stringify(Object.assign({ acao, token: AUTH && AUTH.token, unidade: UNI_ID, cli: CLI }, dados || {})), signal: ctl ? ctl.signal : undefined });
    j = await r.json();
  } catch (e) {
    const tempo = e && e.name === 'AbortError', semRede = navigator.onLine === false;
    if (silencioso) throw new Error(tempo ? 'O servidor demorou demais para responder.' : 'Sem conexão com o servidor.');
    if (leitura || semRede) {
      const msg = semRede ? 'Sem internet no aparelho.' : tempo ? 'O servidor demorou demais para responder.' : 'Sem conexão com o servidor.';
      oferecerRepetir(msg, btn); throw new Error(msg);
    }
    // gravação sem resposta: pode ter sido gravada. Nada de repetir às cegas; a tela é atualizada para conferir.
    const msg = tempo ? 'O servidor não confirmou a tempo. Confira se foi salvo antes de repetir.' : 'A conexão caiu antes da confirmação. Confira se foi salvo antes de repetir.';
    REPETIR = null; toast(msg, { tipo: 'aviso', ms: 7000 });
    setTimeout(() => { if (typeof atualizarInicio === 'function' && AUTH) atualizarInicio(); }, 1500);
    throw new Error(msg);
  }
  finally {
    clearTimeout(limite); clearTimeout(lentoT); if (lentoOn) lento(-1);
    if (!silencioso) progresso(-1);
    if (travar) ocupado(btn, false);
  }
  // acesso renovado pelo servidor (vale 3 horas a partir de agora)
  if (j.tk && AUTH) { AUTH.token = j.tk; guardarAuth(); }
  if (!j.ok) {
    if (j.erro === 'SESSAO_EXPIRADA') { sair('Seu acesso expirou. Entre de novo com o PIN.'); throw new Error('Acesso expirado.'); }
    if (j.erro === 'SEM_ACESSO_UNIDADE') { semAcessoUnidade(); throw new Error('Você não tem mais acesso a esta unidade.'); }
    if (j.erro === 'TROCAR_PIN') { exigirTrocaPin(); throw new Error('Crie o seu PIN de 6 números para continuar.'); }
    throw new Error(j.erro || 'Erro no servidor.');
  }
  return j;
}
// gestão com PIN curto: só a tela de troca de PIN fica disponível até criar o de 6 números
function exigirTrocaPin() {
  if (!AUTH) return;
  if (!AUTH.trocar) { AUTH.trocar = true; guardarAuth(); }
  if (TELA === 'pin') return; // já está na troca: não apaga o que a pessoa está digitando
  if (location.hash !== '#pin') location.hash = '#pin'; else rota();
}

/* ---------- catálogo ---------- */
let CAT = [], porCod = {}, porBar = {}, porNorm = {}, porKit = {};
const norm = s => s.replace(/^0+(?=\d)/, '');
function indexar(lista) {
  CAT = lista || []; porCod = {}; porBar = {}; porNorm = {}; porKit = {}; const amb = new Set();
  for (const p of CAT) { p.gr = grupo(p.g); porCod[p.c] = p; for (const [b, q] of p.k || []) porKit[b] = { p, q }; for (const b of p.b) { porBar[b] = p; const n = norm(b); if (porNorm[n] && porNorm[n] !== p) amb.add(n); porNorm[n] = p; } }
  for (const n of amb) delete porNorm[n];
  // produto embalagem (p.v = [produto de dentro, quantidade]): o código dele e os códigos de barras somam no produto de dentro
  for (const e of CAT) { if (!e.v) continue; const d = porCod[e.v[0]]; if (!d) continue; const k = { p: d, q: e.v[1], emb: e };
    for (const x of [e.c].concat(e.b || [])) { porKit[x] = k; porKit[norm(x)] = k; } }
}
const kitDe = v => porKit[v] || (/^\d+$/.test(v) ? porKit[norm(v)] : null) || null;
// etiqueta interna do Cloudfy: o código do produto com zeros à esquerda (00002049 = produto 2049).
// Vale mesmo que o código de barras ainda não esteja no cadastro do Ethos.
const etiquetaInterna = v => /^0{2,}\d{1,6}$/.test(v) && v.length <= 10 ? porCod[norm(v)] : null;
const achar = v => porBar[v] || porCod[v] || porNorm[norm(v)] || etiquetaInterna(v) || null;
// busca tolerante: sem acento e sem maiúsculas; cada termo pode estar em qualquer parte do nome (tornedor acha
// P. FILE MIGNON 200G TORNEDOR); termos de 5 letras ou mais aceitam uma letra trocada, faltando ou sobrando (tornedo, tornerdor)
const normBusca = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function quaseIgual(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, dif = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++dif > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return dif + (a.length - i) + (b.length - j) <= 1;
}
// texto preparado: o nome sem acento e as palavras dele ficam guardados na primeira busca, e as teclas seguintes
// não refazem a normalização de centenas de nomes (celular simples sente a diferença)
const PREP = new Map();
function prepBusca(texto) {
  texto = String(texto == null ? '' : texto);
  let x = PREP.get(texto);
  if (!x) { if (PREP.size > 30000) PREP.clear(); x = { n: normBusca(texto), p: null }; PREP.set(texto, x); }
  return x;
}
// a busca do app inteiro: todo termo precisa aparecer no texto (sem acento, sem maiúsculas), com tolerância a uma letra
function casaBusca(texto, termos) {
  const x = prepBusca(texto), n = x.n;
  return termos.every(t => {
    if (n.includes(t)) return true;
    if (t.length < 5) return false;
    x.p = x.p || n.split(/[^a-z0-9]+/).filter(w => w.length >= 4);
    return x.p.some(w => quaseIgual(w, t) || (w.length > t.length && quaseIgual(w.slice(0, t.length), t)));
  });
}
const termosBusca = t => normBusca(t).split(/\s+/).filter(Boolean);
// campo de busca: redesenha 120 ms depois da última tecla, não a cada tecla
function aoDigitar(el, fn, ms) { let t = null; el.addEventListener('input', () => { clearTimeout(t); t = setTimeout(fn, ms || 120); }); }
const nomeDe = c => porCod[c] ? porCod[c].n : 'Produto ' + c;

/* ---------- telas ---------- */
const TELAS = ['etiquetas', 'txtg', 'emb', 'nc', 'unidade', 'rcznova', 'rcz', 'rczs', 'insumos', 'login', 'inicio', 'novo', 'leitura', 'finalizar', 'reqnova', 'req', 'pin', 'conferencia', 'exportar', 'produtos', 'usuarios', 'usuario', 'revisar', 'posicao', 'compras', 'movimentos', 'tlote'];
// profundidade de cada tela: define se a transição avança (entra pela direita) ou volta
const PROF = { etiquetas: 1, unidade: 0, rcznova: 1, rczs: 1, insumos: 1, rcz: 2, login: 0, inicio: 0, novo: 1, reqnova: 1, req: 1, pin: 1, conferencia: 1, exportar: 1, produtos: 1, usuarios: 1, usuario: 2, leitura: 2, finalizar: 3, revisar: 3, posicao: 1, compras: 1, movimentos: 1, tlote: 1 };
let TELA = '';
function animar(el, cls) { el.classList.remove('anim-frente', 'anim-volta', 'anim-suave', 'anim-aba'); void el.offsetWidth; el.classList.add(cls); }
const LARGA = matchMedia('(min-width:900px)');
function mostrarTela(t) {
  const ant = TELA; TELA = t;
  for (const x of TELAS) $('v-' + x).hidden = x !== t;
  // a barra fica nas telas de aba; Etiquetas também mantém a barra lateral no computador
  const comBarra = t === 'inicio' || (t === 'etiquetas' && LARGA.matches);
  const nav = $('abas'), tinha = !nav.hidden; nav.hidden = !comBarra; document.body.classList.toggle('com-abas', comBarra);
  for (const a of nav.querySelectorAll('a')) { if (a.dataset.aba === 'etiquetas') a.hidden = !pode('etiquetas'); a.setAttribute('aria-current', (t === 'etiquetas' ? a.dataset.aba === 'etiquetas' : t === 'inicio' && a.dataset.aba === ABA) ? 'page' : 'false'); }
  if (t === 'inicio' && !tinha) animar(nav, 'entra');
  if (ant === t) return;
  animar($('v-' + t), !ant || ant === 'login' || t === 'login' ? 'anim-suave' : PROF[t] > PROF[ant] ? 'anim-frente' : PROF[t] < PROF[ant] ? 'anim-volta' : 'anim-suave');
  window.scrollTo(0, 0);
}
function rota() {
  if (!AUTH) { telaLogin(); return; }
  if (AUTH.trocar && location.hash !== '#pin') { history.replaceState(null, '', '#pin'); }
  const h = (location.hash || '#inicio').slice(1);
  const adm = pode('gestao');
  if (h !== 'leitura') pararCamera();
  if (folhaAberta('mv')) fecharMov();
  for (const f of ['pdf', 'cif', 'vdf', 'rcar', 'insf', 'insn', 'bp', 'ncv']) if (folhaAberta(f)) fecharFolha(f);
  if (DLG) DLG(false); esconderDica();
  if (cozinha()) {
    if (h === 'rcz-nova' && pode('requisitar')) { mostrarTela('rcznova'); prepRczNova(); return; }
    if (h === 'rcz' && RZ_ID) { mostrarTela('rcz'); prepRcz(); return; }
    if (h === 'rczs' && (pode('separar') || pode('lancar'))) { mostrarTela('rczs'); prepRczs(); return; }
    if (h === 'insumos' && pode('insumos')) { mostrarTela('insumos'); prepInsumos(); return; }
  }
  if (h === 'novo-requisicao' && pode('requisitar')) { mostrarTela('reqnova'); prepReqNova(); return; }
  if (h === 'req' && REQ_ID) { mostrarTela('req'); prepReq(); return; }
  if (h === 'pin') { mostrarTela('pin'); prepPin(); return; }
  if (h === 'novo-transferencia' || h === 'novo-contagem') { prepNovo(h.slice(5)); mostrarTela('novo'); return; }
  if (h === 'leitura' && ATUAL) { mostrarTela('leitura'); entrarLeitura(); return; }
  if (h === 'finalizar' && ATUAL) { mostrarTela('finalizar'); prepFinalizar(); return; }
  if (adm && h === 'compras') { mostrarTela('compras'); prepCompras(); return; }
  if (podeTxt() && h === 'movimentos') { mostrarTela('movimentos'); prepMovimentos(); return; }
  if (podeTxt() && h === 'transf-lote') { mostrarTela('tlote'); prepTransfLote(); return; }
  if (adm && h === 'posicao') { mostrarTela('posicao'); prepPosicao(); return; }
  if (adm && h === 'revisar' && REV) { mostrarTela('revisar'); prepRevisar(); return; }
  if (adm && h === 'conferencia') { mostrarTela('conferencia'); prepConferencia(); return; }
  if (pode('cadastro') && h === 'nao-cadastrados') { mostrarTela('nc'); prepNC(); return; }
  // telas aposentadas: aprovação acontece na própria operação; embalagens e controle de estoque ficam na ficha do produto
  if (h === 'exportar') { history.replaceState(null, '', '#gestao'); return rota(); }
  if (h === 'embalagens' || h === 'grupos-txt') { history.replaceState(null, '', '#produtos'); return rota(); }
  if (pode('etiquetas') && h === 'etiquetas') { mostrarTela('etiquetas'); prepEtiquetas(); return; }
  if (pode('cadastro') && h === 'produtos') { mostrarTela('produtos'); prepProdutos(); return; }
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
    AUTH = { token: j.token, nome: j.nome, papel: j.papel }; if (j.trocarPin) AUTH.trocar = true; guardarAuth(); LSG.set('ultimoNome', j.nome); LSG.set('ativo', Date.now());
    UNIS = j.unidades || []; LSG.set('unidades', UNIS);
    $('l-pin').value = ''; $('l-msg').textContent = '';
    // quem trabalha numa unidade só entra direto; quem tem mais de uma escolhe
    if (UNIS.length === 1) entrarUnidade(UNIS[0].id); else telaUnidades();
  } catch (e) { $('l-msg').textContent = e.message; }
  ocupado($('l-entrar'), false);
};
$('l-esqueci').onclick = async () => {
  const nome = $('l-nome').value;
  if (!nome) { $('l-msg').textContent = 'Escolha o seu nome na lista e toque de novo em Esqueci meu PIN.'; $('l-nome').focus(); return; }
  if (!(await dialogo({ titulo: 'Pedir um PIN novo?', texto: 'O administrador recebe o pedido de ' + nome + ', cria um PIN novo e entrega a você pessoalmente. O PIN atual continua valendo até lá.', ok: 'Pedir PIN novo' }))) return;
  ocupado($('l-esqueci'), true); $('l-msg').textContent = '';
  try { await api('esqueciPin', { nome }); toast('Pedido enviado ao administrador. Ele vai entregar o PIN novo a você.', { tipo: 'ok', ms: 6000 }); }
  catch (e) { $('l-msg').textContent = e.message; }
  ocupado($('l-esqueci'), false);
};
$('l-pin').addEventListener('keydown', e => { if (e.key === 'Enter') $('l-entrar').click(); });
function telaUnidades(msg) {
  mostrarTela('unidade');
  $('un-ola').textContent = 'Olá, ' + String(AUTH.nome || '').split(' ')[0] + '.';
  $('un-msg').textContent = msg || '';
  $('un-lista').innerHTML = UNIS.map(u => `<li><button data-un="${esc(u.id)}"${u.id === UNI_ID && LSG.get('unidade', '') ? ' aria-current="true"' : ''}><span class="un-ic">${esc(iniciais(u.nome))}</span><span class="txt"><strong>${esc(u.nome)}</strong></span><svg class="seta"><use href="#i-seta"/></svg></button></li>`).join('');
}
$('un-lista').onclick = e => { const b = e.target.closest('button[data-un]'); if (!b) return; b.classList.add('indo'); entrarUnidade(b.dataset.un); };
$('un-sair').onclick = () => sair();
function semAcessoUnidade() {
  UNIS = UNIS.filter(u => u.id !== UNI_ID); LSG.set('unidades', UNIS); LSG.del('unidade');
  if (UNIS.length) telaUnidades('Seu acesso a ' + UNI.nome + ' foi retirado. Escolha outra unidade.'); else sair('Seu usuário não tem acesso a nenhuma unidade.');
}
function sair(msg) { clearTimeout(toastT); $('toast').classList.remove('on'); $('toast').hidden = true; if (DLG) DLG(false); pararCamera(); AUTH = null; ATUAL = null; USUARIOS = []; USU_ALVO = null; LSG.del('auth'); LSG.del('ativo'); LSG.del('unidades'); LSG.del('unidade'); try { localStorage.removeItem('cf_auth'); } catch (e) {} LS.del('atual'); telaLogin(msg); }
$('sair').onclick = () => {
  if (fila().filter(minha).length) { toast('Há ' + fila().filter(minha).length + ' leitura(s) ainda não enviada(s). Conecte-se à internet e aguarde o envio antes de sair.', { tipo: 'aviso', ms: 6000 }); agendarEnvio(0); return; }
  if (!confirmarDuplo($('sair'), 'Toque de novo para sair')) return; sair();
};

/* ---------- saída automática: 3 horas sem uso no aparelho ----------
   Qualquer toque, tecla ou rolagem conta como uso. Vale para todas as abas do aparelho.
   Antes de sair, tenta enviar as leituras guardadas; o que não for enviado continua guardado no aparelho. */
const INATIVO_MS = 3 * 60 * 60 * 1000;
let ATIVO_ULT = 0;
function marcarAtividade() { const t = Date.now(); if (!AUTH || t - ATIVO_ULT < 30000) return; ATIVO_ULT = t; LSG.set('ativo', t); }
for (const ev of ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll']) document.addEventListener(ev, marcarAtividade, { passive: true, capture: true });
let CHECANDO_INATIVO = false;
async function checarInatividade() {
  if (!AUTH || CHECANDO_INATIVO) return;
  const t = LSG.get('ativo', 0);
  if (!t) { LSG.set('ativo', Date.now()); return; }
  if (Date.now() - t < INATIVO_MS) return;
  CHECANDO_INATIVO = true;
  try { if (typeof fila === 'function' && fila().filter(minha).length && typeof enviar === 'function') await enviar(); } catch (e) {}
  CHECANDO_INATIVO = false;
  sair('Por segurança, você saiu depois de 3 horas sem uso. Entre de novo com o PIN.');
}
setInterval(checarInatividade, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checarInatividade(); });
window.addEventListener('focus', checarInatividade);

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
