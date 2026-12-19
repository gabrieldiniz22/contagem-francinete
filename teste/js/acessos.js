/* Ethos Controle · Pessoas e acessos (administrador). */
'use strict';
/* ---------- gestão: pessoas e acessos (administrador) ---------- */
let USUARIOS = [], USU_ALVO = null; // USU_ALVO: nome em edição; '' para nova pessoa
async function prepUsuarios() {
  $('us-msg').textContent = ''; $('us-uni').textContent = UNI.nome;
  const linha = u => `<li class="pessoa${u.ativo && u.papel ? '' : ' inativa'}"><button data-us="${esc(u.nome)}"><span class="avatar">${esc(iniciais(u.nome))}</span><span class="txt"><strong>${esc(u.nome)}${u.nome === AUTH.nome ? ' · você' : ''}</strong><small>${u.papel ? esc(nomePapel(u.papel)) : 'Sem acesso a ' + esc(UNI.nome)}${u.outras && u.outras.length ? ' · também em ' + esc(u.outras.join(', ')) : ''}${u.ativo ? '' : ' · desativada'}${u.pedidoPin ? ' · <span class="pin-pedido">pediu PIN novo</span>' : ''}</small></span><svg class="seta"><use href="#i-seta"/></svg></button></li>`;
  const desenhar = () => {
    const aqui = USUARIOS.filter(u => u.ativo && u.papel), outros = USUARIOS.filter(u => !u.ativo || !u.papel);
    $('us-ativos').innerHTML = aqui.map(linha).join('') || '<li><div class="linha-info"><span class="txt"><small>Ninguém com acesso ainda.</small></span></div></li>';
    $('us-inativos-bloco').hidden = !outros.length; $('us-inativos').innerHTML = outros.map(linha).join('');
  };
  if (USUARIOS.length) desenhar(); else { $('us-ativos').innerHTML = esqueleto(4); $('us-inativos-bloco').hidden = true; }
  try { USUARIOS = (await api('usuListar')).usuarios; desenhar(); }
  catch (e) { $('us-msg').textContent = e.message; if (!USUARIOS.length) $('us-ativos').innerHTML = ''; }
}
$('us-ativos').onclick = $('us-inativos').onclick = e => { const b = e.target.closest('button[data-us]'); if (!b) return; USU_ALVO = b.dataset.us; location.hash = '#usuario'; };
// pedido de "Esqueci meu PIN": abre a pessoa direto, com um PIN já gerado
async function abrirPedidoPin(nome) {
  if (!nome) { location.hash = '#usuarios'; return; }
  try { USUARIOS = (await api('usuListar')).usuarios; } catch (e) { toast(e.message, { tipo: 'erro' }); return; }
  USU_ALVO = nome; location.hash = '#usuario';
}
$('us-novo').onclick = () => { USU_ALVO = ''; location.hash = '#usuario'; };
function prepUsuario() {
  const novo = !USU_ALVO, u = novo ? { nome: '', papel: cozinha() ? 'requisitante' : 'vendedora', ativo: true, outras: [], gerivel: true } : USUARIOS.find(x => x.nome === USU_ALVO);
  if (!u) { location.hash = '#usuarios'; return; }
  const eu = !novo && u.nome === AUTH.nome;
  $('uz-tit').textContent = novo ? 'Nova pessoa' : u.nome;
  $('uz-nome').value = u.nome; $('uz-nome').disabled = !novo;
  $('uz-uni').textContent = 'Perfil em ' + UNI.nome;
  const ops = PAPEIS.map(p => [p[0], p[1], p[2]]); if (!novo && !eu) ops.push(['', 'Sem acesso a ' + UNI.nome, 'Continua com o acesso que tiver nas outras unidades']);
  $('uz-papeis').innerHTML = ops.map(p => `<label class="opcao"><input type="radio" name="uz-papel" value="${p[0]}"${p[0] === u.papel ? ' checked' : ''}${eu && p[0] !== 'admin' ? ' disabled' : ''}><span><strong>${p[1]}</strong><small>${p[2]}</small></span></label>`).join('');
  $('uz-outras').textContent = u.outras && u.outras.length ? 'Também trabalha em ' + u.outras.join(', ') + '. O PIN e o acesso ativo valem para todas as unidades.' : '';
  // PIN e acesso ativo valem em todas as unidades da pessoa: só aparecem para quem administra todas elas
  const global = novo || eu || u.gerivel;
  $('uz-ativo').checked = u.ativo; $('uz-ativo').disabled = eu; $('uz-ativo-c').hidden = novo || !global;
  $('uz-pin-b').hidden = !global;
  $('uz-pin').value = '';
  $('uz-pin-rot').textContent = novo ? 'PIN de acesso' : 'Redefinir PIN';
  $('uz-pin').placeholder = novo ? '4 a 6 números' : 'Em branco, mantém o atual';
  $('uz-pin-ajuda').textContent = novo ? 'Toque em Gerar e entregue o PIN à pessoa. Ela pode trocar depois, em Conta.' : eu ? 'Você continua conectado neste aparelho. Os outros aparelhos saem e pedem o PIN novo.' : 'Ao salvar um PIN novo, ' + u.nome + ' sai de todos os aparelhos e entra de novo com ele.';
  $('uz-msg').textContent = ''; $('uz-salvar').textContent = novo ? 'Adicionar pessoa' : 'Salvar alterações';
  $('uz-pedido').hidden = !(u.pedidoPin && global);
  if (u.pedidoPin && global) { $('uz-pedido-t').textContent = u.nome + ' pediu um PIN novo em ' + new Date(u.pedidoPin).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + '. O PIN novo já está gerado no fim da tela: toque em Salvar alterações e entregue pessoalmente.'; $('uz-gerar').click(); }
  if (novo) setTimeout(() => $('uz-nome').focus(), 350);
}
$('uz-descartar').onclick = async () => {
  ocupado($('uz-descartar'), true);
  try { USUARIOS = (await api('pinPedidoDescartar', { nome: USU_ALVO })).usuarios; PIN_PED = PIN_PED.filter(x => x.nome !== USU_ALVO); LS.set('pinPed', PIN_PED); $('uz-pedido').hidden = true; $('uz-pin').value = ''; toast('Pedido descartado. O PIN continua o mesmo.'); }
  catch (e) { toast(e.message, { tipo: 'erro' }); }
  ocupado($('uz-descartar'), false);
};
// PIN gerado: 6 números para administrador e gerente (regra do servidor), 4 para o resto da equipe
const papelUz = () => { const r = document.querySelector('input[name=uz-papel]:checked'); return r ? r.value : ''; };
$('uz-gerar').onclick = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); $('uz-pin').value = ['admin', 'gerente'].includes(papelUz()) ? String(100000 + (a[0] % 900000)) : String(1000 + (a[0] % 9000)); };
$('uz-pin').oninput = () => { $('uz-pin').value = $('uz-pin').value.replace(/\D/g, '').slice(0, 6); };
$('uz-salvar').onclick = async () => {
  const novo = !USU_ALVO, nome = novo ? $('uz-nome').value.trim() : USU_ALVO;
  const r = document.querySelector('input[name=uz-papel]:checked'), papel = r ? r.value : null, pin = $('uz-pin').value.trim();
  const erro = !nome ? 'Informe o nome.' : papel === null || (novo && !papel) ? 'Escolha o perfil.' : novo && !pin ? 'Defina o PIN. Toque em Gerar para criar um.' : pin && !/^\d{4,6}$/.test(pin) ? 'O PIN precisa ter de 4 a 6 números.' : pin && ['admin', 'gerente'].includes(papel) && pin.length < 6 ? 'Administrador e gerente usam PIN de 6 números. Toque em Gerar ou digite 6 números.' : '';
  if (erro) { $('uz-msg').textContent = erro; return; }
  ocupado($('uz-salvar'), true); $('uz-msg').textContent = '';
  try {
    const j = await api('usuSalvar', { novo, nome, papel, ativo: novo ? true : $('uz-ativo').checked, pin });
    USUARIOS = j.usuarios; if (j.token) { AUTH.token = j.token; guardarAuth(); }
    if (pin) { PIN_PED = PIN_PED.filter(x => x.nome !== nome); LS.set('pinPed', PIN_PED); }
    ocupado($('uz-salvar'), false);
    location.hash = '#usuarios';
    // o PIN aparece uma vez só: fica num aviso para anotar ou copiar, não num toast que some
    if (pin) setTimeout(() => dialogo({ titulo: novo ? nome + ' adicionada' : 'PIN de ' + nome + ' redefinido', texto: 'Entregue o PIN pessoalmente. Ele não aparece de novo; se perder, redefina.' + (novo ? '' : ' ' + nome + ' sai de todos os aparelhos e entra com o PIN novo.'), itens: [['PIN', pin], ['Unidade', UNI.nome]], copiar: pin, copiarRotulo: 'PIN', ok: 'Pronto', cancelar: false }), 50);
    else toast(!papel ? nome + ' não tem mais acesso a ' + UNI.nome + '.' : 'Alterações de ' + nome + ' salvas.', { tipo: 'ok' });
  } catch (e) { $('uz-msg').textContent = e.message; ocupado($('uz-salvar'), false); }
};
