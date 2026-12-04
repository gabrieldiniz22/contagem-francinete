/* Ethos Controle: leitura de listas de produtos em qualquer formato.
   Reconhece cada coluna pelo conteúdo (código, nome, grupo, código de barras, estoque) e usa o cabeçalho só como pista,
   porque a exportação do Cloudfy às vezes traz o cabeçalho desalinhado ou colunas a mais e a menos. */
(function (raiz) {
  const CAMPOS = ['codigo', 'nome', 'grupo', 'barras', 'estoque'];
  const ROTULO = { codigo: 'Código do produto', nome: 'Nome', grupo: 'Grupo', barras: 'Código de barras', estoque: 'Estoque no sistema' };
  const PISTAS = {
    codigo: /^(cod(igo)?\.?\s*(ref(erencia)?|prod(uto)?|interno|int)?\.?|referencia|ref|sku|id\s*produto)$/,
    nome: /(^|\s)(nome|descricao|produto|item)(\s|$)/,
    grupo: /(grupo|categoria|secao|departamento|familia)/,
    barras: /(barra|ean|gtin|upc)/,
    estoque: /(estoque|saldo|quantidade|qtd|qtde)/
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
  const numero = v => { const t = String(v).replace(/\s/g, ''); if (!/^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+([.,]\d+)?$/.test(t)) return null; const n = Number(t.indexOf(',') >= 0 ? t.replace(/\./g, '').replace(',', '.') : t); return isNaN(n) ? null : n; };
  const temLetra = v => /[a-zA-ZÀ-ÿ]/.test(v);
  // código vindo de planilha às vezes chega como 575.0 ou com apóstrofo
  const limparCodigo = v => String(v || '').replace(/^'+/, '').trim().replace(/^(\d+)\.0+$/, '$1');

  function pontuar(dados, j) {
    const vals = dados.map(l => limparCodigo(l[j])).filter(v => v !== '');
    const n = dados.length || 1, f = vals.length / n;
    if (!vals.length) return { f: 0, nota: {} };
    const dist = new Set(vals).size / vals.length;
    const dig = vals.filter(soDigitos).length / vals.length;
    const longos = vals.filter(v => soDigitos(v) && v.length >= 8).length / vals.length;
    const curtos = vals.filter(v => v.length <= 10 && /^[A-Za-z0-9._-]+$/.test(v)).length / vals.length;
    const num = vals.filter(v => numero(v) !== null).length / vals.length;
    const decim = vals.filter(v => /[.,]\d/.test(v)).length / vals.length;
    const letra = vals.filter(temLetra).length / vals.length;
    const compr = vals.reduce((a, v) => a + v.length, 0) / vals.length;
    return {
      f, exemplo: vals.slice(0, 3),
      nota: {
        barras: dig * longos * (0.5 + 0.5 * dist),
        codigo: f * curtos * (1 - longos) * (1 - decim) * Math.pow(dist, 2) * (1 - letra * 0.5),
        nome: letra * dist * Math.min(compr / 18, 1),
        grupo: letra * (1 - dist) * (f > 0.5 ? 1 : 0.5),
        estoque: num * (1 - longos) * (1 - Math.pow(dist, 3) * f * 0.9)
      }
    };
  }

  // devolve { cab, dados, colunas: [{i, titulo, exemplo}], mapa: {campo: i|-1}, aviso }
  function detectar(linhas) {
    if (!linhas.length) throw new Error('O arquivo está vazio.');
    const largura = Math.max(...linhas.slice(0, 200).map(l => l.length));
    // cabeçalho: entre as 10 primeiras, a linha com mais pistas de nome de coluna e sem cara de dado
    let iCab = -1, maisPistas = 0;
    linhas.slice(0, 10).forEach((l, i) => {
      const p = l.filter(c => { const s = semAcento(c); return s && CAMPOS.some(k => PISTAS[k].test(s)); }).length;
      if (p > maisPistas && p >= 2) { maisPistas = p; iCab = i; }
    });
    const cab = iCab >= 0 ? linhas[iCab] : [];
    const dados = linhas.slice(iCab + 1).filter(l => l.filter(c => c).length >= 2);
    const larguraDados = Math.max(...dados.slice(0, 300).map(l => l.length));
    // cabeçalho só vale como pista quando tem o mesmo número de colunas dos dados
    const cabOk = cab.filter(c => c).length === dados[0].filter((c, k) => k < larguraDados).length || cab.filter(c => c).length === larguraDados;
    const notas = [];
    for (let j = 0; j < Math.max(largura, larguraDados); j++) {
      const p = pontuar(dados, j);
      if (cabOk && cab[j]) { const s = semAcento(cab[j]); for (const k of CAMPOS) if (PISTAS[k].test(s)) p.nota[k] = (p.nota[k] || 0) + 0.6; }
      notas.push(p);
    }
    const mapa = {}, usadas = new Set();
    const minimo = { barras: 0.35, codigo: 0.3, nome: 0.3, grupo: 0.25, estoque: 0.35 };
    for (const k of ['barras', 'codigo', 'nome', 'grupo', 'estoque']) {
      let melhor = -1, v = minimo[k];
      notas.forEach((p, j) => { if (!usadas.has(j) && p.f > 0 && (p.nota[k] || 0) > v) { v = p.nota[k]; melhor = j; } });
      mapa[k] = melhor; if (melhor >= 0) usadas.add(melhor);
    }
    const colunas = notas.map((p, j) => ({ i: j, titulo: cabOk && cab[j] ? cab[j] : 'Coluna ' + (j + 1), exemplo: p.exemplo || [] })).filter(c => c.exemplo.length);
    return { cab, dados, colunas, mapa, cabOk, aviso: iCab >= 0 && !cabOk ? 'O cabeçalho do arquivo está desalinhado com os dados. As colunas foram reconhecidas pelo conteúdo.' : '' };
  }

  // monta os produtos a partir do mapa escolhido; agrupa linhas do mesmo código e separa o que não passa na validação
  function montar(dados, mapa) {
    if (!(mapa.codigo >= 0)) throw new Error('Escolha a coluna do código do produto.');
    if (!(mapa.nome >= 0)) throw new Error('Escolha a coluna do nome.');
    const porCod = new Map(), recusadas = [], donoBarra = new Map(), conflitos = [];
    dados.forEach((l, k) => {
      const c = limparCodigo(l[mapa.codigo]), nome = String(l[mapa.nome] || '').trim();
      if (!c && !nome) return;
      if (!/^[A-Za-z0-9._-]{1,30}$/.test(c)) { recusadas.push({ linha: k + 1, motivo: c ? 'código inválido: ' + c : 'sem código', nome }); return; }
      if (!nome || nome.length > 150) { recusadas.push({ linha: k + 1, motivo: nome ? 'nome longo demais' : 'sem nome', nome: c }); return; }
      let p = porCod.get(c);
      if (!p) { p = { c, n: nome, g: '', b: [], e: null }; porCod.set(c, p); }
      if (mapa.grupo >= 0 && !p.g) p.g = String(l[mapa.grupo] || '').trim().slice(0, 80);
      if (mapa.estoque >= 0 && p.e === null) p.e = numero(l[mapa.estoque]);
      if (mapa.barras >= 0) for (const b of String(l[mapa.barras] || '').split(/[\s,;|/]+/).map(limparCodigo)) {
        if (!/^[A-Za-z0-9]{3,30}$/.test(b)) continue;
        const dono = donoBarra.get(b);
        if (dono && dono !== c) { conflitos.push({ b, a: dono, d: c }); continue; }
        donoBarra.set(b, c); if (!p.b.includes(b)) p.b.push(b);
      }
    });
    return { itens: [...porCod.values()], recusadas, conflitos };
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

  raiz.Planilha = { lerTexto, detectar, montar, comparar, CAMPOS, ROTULO, limparCodigo, numero };
})(typeof window !== 'undefined' ? window : globalThis);
