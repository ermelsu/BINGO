/* A cópia que faz o bingo abrir na hora e funcionar sem internet.
   Cada versão fica na própria pasta (v9, v10...) e não muda depois de publicada. A cópia só é trocada
   quando a versão nova chegou inteira: uma versão nunca se mistura com a outra.
   Para publicar uma mudança: copie a pasta para o próximo número e troque o número aqui e no index.html. */
'use strict';

const VERSAO = 'v9/';
const PREFIXO = 'bingo-familia-';
const CACHE = PREFIXO + VERSAO;
const ESPERA = 2500;
const ARQUIVOS = [
  './', 'index.html', 'manifest.webmanifest', 'img/icone.svg', 'fontes/lilita-one.woff2', 'fontes/atkinson-next.woff2',
  ...['css/estilo.css', 'js/ajustes.js', 'js/motor.js', 'js/frases.js', 'js/dados.js', 'js/voz.js', 'js/olho.js', 'js/olho-rede.js', 'js/app.js',
    'img/presente.svg', 'img/pisca-pisca.svg'].map(a => VERSAO + a)
];
const raiz = self.registration.scope;

/* ou guarda tudo, ou a instalação falha e continua valendo a cópia anterior */
self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(ARQUIVOS.map(a => new Request(new URL(a, raiz), { cache: 'no-cache' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', ev => {
  ev.waitUntil((async () => {
    for (const nome of await caches.keys()) if (nome.startsWith(PREFIXO) && nome !== CACHE) await caches.delete(nome);
    await self.clients.claim();
  })());
});

/* as falas gravadas são grandes: entram depois, sem atrasar o resto */
self.addEventListener('message', ev => {
  const endereco = ev.data && ev.data.guardar;
  if (!endereco || !endereco.startsWith(raiz + VERSAO)) return;
  ev.waitUntil(caches.open(CACHE).then(async c => { if (!(await c.match(endereco))) await c.add(endereco); }).catch(() => {}));
});

self.addEventListener('fetch', ev => {
  const pedido = ev.request;
  if (pedido.method !== 'GET' || !pedido.url.startsWith(raiz)) return;
  const guardado = () => caches.open(CACHE).then(c => c.match(pedido, { ignoreSearch: true }));

  if (pedido.mode !== 'navigate') {
    ev.respondWith(guardado().then(r => r || fetch(pedido)));
    return;
  }
  /* a página: primeiro a internet, para a versão nova chegar logo; se ela demorar ou faltar, a cópia */
  ev.respondWith((async () => {
    const daRede = fetch(pedido.url, { cache: 'no-cache', credentials: 'same-origin' });
    daRede.catch(() => {});
    try {
      const r = await Promise.race([daRede, new Promise(ok => setTimeout(ok, ESPERA))]);
      if (r && r.ok) return r;
    } catch (erro) { /* sem rede */ }
    return (await guardado()) || daRede;
  })());
});
