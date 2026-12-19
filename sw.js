/* Ethos Controle · service worker
   O app abre mesmo sem internet (câmaras e depósitos com sinal fraco) e, da segunda vez em diante, abre do aparelho.
   - A página: rede primeiro, com até 3 segundos de espera; sem resposta, a última versão guardada.
   - Os demais arquivos do site (scripts, estilo, ícones, bibliotecas): do aparelho; na primeira vez, da rede.
     Cada versão do site tem a sua caixa, com o número de ?v=; ao publicar uma versão nova, a caixa velha é apagada.
   - O servidor (Apps Script, em outro endereço) nunca passa por aqui: leituras, requisições e login vão sempre à rede. */
'use strict';
const VERSAO = new URL(self.location.href).searchParams.get('v') || 'dev';
// uma caixa por endereço (raiz e /teste têm cada um a sua) e por versão
const PREFIXO = 'ethos:' + new URL(self.registration.scope).pathname + ':';
const CAIXA = PREFIXO + VERSAO;
const ESPERA_PAGINA = 3000;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CAIXA);
    // a lista do que guardar sai da própria página: tudo o que ela carrega (src e href locais)
    const r = await fetch('./', { cache: 'no-cache' });
    if (!r.ok) return;
    const html = await r.clone().text();
    await c.put('./', r);
    const locais = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m => m[1]).filter(u => !/^[a-z]+:/i.test(u) && !u.startsWith('//'));
    await Promise.all([...new Set(locais)].map(u => c.add(u).catch(() => {})));
  })());
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    // apaga as versões anteriores deste endereço (e as caixas do formato antigo, ethos-versão)
    for (const k of await caches.keys()) if ((k.startsWith(PREFIXO) && k !== CAIXA) || k.startsWith('ethos-')) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') { e.respondWith(pagina(req)); return; }
  e.respondWith(arquivo(req));
});

async function pagina(req) {
  const c = await caches.open(CAIXA);
  try {
    const r = await Promise.race([fetch(req), new Promise((_, nao) => setTimeout(() => nao(new Error('lenta')), ESPERA_PAGINA))]);
    if (r.ok) c.put('./', r.clone());
    return r;
  } catch (err) {
    return (await c.match('./')) || (await c.match(req)) || Response.error();
  }
}

async function arquivo(req) {
  const c = await caches.open(CAIXA);
  const guardado = await c.match(req);
  if (guardado) return guardado;
  const r = await fetch(req);
  if (r.ok && r.type === 'basic') c.put(req, r.clone());
  return r;
}
