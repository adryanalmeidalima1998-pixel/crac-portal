const paginaSemConexao = `<!doctype html>
<html lang="pt-BR">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#0b2545">
<title>Sem conexão · Portal CRAC</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b2545;color:#18181b;font:16px/1.5 system-ui,sans-serif}
  main{box-sizing:border-box;width:min(440px,calc(100% - 32px));padding:28px;border-radius:16px;background:white}
  h1{font-size:1.4rem;margin:12px 0 8px} p{margin:0 0 20px}
  a{display:inline-block;border-radius:8px;background:#075a87;color:white;text-decoration:none;padding:10px 16px;font-weight:700}
</style>
<main>
  <strong>Portal CRAC</strong>
  <h1>Você está sem conexão</h1>
  <p>Conecte-se à internet para acessar o portal.</p>
  <a href="/">Tentar novamente</a>
</main>
</html>`;

self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Somente navegação de páginas recebe uma resposta genérica se a rede falhar.
  // O worker não grava páginas, APIs, credenciais ou arquivos em Cache Storage.
  if (request.method !== "GET" || request.mode !== "navigate" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  event.respondWith(fetch(request).catch(() => new Response(paginaSemConexao, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  })));
});
