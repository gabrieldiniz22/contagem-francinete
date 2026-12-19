/* Ethos Controle · Grupos no txt do Cloudfy (gestão). Escolhe quais grupos do cadastro vão para o txt
   das requisições e transferências da unidade. */
'use strict';
let TXTG = new Set();
// chave guardada no servidor: o grupo em maiúsculas, sem acento (o mesmo formato de sempre)
const chaveG = g => normBusca(grupo(g)).toUpperCase().trim();
async function prepTxtg() {
  $('txtg-lista').innerHTML = esqueleto(5); $('txtg-salvar').hidden = !pode('produtos');
  try { TXTG = new Set((await api('txtGrupos')).grupos || []); } catch (e) { $('txtg-lista').innerHTML = '<li class="vazio">' + esc(e.message) + '</li>'; return; }
  desenharTxtg();
}
function gruposCat() {
  const m = {}; for (const p of CAT) { const k = chaveG(p.g); (m[k] = m[k] || { k, nome: grupo(p.g), n: 0 }).n++; }
  return Object.values(m).sort((a, b) => (TXTG.has(b.k) - TXTG.has(a.k)) || a.nome.localeCompare(b.nome, 'pt'));
}
function desenharTxtg() {
  const t = termosBusca($('txtg-busca').value), gs = gruposCat().filter(g => !t.length || casaBusca(g.k, t));
  $('txtg-sub').textContent = TXTG.size ? TXTG.size + (TXTG.size === 1 ? ' grupo controlado' : ' grupos controlados') : 'Tudo vai para o txt';
  const ed = pode('produtos');
  $('txtg-lista').innerHTML = gs.map(g => `<li><label class="linha-info txtg-l"><input type="checkbox" data-g="${esc(g.k)}"${TXTG.has(g.k) ? ' checked' : ''}${ed ? '' : ' disabled'}><span class="txt"><strong>${esc(g.nome)}</strong><small>${g.n} ${g.n === 1 ? 'produto' : 'produtos'}</small></span></label></li>`).join('') || '<li class="vazio">Nenhum grupo encontrado.</li>';
}
$('txtg-busca').oninput = desenharTxtg;
$('txtg-lista').onchange = e => { const g = e.target.dataset && e.target.dataset.g; if (!g) return; if (e.target.checked) TXTG.add(g); else TXTG.delete(g); $('txtg-sub').textContent = TXTG.size + ' grupos controlados'; };
$('txtg-salvar').onclick = async () => {
  const b = $('txtg-salvar'); ocupado(b, true);
  try { TXTG = new Set((await api('txtGruposSalvar', { grupos: [...TXTG] })).grupos); desenharTxtg(); toast('Grupos salvos. Valem para os próximos txt.', { tipo: 'ok' }); }
  catch (e) { toast(e.message, { tipo: 'erro' }); }
  ocupado(b, false);
};
