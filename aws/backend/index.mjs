import crypto from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
  DeleteCommand,
  QueryCommand,
  ScanCommand
} from '@aws-sdk/lib-dynamodb';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { handleLuaraPix } from './luara-pix.mjs';

const REGION = process.env.AWS_REGION || 'us-east-1';
const PROFILES_TABLE = process.env.PROFILES_TABLE || 'SouPrivacyProfiles';
const GATEWAYS_TABLE = process.env.GATEWAYS_TABLE || 'SouPrivacyGateways';
const SITES_TABLE = process.env.SITES_TABLE || 'SouPrivacySites';
const ANALYTICS_TABLE = process.env.ANALYTICS_TABLE || 'SouPrivacyAnalytics';
const MEDIA_BUCKET = process.env.MEDIA_BUCKET || '';
const USER_POOL_ID = process.env.COGNITO_USER_POOL_ID || '';
const CLIENT_ID = process.env.COGNITO_CLIENT_ID || '';
const SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || 'valdickalves19@gmail.com').toLowerCase();

const WIINPAY_API_URL = 'https://api-v2.wiinpay.com.br/payment/create';
const SYNCPAY_BASE = 'https://api.syncpayments.com.br/api/partner/v1';
const XYRONPAY_BASE = 'https://api.xyronbot.com.br/v1';
const GATEWAY_TIMEOUT_MS = 7000;
const VERIFY_TIMEOUT_MS = 6000;
const PAID_STATUSES = new Set([
  'paid', 'approved', 'completed', 'pago', 'aprovado',
  'payment.paid', 'pix.paid', 'paid_out', 'charge.paid'
]);
const syncTokenCache = new Map();
const activeCheckCooldown = new Map();
const paidInFlight = new Set();

function setBoundedMap(map, key, val, max = 5000) {
  if (map.size >= max && !map.has(key)) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
  map.set(key, val);
}

async function syncpayToken(clientId, clientSecret) {
  const k = `${clientId}`;
  const c = syncTokenCache.get(k);
  if (c && c.secret === clientSecret && c.exp > Date.now() + 60000) return c.token;
  const r = await fetch(`${SYNCPAY_BASE}/auth-token`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret }),
    signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error(d.error_description || d.message || 'Credenciais SyncPay inválidas.');
  syncTokenCache.set(k, { secret: clientSecret, token: d.access_token, exp: Date.now() + (Number(d.expires_in) || 3600) * 1000 });
  return d.access_token;
}
const DEFAULT_WIINPAY_KEY = 'fab9e3efaccd546d93aac2fca5de02af7fa10ea141310e504f0c63d676d2f4aa';
const FOLDER_WIINPAY_KEYS = {
  katiasoares: '6827a3b285dcc8a24129d999a5c8264c249bc7730177345aa67fad026e148e31'
};
const PLAN_PRICES = { mensal: 25.00, trimestral: 45.00, semestral: 80.00, vip: 59.90, vipblack: 39.90, extra12: 12.00 };

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));
const s3 = new S3Client({ region: REGION });
const memPayments = new Map();
let cachedJwks = null;

function computeWebhookSig(secret, seed) {
  return crypto.createHmac('sha256', String(secret || '')).update(`wp:${seed}`).digest('hex').slice(0, 24);
}

function timingSafeHexEqual(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (!sa || sa.length !== sb.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(sa, 'utf8'), Buffer.from(sb, 'utf8'));
  } catch {
    return false;
  }
}

async function verifySyncPayTransaction(userId, paymentId) {
  if (!userId || userId === 'static' || !paymentId) return false;
  try {
    const g = await ddb.send(new GetCommand({ TableName: GATEWAYS_TABLE, Key: { userId, provider: 'syncpay' } }));
    if (!g.Item?.api_key || !g.Item?.api_secret) return false;
    const token = await syncpayToken(g.Item.api_key, g.Item.api_secret);
    const tr = await fetch(`${SYNCPAY_BASE}/transaction/${encodeURIComponent(paymentId)}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS)
    });
    const td = await tr.json().catch(() => ({}));
    const st = String(td?.data?.status || td?.status || '').trim().toLowerCase();
    return tr.ok && ['completed', 'paid', 'approved', 'paid_out'].includes(st);
  } catch {
    return false;
  }
}

async function verifyXyronPayCharge(userId, paymentId) {
  if (!userId || userId === 'static' || !paymentId) return false;
  try {
    const g = await ddb.send(new GetCommand({ TableName: GATEWAYS_TABLE, Key: { userId, provider: 'xyronpay' } }));
    if (!g.Item?.api_key) return false;
    const tr = await fetch(`${XYRONPAY_BASE}/charges/${encodeURIComponent(paymentId)}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${g.Item.api_key}` },
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS)
    });
    const td = await tr.json().catch(() => ({}));
    const st = String(td?.data?.status || td?.status || '').trim().toLowerCase();
    return tr.ok && ['paid', 'completed', 'approved'].includes(st);
  } catch {
    return false;
  }
}

async function recordPixPaid({ paymentId, gen, alreadyPaid = false, fallbackProvider = 'wiinpay' }) {
  const existing = memPayments.get(paymentId) || {};
  setBoundedMap(memPayments, paymentId, { ...existing, status: 'paid' });
  if (alreadyPaid || paidInFlight.has(paymentId)) return;

  paidInFlight.add(paymentId);
  try {
    const now = new Date().toISOString();
    await ddb.send(new PutCommand({
      TableName: ANALYTICS_TABLE,
      Item: {
        userId: gen?.userId || 'static',
        createdAtId: `${now}#${crypto.randomUUID().slice(0, 8)}`,
        siteId: gen?.siteId || existing.siteId || 'static',
        event_type: 'pix_paid',
        plan_key: gen?.plan_key || existing.plano || null,
        amount: gen?.amount ?? existing.amount ?? 0,
        txId: paymentId,
        gateway_provider: gen?.gateway_provider || existing.gateway_provider || fallbackProvider,
        ...(gen?.delivery_method ? { delivery_method: gen.delivery_method } : {}),
        ...(gen?.customer_contact ? { customer_contact: gen.customer_contact } : {}),
        created_at: now
      }
    }));
  } finally {
    paidInFlight.delete(paymentId);
  }
}

