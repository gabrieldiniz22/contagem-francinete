/* Ethos Controle · Embalagens (gestão). Código de barras de embalagem que vale várias unidades do produto
   controlado. Ex.: saco a vácuo com 10 porções: bipar a etiqueta soma 10 porções. */
'use strict';
let EMB = [], EMB_P = null;
async function prepEmb() {
  $('emb-form').hidden = !pode('produtos');
  $('emb-lista').innerHTML = esqueleto(3);
  try { EMB = (await api('embalagens')).itens || []; } catch (e) { $('emb-lista').innerHTML = '<li class="vazio">' + esc(e.message) + '</li>'; return; }
  desenharEmb();
}
function desenharEmb() {
  $('emb-sub').textContent = EMB.length ? EMB.length + (EMB.length === 1 ? ' embalagem' : ' embalagens') : '';
  $('emb-lista').innerHTML = EMB.length ? EMB.map(k => `<li><div class="linha-info"><svg class="ic"><use href="#i-caixa"/></svg><span class="txt"><strong>${esc(nomeDe(k.produto))}</strong><small>Etiqueta ${esc(k.codigo)} · vale ${fq(k.quantidade)} · cód. ${esc(k.produto)}</small></span>${pode('produtos') ? `<button class="linha-mais" data-emb-x="${esc(k.codigo)}" aria-label="Remover embalagem" data-dica="Remover"><svg><use href="#i-lixo"/></svg></button>` : ''}</div></li>`).join('')
    : '<li class="vazio">Nenhuma embalagem cadastrada.</li>';
}
function limparEmbForm() { $('emb-cod').value = ''; $('emb-busca').value = ''; $('emb-res').innerHTML = ''; $('emb-qtd').value = '10'; EMB_P = null; $('emb-escolhido').hidden = true; }
$('emb-busca').oninput = () => {
  const raw = $('emb-busca').value.trim(), t = semAc(raw).split(/\s+/).filter(Boolean);
  const r = t.length ? CAT.filter(p => { const n = semAc(p.n); return t.every(w => n.includes(w) || p.c === w); }).slice(0, 20) : [];
  $('emb-res').innerHTML = r.map(p => `<li><button data-p="${esc(p.c)}"><span class="txt"><strong>${esc(p.n)}</strong><small>Cód. ${esc(p.c)} · ${esc(p.gr)}</small></span></button></li>`).join('') || (raw ? '<li class="vazio">Nenhum produto encontrado.</li>' : '');
};
$('emb-res').onclick = e => {
  const b = e.target.closest('button[data-p]'); if (!b) return;
  EMB_P = porCod[b.dataset.p]; $('emb-res').innerHTML = ''; $('emb-busca').value = EMB_P.n;
  $('emb-escolhido').hidden = false; $('emb-escolhido').textContent = 'Produto: ' + EMB_P.n + ' (' + EMB_P.c + ')';
  $('emb-qtd').focus();
};
$('emb-cod').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('emb-busca').focus(); } };
$('emb-salvar').onclick = async () => {
  const c = $('emb-cod').value.replace(/\s+/g, ''), q = Number(String($('emb-qtd').value).replace(',', '.'));
  if (!c) { toast('Bipe ou digite o código da etiqueta.', { tipo: 'aviso' }); $('emb-cod').focus(); return; }
  if (!EMB_P) { toast('Escolha o produto na lista.', { tipo: 'aviso' }); $('emb-busca').focus(); return; }
  if (!(q > 1)) { toast('A embalagem precisa valer mais de 1 unidade.', { tipo: 'aviso' }); return; }
  const b = $('emb-salvar'); ocupado(b, true);
  try {
    EMB = (await api('embalagemSalvar', { codigo: c, produto: EMB_P.c, quantidade: q })).itens;
    const p = EMB_P; p.k = (p.k || []).filter(x => x[0] !== c).concat([[c, q]]); indexar(CAT); LS.set('cat', CAT); LS.del('versaoCat');
    toast('Etiqueta ' + c + ' vale ' + fq(q) + ' de ' + p.n + '.', { tipo: 'ok' }); limparEmbForm(); desenharEmb();
  } catch (err) { toast(err.message, { tipo: 'erro' }); }
  ocupado(b, false);
};
$('emb-lista').onclick = async e => {
  const b = e.target.closest('[data-emb-x]'); if (!b) return;
  const k = EMB.find(x => x.codigo === b.dataset.embX); if (!k) return;
  if (!(await dialogo({ titulo: 'Remover a embalagem ' + k.codigo + '?', texto: 'A etiqueta deixa de contar ' + fq(k.quantidade) + ' de ' + nomeDe(k.produto) + '. O que já foi contado não muda.', ok: 'Remover', perigo: true }))) return;
  ocupado(b, true);
  try {
    EMB = (await api('embalagemExcluir', { codigo: k.codigo })).itens;
    const p = porCod[k.produto]; if (p) { p.k = (p.k || []).filter(x => x[0] !== k.codigo); indexar(CAT); LS.set('cat', CAT); LS.del('versaoCat'); }
    desenharEmb(); toast('Embalagem removida.');
  } catch (err) { toast(err.message, { tipo: 'erro' }); ocupado(b, false); }
};
