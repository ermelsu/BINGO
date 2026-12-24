/* Primeiro a internet, depois a cópia guardada: quem abre com rede sempre vê a versão nova,
   e sem rede o bingo continua funcionando. */
'use strict';

const PREFIXO = 'bingo-familia-';
const CACHE = PREFIXO + '1';
const ESPERA = 2500;
let lentaAte = 0;   // depois de uma demora, os próximos pedidos usam logo a cópia guardada
const PAGINAS = ['./', 'index.html', 'cartela.html', 'imprimir.html'];
const ARQUIVOS = [
  'manifest.webmanifest', 'css/estilo.css', 'css/imprimir.css',
  'js/ajustes.js', 'js/motor.js', 'js/frases.js', 'js/dados.js', 'js/voz.js', 'js/app.js', 'js/cartela.js', 'js/imprimir.js',
  'js/vendor/qrcode.js', 'img/icone.svg'
];

const raiz = self.registration.scope;
const semRodeio = endereco => { const u = new URL(endereco, raiz); u.hash = ''; u.search = ''; return u.href; };
const daCasa = endereco => endereco.startsWith(raiz);

/* sempre confere com o servidor: o GitHub Pages deixa o navegador reaproveitar por 10 minutos */
async function buscar(endereco) {
  const r = await fetch(endereco, { cache: 'no-cache', credentials: 'same-origin' });
  if (!r.redirected) return r;
  return new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: r.headers });
}

/* guarda as páginas e tudo o que elas citam; arquivo que faltar é ignorado */
async function guardarTudo() {
  const cache = await caches.open(CACHE);
  const vistos = new Set();
  async function guardar(endereco) {
    if (vistos.has(endereco)) return;
    vistos.add(endereco);
    try {
      const r = await buscar(endereco);
      if (!r.ok) return;
      const tipo = r.headers.get('content-type') || '';
      const texto = /html|css/.test(tipo) ? await r.clone().text() : '';
      await cache.put(endereco, r);
      const citados = [];
      if (/html/.test(tipo)) for (const m of texto.matchAll(/<(?:script|link|img)\b[^>]*?\b(?:src|href)="([^"#]+)"/g)) citados.push(m[1]);
      if (/css/.test(tipo)) for (const m of texto.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) citados.push(m[1]);
      await Promise.all(citados.filter(c => !/^(data|blob):/.test(c))
        .map(c => semRodeio(new URL(c, endereco).href)).filter(daCasa).map(guardar));
    } catch (erro) { /* sem rede ou arquivo ausente: segue com o resto */ }
  }
  await Promise.all(PAGINAS.concat(ARQUIVOS).map(a => guardar(semRodeio(a))));
}

self.addEventListener('install', ev => {
  self.skipWaiting();
  ev.waitUntil(guardarTudo());
});

self.addEventListener('activate', ev => {
  ev.waitUntil((async () => {
    for (const nome of await caches.keys()) if (nome.startsWith(PREFIXO) && nome !== CACHE) await caches.delete(nome);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', ev => {
  const pedido = ev.request;
  if (pedido.method !== 'GET' || !daCasa(pedido.url)) return;
  const chave = semRodeio(pedido.url);

  const daRede = buscar(pedido.url.split('#')[0]).then(async r => {
    if (r.ok) {
      const copia = r.clone();
      try { await (await caches.open(CACHE)).put(chave, copia); } catch (erro) { /* sem espaço: tudo bem */ }
    }
    return r;
  });
  ev.waitUntil(daRede.catch(() => {}));

  ev.respondWith((async () => {
    const guardado = () => caches.open(CACHE).then(c => c.match(chave));
    const demorou = new Promise(ok => setTimeout(ok, Date.now() < lentaAte ? 300 : ESPERA, null));
    try {
      const r = await Promise.race([daRede, demorou]);
      if (r && r.status < 500) return r;
      if (!r) lentaAte = Date.now() + 15000;
      return (await guardado()) || r || await daRede;
    } catch (erro) {
      return (await guardado()) || Response.error();
    }
  })());
});
