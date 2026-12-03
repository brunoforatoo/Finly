// Service worker: guarda o app no aparelho para abrir rápido e funcionar offline.
// Ao mudar arquivos do app, aumente a versão abaixo.
const CACHE = "finly-v18";
const SHELL = [
  "./", "index.html", "estilo.css", "config.js", "manifest.webmanifest",
  "js/app.js", "js/constantes.js", "js/util.js", "js/estado.js", "js/firebase.js", "js/banco-de-dados.js",
  "js/calculos.js", "js/componentes.js", "js/graficos.js", "js/lancamento.js", "js/importar.js", "js/login.js", "js/pwa.js",
  "js/telas/inicio.js", "js/telas/relatorios.js", "js/telas/orcamento.js", "js/telas/nova-fatura.js", "js/telas/contas.js", "js/telas/caixinhas.js",
  "js/telas/fundos.js", "js/telas/faturas.js", "js/telas/fixos.js", "js/telas/configuracoes.js",
  "icons/icon-192.png", "icons/icon-512.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  const own = url.origin === location.origin;
  const lib = url.hostname === "www.gstatic.com" || url.hostname.endsWith("fonts.googleapis.com") || url.hostname.endsWith("fonts.gstatic.com");
  if (!own && !lib) return; // banco de dados e login passam direto
  if (own && url.pathname.startsWith("/__/")) return; // rotas internas do Firebase
  // rede primeiro; sem internet, usa a cópia guardada
  e.respondWith(fetch(req).then(res => {
    if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || (req.mode === "navigate" ? caches.match("index.html") : undefined))));
});