function json(statusCode, data) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Cache-Control': 'no-store'
    },
    body: JSON.stringify(data)
  };
}

function b64urlDecode(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

async function verifyCognitoJwt(authHeader) {
  const token = String(authHeader || '').replace(/^Bearer\s+/i, '').trim();
  if (!token || !USER_POOL_ID) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const header = JSON.parse(b64urlDecode(parts[0]).toString('utf8'));
  const payload = JSON.parse(b64urlDecode(parts[1]).toString('utf8'));
  if (!payload.sub || !payload.exp || Date.now() / 1000 > payload.exp) return null;

  if (!cachedJwks) {
    const jwksUrl = `https://cognito-idp.${REGION}.amazonaws.com/${USER_POOL_ID}/.well-known/jwks.json`;
    const r = await fetch(jwksUrl);
    if (!r.ok) return null;
    cachedJwks = await r.json();
  }

  const jwk = (cachedJwks.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) return null;

  const pubKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const valid = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${parts[0]}.${parts[1]}`),
    pubKey,
    b64urlDecode(parts[2])
  );
  return valid ? payload : null;
}

async function ensureProfile(jwt) {
  const userId = jwt.sub;
  const email = String(jwt.email || '').toLowerCase();
  const existing = await ddb.send(new GetCommand({ TableName: PROFILES_TABLE, Key: { userId } }));
  if (existing.Item) return existing.Item;

  const isAdmin = email && email === SUPER_ADMIN_EMAIL;
  const item = {
    userId,
    email,
    full_name: jwt.name || email.split('@')[0] || 'Usuário',
    role: isAdmin ? 'admin' : 'user',
    status: isAdmin ? 'approved' : 'pending',
    created_at: new Date().toISOString()
  };
  await ddb.send(new PutCommand({ TableName: PROFILES_TABLE, Item: item }));
  return item;
}

export async function handler(event) {
  const method = event.requestContext?.http?.method || event.httpMethod || 'GET';
  const path = (event.rawPath || event.path || '').replace(/^\/+/, '/');
  const query = event.queryStringParameters || {};
  const headers = event.headers || {};

  if (method === 'OPTIONS') return json(204, {});

  let body = {};
  if (event.body) {
    try {
      const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
      body = JSON.parse(raw);
    } catch {}
  }

  try {
    if (path === '/api/luara-pix') return handleLuaraPix({ method, body, query }, json);

    // 1. Config pública
    if (path === '/api/config' && method === 'GET') {
      return json(200, {
        configured: Boolean(USER_POOL_ID && CLIENT_ID),
        provider: 'aws',
        region: REGION,
        cognitoUserPoolId: USER_POOL_ID,
        cognitoClientId: CLIENT_ID
      });
    }

    // 2. Site público por slug
    if (path === '/api/site' && method === 'GET') {
      const slug = String(query.slug || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
      if (!slug) return json(400, { error: 'Slug inválido.' });
      const res = await ddb.send(new QueryCommand({
        TableName: SITES_TABLE,
        IndexName: 'SlugIndex',
        KeyConditionExpression: 'slug = :s',
        ExpressionAttributeValues: { ':s': slug },
        Limit: 1
      }));
      const site = res.Items?.[0];
      if (!site || site.is_published === false) return json(404, { error: 'Site não encontrado.' });
      return json(200, { id: site.siteId, user_id: site.userId, slug: site.slug, config: site.config });
    }

    // 3. Analytics público (pageview / click)
    if (path === '/api/track' && method === 'POST') {
      const eventType = String(body.event_type || '');
      if (!['pageview', 'click'].includes(eventType)) return json(400, { error: 'Evento inválido.' });
      let siteId = body.site_id || null;
      let userId = body.user_id || null;
      if ((!siteId || !userId) && body.slug) {
        const res = await ddb.send(new QueryCommand({
          TableName: SITES_TABLE,
          IndexName: 'SlugIndex',
          KeyConditionExpression: 'slug = :s',
          ExpressionAttributeValues: { ':s': String(body.slug).toLowerCase() },
          Limit: 1
        }));
        if (res.Items?.[0]) {
          siteId = res.Items[0].siteId;
          userId = res.Items[0].userId;
        }
      }
      if (siteId && userId) {
        const now = new Date().toISOString();
        await ddb.send(new PutCommand({
          TableName: ANALYTICS_TABLE,
          Item: {
            userId,
            createdAtId: `${now}#${crypto.randomUUID().slice(0, 8)}`,
            siteId,
            event_type: eventType,
            plan_key: body.plan_key || null,
            amount: body.amount ? Number(body.amount) : null,
            created_at: now
          }
        }));
      }
      return json(200, { ok: true });
    }

    // 4. Criar PIX (Multi-gateway com ordem de cobrança e fallback automático)
    if (path === '/api/pix' && method === 'POST') {
      const planoKey = String(body.plano || '').trim();
      const slug = String(body.slug || '').trim().toLowerCase();
      const deliveryMethod = ['whatsapp', 'email', 'site'].includes(String(body.delivery_method || '').toLowerCase())
        ? String(body.delivery_method).toLowerCase()
        : '';
      const customerContact = String(body.contact || '').trim().slice(0, 140);
      const envKeyName = slug ? `WIINPAY_KEY_${slug.toUpperCase().replace(/[^A-Z0-9]/g, '_')}` : '';
      const folderApiKey = (envKeyName && process.env[envKeyName]) ||
        (Object.prototype.hasOwnProperty.call(FOLDER_WIINPAY_KEYS, slug) ? FOLDER_WIINPAY_KEYS[slug] : '');
      let siteId = body.site_id || null;
      let userId = null;
      let amount = Object.prototype.hasOwnProperty.call(PLAN_PRICES, planoKey)
        ? PLAN_PRICES[planoKey]
        : Number(body.amount || body.value || 0);

      let candidates = [];

      if (slug || siteId) {
        let site = null;
        if (siteId) {
          const r = await ddb.send(new GetCommand({ TableName: SITES_TABLE, Key: { siteId } }));
          site = r.Item;
        } else {
          const r = await ddb.send(new QueryCommand({
            TableName: SITES_TABLE,
            IndexName: 'SlugIndex',
            KeyConditionExpression: 'slug = :s',
            ExpressionAttributeValues: { ':s': slug },
            Limit: 1
          }));
          site = r.Items?.[0];
        }
        if (site) {
          siteId = site.siteId;
          userId = site.userId;
          if (planoKey === 'extra12') {
            if (site.config?.postPaymentMode === 'custom') {
              const customExtra = Number(site.config?.postPayment?.extraAmount);
              amount = Number.isFinite(customExtra) && customExtra >= 3 ? customExtra : 12.00;
            } else {
              amount = 12.00;
            }
          } else if (planoKey && site.config?.plans?.[planoKey]?.price) {
            amount = Number(site.config.plans[planoKey].price);
          }

          if (!folderApiKey) {
            const gwRes = await ddb.send(new QueryCommand({
              TableName: GATEWAYS_TABLE,
              KeyConditionExpression: 'userId = :u',
              ExpressionAttributeValues: { ':u': userId }
            }));
            const userGateways = (gwRes.Items || [])
              .filter((g) => g.api_key && String(g.api_key).trim() && (g.provider !== 'syncpay' || (g.api_secret && String(g.api_secret).trim())))
              .sort((a, b) => Number(a.priority || 99) - Number(b.priority || 99));

            if (userGateways.length > 0) {
              candidates = userGateways.filter((g) => {
                if (g.is_active === false) return false;
                if (g.scope_mode === 'selected') {
                  const ids = Array.isArray(g.site_ids) ? g.site_ids : [];
                  return siteId ? ids.includes(siteId) : false;
                }
                return true;
              });
              if (candidates.length === 0) {
                return json(400, { error: 'Nenhum gateway PIX ativo para este link.' });
              }
            }
          }
        }
      }

      if (candidates.length === 0) {
        candidates = [{
          provider: 'wiinpay',
          api_key: folderApiKey || process.env.WIINPAY_API_KEY || DEFAULT_WIINPAY_KEY
        }];
      }

      if (!Number.isFinite(amount) || amount < 3) {
        return json(400, { error: 'Valor inválido (mínimo R$ 3,00).' });
      }

      const host = headers.host || headers.Host || '';
      const baseWebhookUrl = host ? `https://${host}/api/webhook` : undefined;

      let chosenProvider = null;
      let chosenWebhookSig = '';
      let wpData = null;
      let lastErrStatus = 502;
      let lastErrMsg = 'Erro ao gerar PIX no gateway.';

      for (const gw of candidates) {
        const provider = String(gw.provider || 'wiinpay').toLowerCase();

        if (provider === 'syncpay') {
          try {
            const token = await syncpayToken(gw.api_key, gw.api_secret);
            const cpfDigits = String(body.cpf || '').replace(/\D/g, '');
            const spRes = await fetch(`${SYNCPAY_BASE}/cash-in`, {
              method: 'POST',
              headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                amount: Number(amount.toFixed(2)),
                description: String(body.description || 'Assinatura Exclusiva').slice(0, 200),
                ...(baseWebhookUrl ? { webhook_url: baseWebhookUrl } : {}),
                client: {
                  name: String(body.name || 'Assinante Privacy').slice(0, 100),
                  email: String(body.email || 'assinante@souprivacy.com').slice(0, 120),
                  ...(cpfDigits.length === 11 ? { document: cpfDigits } : {})
                }
              }),
              signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS)
            });
            const sp = await spRes.json().catch(() => ({}));
            if (spRes.ok && sp?.pix_code && sp?.identifier) {
              chosenProvider = provider;
              wpData = { data: { paymentId: sp.identifier, qr_code: sp.pix_code } };
              break;
            }
            lastErrStatus = spRes.status || 502;
            lastErrMsg = sp?.message || sp?.error_description || 'Erro ao gerar PIX na SyncPay.';
          } catch (e) {
            lastErrStatus = 502;
            lastErrMsg = e.message || 'Erro ao gerar PIX na SyncPay.';
          }
          continue;
        }
        if (provider === 'sandbox') {
          const delaySec = Math.max(1, Math.min(120, Number(gw.api_key) || 3));
          const testId = `test_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
          const amtStr = amount.toFixed(2);
          const fakePix = `00020126580014BR.GOV.BCB.PIX0136souprivacy-teste-${testId}520400005303986540${amtStr.length}${amtStr}5802BR5916SOUPRIVACY TESTE6009SAO PAULO62070503***6304TEST`;
          chosenProvider = 'sandbox';
          wpData = { data: { paymentId: testId, qr_code: fakePix, approve_at_ms: Date.now() + delaySec * 1000, auto_approve_seconds: delaySec } };
          break;
        }
        if (provider === 'xyronpay') {
          try {
            const cpfDigits = String(body.cpf || '').replace(/\D/g, '');
            const custName = String(body.name || 'Assinante Privacy').trim().slice(0, 80);
            const refId = String(body.external_id || `sub_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`).slice(0, 64);
            const xpRes = await fetch(`${XYRONPAY_BASE}/charges`, {
              method: 'POST',
              headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                Authorization: `Bearer ${gw.api_key}`,
                'Idempotency-Key': refId
              },
              body: JSON.stringify({
                amount: Math.round(amount * 100),
                description: String(body.description || 'Assinatura Exclusiva').slice(0, 140),
                reference_id: refId,
                customer: {
                  name: custName.length >= 2 ? custName : 'Assinante Privacy',
                  email: String(body.email || 'assinante@souprivacy.com').slice(0, 120),
                  ...(cpfDigits.length === 11 ? { document: cpfDigits } : {})
                },
                metadata: {
                  plano: String(planoKey || '').slice(0, 500),
                  slug: String(slug || '').slice(0, 500)
                }
              }),
              signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS)
            });
            const xp = await xpRes.json().catch(() => ({}));
            if (xpRes.ok && xp?.id && xp?.pix?.copy_paste) {
              chosenProvider = provider;
              wpData = { data: { paymentId: xp.id, qr_code: xp.pix.copy_paste } };
              break;
            }
            lastErrStatus = xpRes.status || 502;
            lastErrMsg = xp?.error?.message || xp?.message || 'Erro ao gerar PIX na XyronPay.';
          } catch (e) {
            lastErrStatus = 502;
            lastErrMsg = e.message || 'Erro ao gerar PIX na XyronPay.';
          }
          continue;
        }
        if (provider !== 'wiinpay') continue;

        try {
          const extId = String(body.external_id || `sub_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`);
          const wpSig = computeWebhookSig(process.env.WEBHOOK_SECRET || gw.api_key, extId);
          const wpWebhookUrl = baseWebhookUrl ? `${baseWebhookUrl}/${wpSig}` : undefined;
          const wpRes = await fetch(WIINPAY_API_URL, {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({
              api_key: gw.api_key,
              value: Number(amount.toFixed(2)),
              name: String(body.name || 'Assinante Privacy').slice(0, 100),
              email: String(body.email || 'assinante@souprivacy.com').slice(0, 120),
              description: String(body.description || 'Assinatura Exclusiva').slice(0, 200),
              ...(wpWebhookUrl ? { webhook_url: wpWebhookUrl } : {}),
              metadata: { external_id: extId, plano: planoKey, slug, provider }
            }),
            signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS)
          });

          const parsed = await wpRes.json().catch(() => ({}));
          if (wpRes.ok && parsed?.data?.qr_code) {
            chosenProvider = provider;
            chosenWebhookSig = wpSig;
            wpData = parsed;
            break;
          }
          lastErrStatus = wpRes.status || 502;
          lastErrMsg = parsed?.error?.message || parsed?.message || 'Erro ao gerar PIX na WiinPay.';
        } catch (e) {
          lastErrStatus = 502;
          lastErrMsg = e.message || 'Erro ao gerar PIX na WiinPay.';
        }
      }

      if (!wpData || !chosenProvider) {
        return json(lastErrStatus, { error: lastErrMsg });
      }

      const paymentId = String(wpData.data.paymentId || body.external_id || `wp_${Date.now()}`);
      const approveAtMs = chosenProvider === 'sandbox' ? Number(wpData.data.approve_at_ms || (Date.now() + 3000)) : null;
      const persistUserId = userId || 'static';
      const persistSiteId = siteId || slug || 'static';

      setBoundedMap(memPayments, paymentId, {
        status: 'pending',
        amount,
        siteId: persistSiteId,
        userId: persistUserId,
        plano: planoKey,
        gateway_provider: chosenProvider,
        ...(chosenWebhookSig ? { webhook_sig: chosenWebhookSig } : {}),
        ...(approveAtMs ? { approve_at_ms: approveAtMs } : {})
      });

      const now = new Date().toISOString();
      await ddb.send(new PutCommand({
        TableName: ANALYTICS_TABLE,
        Item: {
          userId: persistUserId,
          createdAtId: `${now}#${crypto.randomUUID().slice(0, 8)}`,
          siteId: persistSiteId,
          event_type: 'pix_generated',
          plan_key: planoKey || null,
          amount,
          txId: paymentId,
          gateway_provider: chosenProvider,
          ...(chosenWebhookSig ? { webhook_sig: chosenWebhookSig } : {}),
          ...(deliveryMethod ? { delivery_method: deliveryMethod } : {}),
          ...(customerContact ? { customer_contact: customerContact } : {}),
          ...(approveAtMs ? { approve_at_ms: approveAtMs } : {}),
          created_at: now
        }
      }));

      return json(200, {
        transaction_id: paymentId,
        paymentId,
        gateway_provider: chosenProvider,
        pix_copia_cola: wpData.data.qr_code,
        qr_code: wpData.data.qr_code,
        status: 'pending'
      });
    }

    // 5. Webhook PIX (WiinPay / SyncPay / XyronPay)
    if ((path === '/api/webhook' || path.startsWith('/api/webhook/')) && method === 'POST') {
      const pathParts = path.startsWith('/api/webhook/')
        ? path.slice('/api/webhook/'.length).split('/').filter(Boolean).map((s) => {
            try { return decodeURIComponent(s); } catch { return s; }
          })
        : [];
      const pathSig = String(pathParts[0] || query.wp_sig || '').trim();
      const pathExt = String(pathParts[1] || query.ext || '').trim();
      const paymentId = String(
        body.data?.object?.id ||
        body.data?.identifier ||
        body.identifier ||
        body.paymentId ||
        body.payment_id ||
        body.data?.paymentId ||
        body.data?.id ||
        body.id ||
        ''
      ).trim();
      const statusCandidates = [
        body.data?.object?.status,
        body.data?.status,
        body.status,
        body.type,
        body.event
      ].map((v) => String(v || '').trim().toLowerCase()).filter(Boolean);
      const isPaid = body.paid === true || statusCandidates.some((s) => PAID_STATUSES.has(s));

      if (paymentId && isPaid) {
        const q = await ddb.send(new QueryCommand({
          TableName: ANALYTICS_TABLE,
          IndexName: 'TxIndex',
          KeyConditionExpression: 'txId = :tx',
          ExpressionAttributeValues: { ':tx': paymentId }
        }));
        const events = q.Items || [];
        const alreadyPaid = events.some((e) => e.event_type === 'pix_paid');
        const gen = events.find((e) => e.event_type === 'pix_generated');

        let confirmed = false;
        if (alreadyPaid) {
          confirmed = true;
        } else if (gen?.gateway_provider === 'syncpay') {
          confirmed = await verifySyncPayTransaction(gen.userId, paymentId);
        } else if (gen?.gateway_provider === 'xyronpay') {
          confirmed = await verifyXyronPayCharge(gen.userId, paymentId);
        } else if (gen?.gateway_provider === 'sandbox') {
          confirmed = false;
        } else if (gen) {
          // WiinPay: exige assinatura por transação quando emitida na criação do PIX
          if (gen.webhook_sig) {
            confirmed = timingSafeHexEqual(pathSig, gen.webhook_sig);
          } else {
            confirmed = true;
          }
        } else if (pathSig) {
          // Fallback para cobranças WiinPay de pasta estática criadas na borda (ex: /katiasoares)
          const extSeed = pathExt || String(body.metadata?.external_id || body.data?.metadata?.external_id || '').trim();
          const candidateSecrets = [
            process.env.WEBHOOK_SECRET,
            process.env.WIINPAY_KEY_KATIASOARES,
            FOLDER_WIINPAY_KEYS.katiasoares,
            process.env.WIINPAY_API_KEY,
            DEFAULT_WIINPAY_KEY
          ].filter(Boolean);
          if (extSeed) {
            confirmed = candidateSecrets.some((sec) => timingSafeHexEqual(pathSig, computeWebhookSig(sec, extSeed)));
          } else {
            confirmed = candidateSecrets.some((sec) => timingSafeHexEqual(pathSig, computeWebhookSig(sec, 'edge')));
          }
        }

        if (confirmed) {
          await recordPixPaid({ paymentId, gen, alreadyPaid, fallbackProvider: 'wiinpay' });
        }
      }
      return json(200, { received: true });
    }

    // 6. Check PIX status (com consulta ativa de fallback para SyncPay / XyronPay)
    if (path === '/api/check-pix' && method === 'GET') {
      const id = String(query.id || '').trim();
      if (!id) return json(400, { error: 'Missing id' });
      const mem = memPayments.get(id);
      if (mem?.status === 'paid') return json(200, { transaction_id: id, status: 'paid' });

      const q = await ddb.send(new QueryCommand({
        TableName: ANALYTICS_TABLE,
        IndexName: 'TxIndex',
        KeyConditionExpression: 'txId = :tx',
        ExpressionAttributeValues: { ':tx': id }
      }));
      const events = q.Items || [];
      let isPaid = events.some((e) => e.event_type === 'pix_paid');

      if (isPaid) {
        setBoundedMap(memPayments, id, { ...(mem || {}), status: 'paid' });
        return json(200, { transaction_id: id, status: 'paid' });
      }

      const gen = events.find((e) => e.event_type === 'pix_generated');

      if (id.startsWith('test_') || gen?.gateway_provider === 'sandbox') {
        const dueAt = Number(gen?.approve_at_ms || mem?.approve_at_ms || 0);
        if (dueAt > 0 && Date.now() >= dueAt) {
          isPaid = true;
          await recordPixPaid({ paymentId: id, gen, alreadyPaid: false, fallbackProvider: 'sandbox' });
        }
      } else if (gen && (gen.gateway_provider === 'syncpay' || gen.gateway_provider === 'xyronpay')) {
        const force = String(query.force || '') === '1';
        const lastCheck = activeCheckCooldown.get(id) || 0;
        if (force || Date.now() - lastCheck >= 4000) {
          setBoundedMap(activeCheckCooldown, id, Date.now());
          const verified = gen.gateway_provider === 'syncpay'
            ? await verifySyncPayTransaction(gen.userId, id)
            : await verifyXyronPayCharge(gen.userId, id);
          if (verified) {
            isPaid = true;
            await recordPixPaid({ paymentId: id, gen, alreadyPaid: false, fallbackProvider: gen.gateway_provider });
          }
        }
      }

      return json(200, { transaction_id: id, status: isPaid ? 'paid' : 'pending' });
    }

    // ---------- Rotas Autenticadas (Cognito JWT) ----------
    const jwt = await verifyCognitoJwt(headers.authorization || headers.Authorization);
    if (!jwt) return json(401, { error: 'Não autenticado.' });

    const profile = await ensureProfile(jwt);

    if (path === '/api/my/profile' && method === 'GET') {
      return json(200, { profile });
    }

    if (profile.status !== 'approved') {
      return json(403, { error: 'Usuário aguardando aprovação.', profile });
    }

    // Meus Sites
    if (path === '/api/my/sites' && method === 'GET') {
      const r = await ddb.send(new QueryCommand({
        TableName: SITES_TABLE,
        IndexName: 'UserIndex',
        KeyConditionExpression: 'userId = :u',
        ExpressionAttributeValues: { ':u': profile.userId }
      }));
      const items = (r.Items || []).map((s) => ({
        id: s.siteId,
        user_id: s.userId,
        slug: s.slug,
        config: s.config,
        is_published: s.is_published,
        created_at: s.created_at,
        updated_at: s.updated_at
      }));
      return json(200, { sites: items });
    }

    if (path === '/api/my/sites' && method === 'POST') {
      const slug = String(body.slug || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
      if (!slug) return json(400, { error: 'Slug inválido.' });

      // Verifica colisão de slug
      const slugCheck = await ddb.send(new QueryCommand({
        TableName: SITES_TABLE,
        IndexName: 'SlugIndex',
        KeyConditionExpression: 'slug = :s',
        ExpressionAttributeValues: { ':s': slug },
        Limit: 1
      }));
      const conflict = slugCheck.Items?.[0];
      if (conflict && conflict.siteId !== body.id) {
        return json(409, { error: 'Este link já está em uso por outro modelo.' });
      }

      const siteId = body.id || crypto.randomUUID();
      const now = new Date().toISOString();
      const item = {
        siteId,
        userId: profile.userId,
        slug,
        config: body.config || {},
        is_published: body.is_published !== false,
        created_at: body.created_at || now,
        updated_at: now
      };
      await ddb.send(new PutCommand({ TableName: SITES_TABLE, Item: item }));
      return json(200, { site: { id: item.siteId, user_id: item.userId, ...item } });
    }

    if ((path === '/api/my/sites' || path.startsWith('/api/my/sites/')) && method === 'DELETE') {
      const pathId = path.startsWith('/api/my/sites/') ? decodeURIComponent(path.slice('/api/my/sites/'.length)).trim() : '';
      const siteId = String(pathId || query.id || body.id || '').trim();
      if (!siteId) return json(400, { error: 'ID do link obrigatório.' });

      const existing = await ddb.send(new GetCommand({ TableName: SITES_TABLE, Key: { siteId } }));
      const site = existing.Item;
      if (!site) return json(404, { error: 'Link não encontrado.' });

      const isSuperAdmin = profile.role === 'super_admin';
      if (site.userId !== profile.userId && !isSuperAdmin) {
        return json(403, { error: 'Sem permissão para excluir este link.' });
      }

      await ddb.send(new DeleteCommand({ TableName: SITES_TABLE, Key: { siteId } }));

      // Remove referência do link excluído nos gateways do dono (scope_mode === 'selected')
      try {
        const gwRes = await ddb.send(new QueryCommand({
          TableName: GATEWAYS_TABLE,
          KeyConditionExpression: 'userId = :u',
          ExpressionAttributeValues: { ':u': site.userId }
        }));
        for (const g of (gwRes.Items || [])) {
          if (Array.isArray(g.site_ids) && g.site_ids.includes(siteId)) {
            await ddb.send(new PutCommand({
              TableName: GATEWAYS_TABLE,
              Item: { ...g, site_ids: g.site_ids.filter((id) => id !== siteId), updated_at: new Date().toISOString() }
            }));
          }
        }
      } catch (_) {}

      return json(200, { ok: true, deleted: siteId });
    }

    // Meus Gateways (Multi-gateway com ordem de cobrança, pausa e roteamento por link)
    if (path === '/api/my/gateway' && method === 'GET') {
      const r = await ddb.send(new QueryCommand({
        TableName: GATEWAYS_TABLE,
        KeyConditionExpression: 'userId = :u',
        ExpressionAttributeValues: { ':u': profile.userId }
      }));
      const gateways = (r.Items || [])
        .map((g, idx) => ({
          provider: g.provider,
          api_key: g.api_key || '',
          has_secret: Boolean(g.api_secret),
          is_active: g.is_active !== false,
          priority: Number.isFinite(Number(g.priority)) ? Number(g.priority) : idx + 1,
          scope_mode: g.scope_mode === 'selected' ? 'selected' : 'all',
          site_ids: Array.isArray(g.site_ids) ? g.site_ids : [],
          updated_at: g.updated_at || null
        }))
        .sort((a, b) => a.priority - b.priority);
      const wiinpay = gateways.find((g) => g.provider === 'wiinpay');
      return json(200, {
        api_key: wiinpay?.api_key || '',
        gateways
      });
    }

    if (path === '/api/my/gateway' && method === 'POST') {
      const ALLOWED_PROVIDERS = ['wiinpay', 'syncpay', 'xyronpay', 'sandbox'];

      if (body.action === 'reorder' && Array.isArray(body.order)) {
        const order = body.order.map((p) => String(p || '').trim().toLowerCase()).filter((p) => ALLOWED_PROVIDERS.includes(p));
        const existingRes = await ddb.send(new QueryCommand({
          TableName: GATEWAYS_TABLE,
          KeyConditionExpression: 'userId = :u',
          ExpressionAttributeValues: { ':u': profile.userId }
        }));
        const byProvider = Object.fromEntries((existingRes.Items || []).map((i) => [i.provider, i]));
        const now = new Date().toISOString();
        for (let i = 0; i < order.length; i++) {
          const prov = order[i];
          const cur = byProvider[prov];
          if (!cur) continue;
          await ddb.send(new PutCommand({
            TableName: GATEWAYS_TABLE,
            Item: { ...cur, priority: i + 1, updated_at: now }
          }));
        }
        return json(200, { ok: true });
      }

      const provider = String(body.provider || 'wiinpay').trim().toLowerCase();
      if (!ALLOWED_PROVIDERS.includes(provider)) {
        return json(400, { error: 'Gateway não suportado no momento.' });
      }

      const existing = await ddb.send(new GetCommand({
        TableName: GATEWAYS_TABLE,
        Key: { userId: profile.userId, provider }
      }));
      const prev = existing.Item || {};
      const isActive = body.is_active !== undefined ? Boolean(body.is_active) : (prev.is_active !== false);
      const rawKey = body.api_key !== undefined ? String(body.api_key || '').trim() : String(prev.api_key || '').trim();
      const apiKey = provider === 'sandbox' ? String(Math.max(1, Math.min(120, Number(rawKey) || 3))) : rawKey;
      if (!apiKey) return json(400, { error: provider === 'syncpay' ? 'Client ID obrigatório.' : 'API Key obrigatória.' });
      const apiSecret = provider === 'syncpay'
        ? (body.api_secret ? String(body.api_secret).trim() : String(prev.api_secret || '').trim())
        : '';

      const keyChanged = body.api_key !== undefined && apiKey !== String(prev.api_key || '').trim();
      const secretChanged = provider === 'syncpay' && Boolean(body.api_secret) && apiSecret !== String(prev.api_secret || '').trim();
      const isNewCred = !prev.api_key;

      if (provider === 'syncpay') {
        if (!apiSecret) return json(400, { error: 'Client Secret obrigatório.' });
        if (isActive && (keyChanged || secretChanged || isNewCred)) {
          try { await syncpayToken(apiKey, apiSecret); } catch (e) { return json(400, { error: e.message }); }
        }
      } else if (provider === 'xyronpay' && isActive && (keyChanged || isNewCred)) {
        try {
          const accRes = await fetch(`${XYRONPAY_BASE}/account`, {
            headers: { Accept: 'application/json', Authorization: `Bearer ${apiKey}` },
            signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS)
          });
          if (!accRes.ok) {
            const errBody = await accRes.json().catch(() => ({}));
            return json(400, { error: errBody?.error?.message || errBody?.message || 'Chave XyronPay inválida ou sem acesso.' });
          }
        } catch (e) {
          return json(400, { error: e.message || 'Não foi possível validar a chave na XyronPay.' });
        }
      }

      const priority = Number.isFinite(Number(body.priority)) ? Number(body.priority) : (Number(prev.priority) || 1);
      const scopeMode = body.scope_mode === 'selected' ? 'selected' : (body.scope_mode === 'all' ? 'all' : (prev.scope_mode || 'all'));
      const siteIds = Array.isArray(body.site_ids)
        ? body.site_ids.map((id) => String(id)).filter(Boolean)
        : (Array.isArray(prev.site_ids) ? prev.site_ids : []);

      const item = {
        userId: profile.userId,
        provider,
        api_key: apiKey,
        ...(provider === 'syncpay' ? { api_secret: apiSecret } : {}),
        is_active: isActive,
        priority,
        scope_mode: scopeMode,
        site_ids: siteIds,
        updated_at: new Date().toISOString()
      };
      await ddb.send(new PutCommand({ TableName: GATEWAYS_TABLE, Item: item }));
      const { api_secret: _omit, ...safe } = item;
      return json(200, { ok: true, gateway: { ...safe, has_secret: Boolean(item.api_secret) } });
    }

    // Minhas Métricas
    if (path === '/api/my/metrics' && method === 'GET') {
      const r = await ddb.send(new QueryCommand({
        TableName: ANALYTICS_TABLE,
        KeyConditionExpression: 'userId = :u',
        ExpressionAttributeValues: { ':u': profile.userId },
        ScanIndexForward: false,
        Limit: 500
      }));
      return json(200, { events: r.Items || [] });
    }

    // Upload URL para S3 (Presigned PUT)
    if (path === '/api/my/upload-url' && method === 'POST') {
      if (!MEDIA_BUCKET) return json(500, { error: 'Bucket S3 não configurado.' });
      const ext = String(body.ext || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
      const contentType = String(body.contentType || 'image/jpeg');
      const key = `uploads/${profile.userId}/${Date.now()}_${crypto.randomUUID().slice(0, 6)}.${ext}`;
      const uploadUrl = await getSignedUrl(
        s3,
        new PutObjectCommand({ Bucket: MEDIA_BUCKET, Key: key, ContentType: contentType }),
        { expiresIn: 300 }
      );
      const publicUrl = `https://${MEDIA_BUCKET}.s3.${REGION}.amazonaws.com/${key}`;
      return json(200, { uploadUrl, publicUrl });
    }

    // Super Admin
    if (path === '/api/admin') {
      if (profile.role !== 'admin') return json(403, { error: 'Acesso restrito a administradores.' });

      if (method === 'GET') {
        const [uRes, sRes, aRes] = await Promise.all([
          ddb.send(new ScanCommand({ TableName: PROFILES_TABLE })),
          ddb.send(new ScanCommand({ TableName: SITES_TABLE })),
          ddb.send(new ScanCommand({ TableName: ANALYTICS_TABLE }))
        ]);
        const users = (uRes.Items || []).map((u) => ({ ...u, id: u.userId }));
        const sites = sRes.Items || [];
        const events = aRes.Items || [];
        const metricsByUser = {};
        users.forEach((u) => {
          metricsByUser[u.userId] = { sites: 0, pageviews: 0, clicks: 0, pix_generated: 0, pix_paid: 0, revenue: 0 };
        });
        sites.forEach((s) => {
          if (metricsByUser[s.userId]) metricsByUser[s.userId].sites += 1;
        });
        events.forEach((ev) => {
          const m = metricsByUser[ev.userId];
          if (!m) return;
          if (ev.event_type === 'pageview') m.pageviews += 1;
          else if (ev.event_type === 'click') m.clicks += 1;
          else if (ev.gateway_provider === 'sandbox') return;
          else if (ev.event_type === 'pix_generated') m.pix_generated += 1;
          else if (ev.event_type === 'pix_paid') {
            m.pix_paid += 1;
            m.revenue += Number(ev.amount || 0);
          }
        });
        return json(200, { users, metricsByUser });
      }

      if (method === 'POST') {
        const targetId = String(body.user_id || '').trim();
        const status = String(body.status || '').trim();
        if (!targetId || !['approved', 'rejected', 'pending'].includes(status)) {
          return json(400, { error: 'Parâmetros inválidos.' });
        }
        await ddb.send(new UpdateCommand({
          TableName: PROFILES_TABLE,
          Key: { userId: targetId },
          UpdateExpression: 'SET #st = :s',
          ExpressionAttributeNames: { '#st': 'status' },
          ExpressionAttributeValues: { ':s': status }
        }));
        return json(200, { ok: true });
      }
    }

    return json(404, { error: 'Rota não encontrada.' });
  } catch (err) {
    return json(500, { error: err?.message || 'Erro interno no servidor AWS.' });
  }
}
