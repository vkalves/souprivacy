// Cloudflare Pages Function — Serve /site.html para slugs dinâmicos (/:slug)
// sem interceptar sub-sites estáticos (/exclusiivip, /biancarossi, /sarahreis, /luaraantunes, /admin)
const RESERVED_SLUGS = new Set([
  'admin',
  'exclusiivip',
  'biancarossi',
  'sarahreis',
  'luaraantunes',
  'api',
  'supabase',
  'site',
  'css',
  'js',
  'images',
  'fonts',
  'styles',
  'webcomponents',
  'aws'
]);

export async function onRequest(context) {
  const { request, env, params } = context;
  const slug = String(params.slug || '').trim();

  if (!slug || slug.includes('.') || RESERVED_SLUGS.has(slug.toLowerCase())) {
    return context.next();
  }

  const assetUrl = new URL('/site.html', request.url);
  return env.ASSETS.fetch(new Request(assetUrl.toString(), {
    method: 'GET',
    headers: request.headers
  }));
}
