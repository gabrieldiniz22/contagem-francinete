/* Ethos Controle: código de barras em SVG para as etiquetas (EAN-13 e Code 128), sem biblioteca externa.
   As barras são desenhadas em milímetros, com largura em múltiplos do ponto da impressora térmica (203 dpi = 0,125 mm). */
(function (raiz) {
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const R = L.map(p => p.replace(/./g, b => b === '0' ? '1' : '0'));
  const G = R.map(p => p.split('').reverse().join(''));
  const PARIDADE = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

  function eanValido(v) {
    if (!/^\d{13}$/.test(v)) return false;
    let s = 0; for (let i = 0; i < 12; i++) s += Number(v[i]) * (i % 2 ? 3 : 1);
    return (10 - s % 10) % 10 === Number(v[12]);
  }
  // sequência de módulos: '1' barra, '0' espaço
  function ean13(v) {
    const par = PARIDADE[Number(v[0])];
    let m = '101';
    for (let i = 1; i <= 6; i++) m += (par[i - 1] === 'L' ? L : G)[Number(v[i])];
    m += '01010';
    for (let i = 7; i <= 12; i++) m += R[Number(v[i])];
    return m + '101';
  }

  const C128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 ' +
    '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 ' +
    '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 ' +
    '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
    '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 ' +
    '114131 311141 411131 211412 211214 211232 2331112').split(' ');
  function code128(v) {
    const vals = [];
    if (/^\d+$/.test(v) && v.length >= 2) {
      // números: conjunto C (dois dígitos por símbolo); com quantidade ímpar, o último dígito vai no conjunto B
      vals.push(105);
      const par = v.length - v.length % 2;
      for (let i = 0; i < par; i += 2) vals.push(Number(v.substr(i, 2)));
      if (par < v.length) { vals.push(100); vals.push(v.charCodeAt(par) - 32); }
    } else {
      vals.push(104);
      for (const ch of v) { const c = ch.charCodeAt(0); if (c < 32 || c > 126) throw new Error('Caractere inválido no código: ' + ch); vals.push(c - 32); }
    }
    let soma = vals[0]; for (let i = 1; i < vals.length; i++) soma += vals[i] * i;
    vals.push(soma % 103); vals.push(106);
    let m = '';
    for (const x of vals) C128[x].split('').forEach((w, i) => { m += (i % 2 ? '0' : '1').repeat(Number(w)); });
    return m;
  }

  // escolhe o código: EAN-13 válido do cadastro; senão outro código de barras do cadastro; senão o código do produto com zeros (00003145)
  // interno: só o código do produto (barras mais largas, leitura mais fácil; o Ethos reconhece 00003145 como produto 3145)
  // modo 'loja': o código do produto como está (padrão da etiqueta da Casa Francinete no Cloudfy: 2085)
  function escolher(p, interno) {
    if (interno === 'loja' && /^[\x20-\x7e]{1,30}$/.test(p.c)) return { tipo: 'code128', valor: p.c };
    if (interno && /^\d{1,8}$/.test(p.c)) return { tipo: 'code128', valor: p.c.padStart(8, '0') };
    const bs = p.b || [];
    const ean = bs.find(eanValido); if (ean) return { tipo: 'ean13', valor: ean };
    const outro = bs.find(b => /^[\x20-\x7e]{1,30}$/.test(b)); if (outro) return { tipo: 'code128', valor: outro };
    return { tipo: 'code128', valor: /^\d+$/.test(p.c) ? p.c.padStart(8, '0') : p.c };
  }
  function modulos(cod) { return cod.tipo === 'ean13' ? ean13(cod.valor) : code128(cod.valor); }

  // SVG com largura do módulo em mm; quietas de 10 módulos dos dois lados (exigência de leitura)
  function svg(cod, modulo, altura) {
    const m = modulos(cod), q = 10, larg = (m.length + 2 * q) * modulo;
    let d = '';
    for (let i = 0; i < m.length; i++) {
      if (m[i] !== '1') continue;
      let j = i; while (m[j + 1] === '1') j++;
      d += `M${((q + i) * modulo).toFixed(4)} 0h${((j - i + 1) * modulo).toFixed(4)}v${altura}h-${((j - i + 1) * modulo).toFixed(4)}z`;
      i = j;
    }
    return { largura: larg, html: `<svg class="etq-barras" xmlns="http://www.w3.org/2000/svg" width="${larg.toFixed(3)}mm" height="${altura}mm" style="width:${larg.toFixed(3)}mm;height:${altura}mm;flex:none" viewBox="0 0 ${larg.toFixed(4)} ${altura}" shape-rendering="crispEdges"><path d="${d}" fill="#000"/></svg>` };
  }
  // largura do módulo que cabe no espaço, entre os múltiplos do ponto de 0,125 mm
  function caber(cod, maxMm, preferido) {
    const n = modulos(cod).length + 20;
    for (const w of [preferido, 0.375, 0.25, 0.1875]) if (w <= preferido && n * w <= maxMm) return w;
    return 0.1875;
  }
  raiz.Barras = { eanValido, ean13, code128, escolher, modulos, svg, caber };
})(typeof window !== 'undefined' ? window : globalThis);
