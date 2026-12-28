// Cloudflare Pages Function — Serve /site.html para slugs dinâmicos (/:slug)
// sem interceptar sub-sites estáticos (/exclusiivip, /biancarossi, /sarahreis, /luaraantunes, /admin)
const RESERVED_SLUGS = new Set([
  'admin',
  'exclusiivip',
  'biancarossi',
  'sarahreis',
  'helenasantos',
  'katiasoares',
  'luaraantunes',
  'sofiamorais',
  'karolmel',
  'luannyrossi',
  'gianna',
  'api',
  'supabase',
  'site',
  'css',
  'js',
  'images',
  'fonts',
  'styles',
  'webcomponents',
  'aws',
  'privacy'
]);

export async function onRequest(context) {
  const { request, env, params } = context;
  const slug = String(params.slug || '').trim();

  // O site agora vive na raiz; /privacy é apenas um endereço antigo.
  if (slug.toLowerCase() === 'privacy') {
    return Response.redirect(new URL('/', request.url).toString(), 302);
  }

  if (!slug || slug.includes('.') || RESERVED_SLUGS.has(slug.toLowerCase())) {
    return context.next();
  }

  const assetUrl = new URL('/site.html', request.url);
  return env.ASSETS.fetch(new Request(assetUrl.toString(), {
    method: 'GET',
    headers: request.headers
  }));
}
