/* Ethos Controle: leitura de listas de produtos em qualquer formato.
   Reconhece cada coluna pelo conteúdo (código, nome, grupo, código de barras, estoque) e usa o cabeçalho só como pista,
   porque a exportação do Cloudfy às vezes traz o cabeçalho desalinhado ou colunas a mais e a menos. */
(function (raiz) {
  const CAMPOS = ['codigo', 'nome', 'grupo', 'barras', 'estoque', 'preco', 'situacao'];
  const ROTULO = { codigo: 'Código do produto', nome: 'Nome', grupo: 'Grupo', barras: 'Código de barras', estoque: 'Estoque no sistema', preco: 'Preço de venda', validade: 'Validade (dias)', situacao: 'Situação (ativo ou inativo)', saldo: 'Saldo em estoque', local: 'Local (depósito)', custo: 'Custo unitário', custoTotal: 'Custo total' };
  const CAMPOS_POSICAO = ['codigo', 'nome', 'grupo', 'local', 'saldo', 'custo', 'custoTotal'];
  const PISTAS = {
    codigo: /^(cod(igo)?\.?\s*(ref(erencia)?|prod(uto)?|interno|int)?\.?|referencia|ref|sku|id\s*produto)$/,
    nome: /(^|\s)(nome|descricao|produto|item)(\s|$)/,
    grupo: /(grupo|categoria|secao|departamento|familia)/,
    barras: /(barra|ean|gtin|upc)/,
    estoque: /(estoque|saldo|quantidade|qtd|qtde)/,
    preco: /^(?!.*(custo|cmv|compra|validade)).*(preco|venda|valor)/,
    validade: /(validade|vida util|prazo)/,
    situacao: /^(situacao|status|ativo)$/,
    saldo: /(estoque|saldo|quantidade|qtd|qtde|disponivel)/,
    local: /(deposito|almoxarifado|local|filial|armazem)/,
    custo: /^(?!.*total).*(custo|cmv|valor unit|vlr unit|unitario)/,
    custoTotal: /(custo|valor|vlr) total/
  };
  const semAcento = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

  // texto CSV/TSV com aspas; separador escolhido pela contagem mais estável nas primeiras linhas
  function lerTexto(texto) {
    texto = String(texto || '').replace(/^﻿/, '');
    const amostra = texto.split(/\r?\n/).filter(l => l.trim()).slice(0, 30);
    let sep = '\t', melhor = -1;
    for (const s of ['\t', ';', ',', '|']) {
      const cont = amostra.map(l => dividir(l, s).length).filter(n => n > 1);
      if (!cont.length) continue;
      const moda = cont.sort((a, b) => cont.filter(x => x === b).length - cont.filter(x => x === a).length)[0];
      const nota = cont.filter(n => n === moda).length * Math.min(moda, 8);
      if (nota > melhor) { melhor = nota; sep = s; }
    }
    const linhas = []; let lin = [], cel = '', aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (aspas) { if (ch === '"') { if (texto[i + 1] === '"') { cel += '"'; i++; } else aspas = false; } else cel += ch; continue; }
      if (ch === '"' && cel.trim() === '') { aspas = true; cel = ''; }
      else if (ch === sep) { lin.push(cel); cel = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && texto[i + 1] === '\n') i++; lin.push(cel); linhas.push(lin); lin = []; cel = ''; }
      else cel += ch;
    }
    if (cel !== '' || lin.length) { lin.push(cel); linhas.push(lin); }
    return linhas.map(l => l.map(c => String(c).trim())).filter(l => l.some(c => c));
  }
  function dividir(l, s) { return l.split(s); }

  const soDigitos = v => /^\d+$/.test(v);
  // número em formato brasileiro, com ou sem unidade no fim (ex.: "2,0000 UND", "1.250,5 KG", "-3 UN")
  const UNIDADE = /\s*(und|unid|unidades?|un|pc|pcs|pç|cx|kg|g|l|lt|ml|m|mt|par|dz|fd|sc)\.?$/i;
  const numero = v => { const t = String(v == null ? '' : v).trim().replace(UNIDADE, '').replace(/^R\$\s*/i, '').replace(/\s/g, ''); if (!/^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+([.,]\d+)?$/.test(t)) return null; const n = Number(t.indexOf(',') >= 0 ? t.replace(/\./g, '').replace(',', '.') : t); return isNaN(n) ? null : n; };
  const temLetra = v => /[a-zA-ZÀ-ÿ]/.test(v);
  // código vindo de planilha às vezes chega como 575.0 ou com apóstrofo
  const limparCodigo = v => String(v || '').replace(/^'+/, '').trim().replace(/^(\d+)\.0+$/, '$1');

  function pontuar(dados, j) {
    // célula de preenchimento ("_________  UND", "---") conta como vazia
    const vals = dados.map(l => limparCodigo(l[j])).filter(v => v !== '' && v.replace(UNIDADE, '').replace(/[_\-\s.]/g, '') !== '');
    const n = dados.length || 1, f = vals.length / n;
    if (!vals.length) return { f: 0, nota: {} };
    const dist = new Set(vals).size / vals.length;
    const dig = vals.filter(soDigitos).length / vals.length;
    const longos = vals.filter(v => soDigitos(v) && v.length >= 8).length / vals.length;
    const curtos = vals.filter(v => v.length <= 10 && /^[A-Za-z0-9._-]+$/.test(v) && !/,/.test(v)).length / vals.length;
    const num = vals.filter(v => numero(v) !== null).length / vals.length;
    const comUnidade = vals.filter(v => UNIDADE.test(String(v).trim()) && /\d/.test(v)).length / vals.length;
    // casa decimal só conta quando não é zero (2,0000 é inteiro)
    const decim = vals.filter(v => { const n = numero(v); return n !== null && Math.round(n) !== n; }).length / vals.length;
    const variados = new Set(vals.map(v => numero(v) === null ? v : numero(v))).size;
    const letra = vals.filter(temLetra).length / vals.length;
    const compr = vals.reduce((a, v) => a + v.length, 0) / vals.length;
    return {
      f, exemplo: vals.slice(0, 3),
      nota: {
        barras: dig * longos * (0.5 + 0.5 * dist),
        codigo: f * curtos * (1 - longos) * (1 - decim) * Math.pow(dist, 2) * (1 - letra * 0.5),
        nome: letra * dist * Math.min(compr / 18, 1),
        grupo: (variados > 1 ? 1 : 0.05) * letra * (1 - dist) * (f > 0.5 ? 1 : 0.5) * (1 - comUnidade),
        estoque: (variados > 1 ? 1 : 0.05) * num * (1 - longos) * (1 - Math.pow(dist, 3) * f * 0.9) * (1 + comUnidade * 0.3),
        // coluna com um valor só (tudo zero, ou "_____ UND") não diz nada: fica fora
        saldo: (variados > 1 ? 1 : 0.05) * num * (1 - longos) * (1 - Math.pow(dist, 3) * f * 0.9) * (1 - decim * 0.6) * (1 + comUnidade * 0.3),
        local: (variados > 1 ? 1 : 0.05) * letra * (1 - comUnidade) * (new Set(vals).size <= 6 ? 0.3 : 0),
        custo: (variados > 1 ? 1 : 0.05) * num * decim * 0.5,
        custoTotal: 0,
        // preço só pelo cabeçalho: pelo conteúdo, preço e estoque se confundem
        preco: 0,
        validade: 0,
        situacao: 0
      }
    };
  }

  // devolve { cab, dados, colunas: [{i, titulo, exemplo}], mapa: {campo: i|-1}, aviso }
  function detectar(linhas, campos) {
    campos = campos || CAMPOS;
    if (!linhas.length) throw new Error('O arquivo está vazio.');
    const largura = Math.max(...linhas.slice(0, 200).map(l => l.length));
    // cabeçalho: entre as 10 primeiras, a linha com mais pistas de nome de coluna e sem cara de dado
    let iCab = -1, maisPistas = 0;
    linhas.slice(0, 10).forEach((l, i) => {
      const p = l.filter(c => { const s = semAcento(c); return s && campos.some(k => PISTAS[k].test(s)); }).length;
      if (p > maisPistas && p >= 2) { maisPistas = p; iCab = i; }
    });
    const cab = iCab >= 0 ? linhas[iCab] : [];
    const dados = linhas.slice(iCab + 1).filter(l => l.filter(c => c).length >= 2);
    const larguraDados = Math.max(...dados.slice(0, 300).map(l => l.length));
    // cabeçalho só vale como pista quando tem o mesmo número de colunas dos dados
    const cabOk = cab.filter(c => c).length === dados[0].filter((c, k) => k < larguraDados).length || cab.filter(c => c).length === larguraDados;
    // cabeçalho com dois títulos grudados (ex.: "Cód. ref.Nome"): realinha os títulos seguintes uma coluna para a direita
    let titulos = cabOk ? cab.slice() : null;
    if (!cabOk && cab.length) {
      // dois títulos grudados: minúscula ou ponto seguido de palavra com maiúscula ("Cód. ref.Nome", "NomeGrupo")
      const grudado = t => /[a-zà-ú.)][A-ZÀ-Ú][a-zà-ú]/.test(t || '');
      const alinhado = []; let desloc = 0, juntou = false;
      cab.forEach((t, i) => { alinhado[i + desloc] = t; if (grudado(t)) { desloc++; alinhado[i + desloc] = t; juntou = true; } });
      if (juntou) titulos = alinhado;
    }
    const notas = [];
    for (let j = 0; j < Math.max(largura, larguraDados); j++) {
      const p = pontuar(dados, j);
      if (titulos && titulos[j]) { const s = semAcento(titulos[j]); for (const k of campos) if (PISTAS[k].test(s) && !(k === 'saldo' && /custo|valor|preco/.test(s))) p.nota[k] = (p.nota[k] || 0) + 0.6;
        // coluna de validade, preço ou situação nunca é estoque
        if (PISTAS.validade.test(s) || PISTAS.preco.test(s) || PISTAS.situacao.test(s)) { p.nota.estoque = 0; p.nota.saldo = 0; } }
      notas.push(p);
    }
    const mapa = {}, usadas = new Set();
    const minimo = { barras: 0.35, codigo: 0.3, nome: 0.3, grupo: 0.25, estoque: 0.35, saldo: 0.3, local: 0.5, custo: 0.45, custoTotal: 0.5, preco: 0.5, validade: 0.5, situacao: 0.5 };
    const ordemBusca = ['barras', 'codigo', 'nome', 'local', 'grupo', 'preco', 'validade', 'situacao', 'saldo', 'estoque', 'custoTotal', 'custo'].filter(k => campos.includes(k));
    for (const k of ordemBusca) {
      let melhor = -1, v = minimo[k];
      notas.forEach((p, j) => { if (!usadas.has(j) && p.f > 0 && (p.nota[k] || 0) > v) { v = p.nota[k]; melhor = j; } });
      mapa[k] = melhor; if (melhor >= 0) usadas.add(melhor);
    }
    const colunas = notas.map((p, j) => ({ i: j, titulo: titulos && titulos[j] ? titulos[j] : 'Coluna ' + (j + 1), exemplo: p.exemplo || [] })).filter(c => c.exemplo.length);
    return { cab, dados, colunas, mapa, cabOk, aviso: iCab >= 0 && !cabOk ? 'O cabeçalho do arquivo está desalinhado com os dados. As colunas foram reconhecidas pelo conteúdo.' : '' };
  }

  // monta os produtos a partir do mapa escolhido; agrupa linhas do mesmo código e separa o que não passa na validação
  // situação do Cloudfy: "Inativo" fica fora
  const inativo = v => /^(inativ|desativ|nao|n$|0$|false)/.test(semAcento(v));
  function montar(dados, mapa) {
    if (!(mapa.codigo >= 0)) throw new Error('Escolha a coluna do código do produto.');
    if (!(mapa.nome >= 0)) throw new Error('Escolha a coluna do nome.');
    const porCod = new Map(), recusadas = [], donoBarra = new Map(), conflitos = []; let inativos = 0;
    dados.forEach((l, k) => {
      const c = limparCodigo(l[mapa.codigo]), nome = String(l[mapa.nome] || '').trim();
      if (!c && !nome) return;
      if (mapa.situacao >= 0 && inativo(l[mapa.situacao])) { inativos++; return; }
      if (!/^[A-Za-z0-9._-]{1,30}$/.test(c)) { recusadas.push({ linha: k + 1, motivo: c ? 'código inválido: ' + c : 'sem código', nome }); return; }
      if (!nome || nome.length > 150) { recusadas.push({ linha: k + 1, motivo: nome ? 'nome longo demais' : 'sem nome', nome: c }); return; }
      let p = porCod.get(c);
      if (!p) { p = { c, n: nome, g: '', b: [], e: null, p: null }; porCod.set(c, p); }
      if (mapa.grupo >= 0 && !p.g) p.g = String(l[mapa.grupo] || '').trim().slice(0, 80);
      if (mapa.estoque >= 0 && p.e === null) p.e = numero(l[mapa.estoque]);
      if (mapa.preco >= 0 && p.p === null) { const v = numero(l[mapa.preco]); p.p = v !== null && v >= 0 ? v : null; }
      if (mapa.barras >= 0) for (const b of String(l[mapa.barras] || '').split(/[\s,;|/]+/).map(limparCodigo)) {
        if (!/^[A-Za-z0-9]{3,30}$/.test(b)) continue;
        const dono = donoBarra.get(b);
        if (dono && dono !== c) { conflitos.push({ b, a: dono, d: c }); continue; }
        donoBarra.set(b, c); if (!p.b.includes(b)) p.b.push(b);
      }
    });
    return { itens: [...porCod.values()], recusadas, conflitos, inativos };
  }

  // compara com o catálogo atual: novos, alterados, iguais e os que ficam como estão por não estarem na lista
  function comparar(itens, atual) {
    const ant = new Map(); for (const p of atual || []) { const x = ant.get(p.c); if (x) { for (const b of p.b) if (!x.b.includes(b)) x.b.push(b); } else ant.set(p.c, { c: p.c, n: p.n, b: [...p.b] }); }
    let novos = [], alterados = [], iguais = 0;
    for (const p of itens) {
      const a = ant.get(p.c);
      if (!a) { novos.push(p); continue; }
      const mud = [];
      if (a.n !== p.n) mud.push('nome');
      if (p.b.some(b => !a.b.includes(b))) mud.push('código de barras novo');
      if (mud.length) alterados.push({ p, mud }); else iguais++;
    }
    const naLista = new Set(itens.map(p => p.c));
    const mantidos = [...ant.keys()].filter(c => !naLista.has(c)).length;
    return { novos, alterados, iguais, mantidos };
  }

  // relatório de posição: um item por código e local; linhas repetidas somam
  function montarPosicao(dados, mapa) {
    if (!(mapa.codigo >= 0)) throw new Error('Escolha a coluna do código do produto.');
    if (!(mapa.saldo >= 0)) throw new Error('Escolha a coluna do saldo em estoque.');
    const porChave = new Map(), recusadas = [];
    dados.forEach((l, k) => {
      const c = limparCodigo(l[mapa.codigo]); if (!c) return;
      if (mapa.situacao >= 0 && inativo(l[mapa.situacao])) { inativos++; return; }
      if (!/^[A-Za-z0-9._-]{1,30}$/.test(c)) { recusadas.push({ linha: k + 1, motivo: 'código inválido: ' + c }); return; }
      const bruto = String(l[mapa.saldo] || '').trim(), s = bruto === '' ? 0 : numero(bruto);
      if (s === null) { recusadas.push({ linha: k + 1, motivo: 'saldo inválido: ' + bruto }); return; }
      const loc = mapa.local >= 0 ? String(l[mapa.local] || '').trim() : '';
      const chave = c + '|' + loc; let x = porChave.get(chave);
      if (!x) { x = { c, n: mapa.nome >= 0 ? String(l[mapa.nome] || '').trim() : '', g: mapa.grupo >= 0 ? String(l[mapa.grupo] || '').trim() : '', l: loc, s: 0, v: null }; porChave.set(chave, x); }
      x.s += s;
      if (mapa.custo >= 0 && x.v === null) x.v = numero(l[mapa.custo]);
      // só custo total no relatório: custo unitário = total ÷ saldo (quando o saldo é positivo)
      else if (!(mapa.custo >= 0) && mapa.custoTotal >= 0) { const t = numero(l[mapa.custoTotal]); x.ct = (x.ct || 0) + (t || 0); }
    });
    for (const x of porChave.values()) { if (x.ct !== undefined) { x.v = x.s > 0 ? Math.round(x.ct / x.s * 100) / 100 : null; delete x.ct; } }
    return { itens: [...porChave.values()], recusadas };
  }

  /* Relatório de vendas por data (Cloudfy): uma linha por dia e produto.
     Calcula, por código, o consumo médio diário e o desvio padrão diário no período, contando os dias sem venda como zero.
     Produto que começou a vender depois do início do período (mais de 14 dias) usa como base os dias desde a primeira venda. */
  function lerVendas(linhas) {
    const iCab = linhas.findIndex(l => l.some(c => /qtde|quantidade/i.test(c)));
    if (iCab < 0) throw new Error('Não encontrei a coluna de quantidade (Qtde. total) no relatório.');
    const cab = linhas[iCab], dados = linhas.slice(iCab + 1).filter(l => l.filter(Boolean).length >= 3);
    if (!dados.length) throw new Error('O relatório não tem linhas de venda.');
    const grudado = t => /[a-zà-ú.)][A-ZÀ-Ú][a-zà-ú]/.test(t || '');
    const al = []; let d = 0; cab.forEach((t, i) => { al[i + d] = t; if (grudado(t)) { d++; al[i + d] = t; } });
    const tit = al.map(t => semAcento(t || ''));
    const larg = Math.max(...dados.slice(0, 200).map(l => l.length));
    const reData = /^(\d{2})\/(\d{2})\/(\d{4})$/;
    let jData = -1; for (let j = 0; j < larg; j++) if (dados.slice(0, 100).filter(l => reData.test(l[j] || '')).length >= Math.min(90, dados.length * 0.9)) { jData = j; break; }
    const jCod = tit.findIndex(t => /^(cod|codigo|cod ref)$/.test(t) || /^cod ref/.test(t));
    let jQtd = tit.findIndex(t => /(qtde|quantidade) total/.test(t)); if (jQtd < 0) jQtd = tit.findIndex(t => /qtde|quantidade/.test(t));
    const jNome = tit.findIndex(t => /^(produto|nome|descricao)$/.test(t));
    if (jData < 0) throw new Error('Não encontrei a coluna de data (dd/mm/aaaa) no relatório.');
    if (jCod < 0) throw new Error('Não encontrei a coluna do código do produto no relatório.');
    const iso = v => { const m = reData.exec(v || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; };
    const porCod = {}; let ini = '', fim = '';
    for (const l of dados) {
      const dia = iso(l[jData]), c = limparCodigo(l[jCod]), q = numero(l[jQtd]);
      if (!dia || !c || q === null) continue;
      if (!ini || dia < ini) ini = dia; if (!fim || dia > fim) fim = dia;
      const x = porCod[c] = porCod[c] || { n: jNome >= 0 ? l[jNome] : '', dias: {} };
      x.dias[dia] = (x.dias[dia] || 0) + q;
    }
    if (!ini) throw new Error('Nenhuma linha de venda válida no relatório.');
    const ms = 864e5, diaN = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / ms;
    const dias = diaN(fim) - diaN(ini) + 1;
    const itens = {};
    for (const c of Object.keys(porCod)) {
      const x = porCod[c], datas = Object.keys(x.dias).sort();
      const desdePrimeira = diaN(fim) - diaN(datas[0]) + 1;
      const base = diaN(datas[0]) - diaN(ini) > 14 ? Math.max(desdePrimeira, 14) : dias;
      const total = datas.reduce((a, k) => a + x.dias[k], 0), media = total / base;
      let soma = 0; for (let k = 0; k < base; k++) { const dd = new Date((diaN(fim) - k) * ms).toISOString().slice(0, 10); const v = x.dias[dd] || 0; soma += (v - media) * (v - media); }
      itens[c] = { n: x.n, cd: media, dp: base > 1 ? Math.sqrt(soma / (base - 1)) : 0, total, diasVenda: datas.length, base, curta: base < dias };
    }
    return { inicio: ini, fim, dias, itens };
  }

  // Relatório de compras por período e fornecedor (Cloudfy): para cada produto, de quem foi comprado e quanto.
  // Devolve { itens: { codigo: { n, g, f: [fornecedores, do que mais comprou ao que menos] } }, linhas }
  function lerComprasFornecedor(linhas) {
    const iCab = linhas.findIndex(l => l.some(c => /fornecedor/i.test(c)) && l.some(c => /cod/i.test(c)));
    if (iCab < 0) throw new Error('Não encontrei as colunas de código e fornecedor. Use o Relatório de compras por período e fornecedor do Cloudfy.');
    // títulos grudados pelo Cloudfy ("FilialCod. ref.") são separados e as colunas seguintes andam uma casa
    const al = []; let d = 0;
    linhas[iCab].forEach((t, i) => { const m = /^(.*?[a-zà-ú.)])([A-ZÀ-Ú][a-zà-ú].*)$/.exec(t || ''); if (m) { al[i + d] = m[1]; d++; al[i + d] = m[2]; } else al[i + d] = t; });
    const tit = al.map(t => semAcento(t || ''));
    const j = re => tit.findIndex(t => re.test(t));
    const jCod = j(/^cod/), jNome = j(/^(produto|nome|descricao)/), jGrupo = j(/^grupo/), jQtd = j(/^(qtd|qtde|quantidade)/), jForn = j(/fornecedor/);
    if (jCod < 0 || jForn < 0) throw new Error('Não encontrei as colunas de código e fornecedor no relatório.');
    const porCod = {}; let n = 0;
    for (const l of linhas.slice(iCab + 1)) {
      const c = limparCodigo(l[jCod]), f = String(l[jForn] || '').trim().replace(/^\d[\d.\/-]*\s+/, '').replace(/\s+/g, ' ');
      if (!c || !f || !/^[A-Za-z0-9._-]{1,30}$/.test(c)) continue;
      const q = jQtd >= 0 ? (numero(l[jQtd]) || 0) : 1;
      const x = porCod[c] = porCod[c] || { n: jNome >= 0 ? String(l[jNome] || '').trim() : '', g: jGrupo >= 0 ? String(l[jGrupo] || '').trim() : '', q: {} };
      x.q[f] = (x.q[f] || 0) + q; n++;
    }
    const itens = {};
    for (const c of Object.keys(porCod)) { const x = porCod[c]; itens[c] = { n: x.n, g: x.g, f: Object.keys(x.q).sort((a, b) => x.q[b] - x.q[a]), q: x.q }; }
    if (!n) throw new Error('O relatório não tem linhas de compra com código e fornecedor.');
    return { itens, linhas: n };
  }

  raiz.Planilha = { inativo, lerVendas, lerComprasFornecedor, lerTexto, detectar, montar, montarPosicao, comparar, CAMPOS, CAMPOS_POSICAO, ROTULO, limparCodigo, numero };
})(typeof window !== 'undefined' ? window : globalThis);
