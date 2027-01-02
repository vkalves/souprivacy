// Cloudflare Pages Function — Serve /site.html para slugs dinâmicos (/:slug)
// pré-carregando os dados reais do perfil na borda para evitar flash de conteúdo padrão
// sem interceptar sub-sites estáticos (/exclusiivip, /biancarossi, /sarahreis, /luaraantunes, /admin)
const DEFAULT_AWS_API_URL = 'https://f0g7w91er3.execute-api.us-east-2.amazonaws.com';
const EDGE_FETCH_TIMEOUT_MS = 3500;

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

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeAssetUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || (s.startsWith('/') && !s.startsWith('//'))) return s;
  return '';
}

function serializeForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

async function fetchSiteRecord(awsBase, cleanSlug) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EDGE_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${awsBase}/api/site?slug=${encodeURIComponent(cleanSlug)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    if (res.status === 404) {
      return { status: 404, data: null };
    }
    if (!res.ok) {
      return { status: res.status, data: null };
    }
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== 'object' || !data.id) {
      return { status: 502, data: null };
    }
    return { status: 200, data };
  } catch {
    return { status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

function buildHeadInjection(siteData, requestUrl) {
  const cfg = siteData.config || {};
  const displayName = String(cfg.displayName || 'Criadora VIP').trim() || 'Criadora VIP';
  const pageTitle = `${displayName} | Privacy`;
  const description = String(cfg.bio || `Perfil oficial de ${displayName} na Privacy.`)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);

  const avatarUrl = safeAssetUrl(cfg.avatarUrl);
  const bannerUrl = safeAssetUrl(cfg.bannerUrl);
  const isCustom = (u) => Boolean(u && !u.startsWith('/exclusiivip/'));
  const ogRaw = isCustom(bannerUrl)
    ? bannerUrl
    : (isCustom(avatarUrl) ? avatarUrl : (avatarUrl || bannerUrl));

  let ogImage = '';
  if (ogRaw) {
    try {
      ogImage = new URL(ogRaw, requestUrl).toString();
    } catch {
      ogImage = '';
    }
  }

  const lines = [
    `<meta property="og:title" content="${escapeHtml(pageTitle)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    '<meta property="og:type" content="profile">',
    '<meta name="twitter:card" content="summary_large_image">'
  ];
  if (ogImage) {
    lines.push(`<meta property="og:image" content="${escapeHtml(ogImage)}">`);
  }
  if (avatarUrl) {
    lines.push(`<link rel="preload" as="image" href="${escapeHtml(avatarUrl)}">`);
  }
  if (bannerUrl && bannerUrl !== avatarUrl) {
    lines.push(`<link rel="preload" as="image" href="${escapeHtml(bannerUrl)}">`);
  }
  lines.push(`<script>window.__PRELOADED_SITE__=${serializeForScript(siteData)};</script>`);

  return {
    pageTitle,
    headHtml: lines.join('\n')
  };
}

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

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return context.next();
  }

  const cleanSlug = slug.toLowerCase().replace(/[^a-z0-9-_]/g, '');
  const assetUrl = new URL('/site.html', request.url);
  const awsBase = String(env?.AWS_API_URL || DEFAULT_AWS_API_URL).replace(/\/+$/, '');

  const [assetRes, siteResult] = await Promise.all([
    env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' })),
    cleanSlug ? fetchSiteRecord(awsBase, cleanSlug) : Promise.resolve({ status: 404, data: null })
  ]);

  if (!assetRes.ok) {
    return assetRes;
  }

  let html = await assetRes.text();
  let responseStatus = 200;
  let cacheControl = 'no-store';

  if (siteResult.status === 200 && siteResult.data) {
    const { pageTitle, headHtml } = buildHeadInjection(siteResult.data, request.url);
    html = html
      .replace('<title>Privacy</title>', () => `<title>${escapeHtml(pageTitle)}</title>`)
      .replace('<!-- __SITE_HEAD_INJECT__ -->', () => headHtml);
    cacheControl = 'public, max-age=0, must-revalidate';
  } else if (siteResult.status === 404) {
    responseStatus = 404;
    html = html
      .replace('<title>Privacy</title>', () => '<title>Página não encontrada | Privacy</title>')
      .replace(
        '<!-- __SITE_HEAD_INJECT__ -->',
        () => '<script>window.__PRELOADED_SITE_STATUS__=404;</script>'
      );
  }

  return new Response(request.method === 'HEAD' ? null : html, {
    status: responseStatus,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': cacheControl
    }
  });
}

