// Vercel Serverless Function — Cria pagamento PIX via WiinPay API v2
// Suporta tanto o site padrão (/exclusiivip) quanto sites criados no Admin (por slug/site_id)
import { getSupabaseEnv, sbFetch } from './_supabase.js';
import { forwardToAwsIfSet } from './_awsProxy.js';

const WIINPAY_API_URL = 'https://api-v2.wiinpay.com.br/payment/create';
const DEFAULT_API_KEY = 'fab9e3efaccd546d93aac2fca5de02af7fa10ea141310e504f0c63d676d2f4aa';
const FOLDER_WIINPAY_KEYS = {
  katiasoares: '6827a3b285dcc8a24129d999a5c8264c249bc7730177345aa67fad026e148e31'
};
const PLAN_PRICES = {
  mensal: 25.00,
  trimestral: 45.00,
  semestral: 80.00,
  vip: 59.90,
  vipblack: 39.90,
  extra12: 12.00
};

// Cache em memória (best-effort na instância warm da Vercel)
global.__wiinpayPayments = global.__wiinpayPayments || new Map();

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const planoKey = String(body.plano || '').trim();
    const slug = String(body.slug || '').trim().toLowerCase();
    const envKeyName = slug ? `WIINPAY_KEY_${slug.toUpperCase().replace(/[^A-Z0-9]/g, '_')}` : '';
    const folderApiKey = (envKeyName && process.env[envKeyName]) ||
      (Object.prototype.hasOwnProperty.call(FOLDER_WIINPAY_KEYS, slug) ? FOLDER_WIINPAY_KEYS[slug] : '');

    if (!folderApiKey && (await forwardToAwsIfSet(req, res))) return;

    let apiKey = folderApiKey || process.env.WIINPAY_API_KEY || DEFAULT_API_KEY;
    let siteId = body.site_id || null;
    let userId = null;
    let amount = Object.prototype.hasOwnProperty.call(PLAN_PRICES, planoKey)
      ? PLAN_PRICES[planoKey]
      : Number(body.amount || body.value || 0);

    // Se veio slug (ou site_id) e Supabase está configurado, busca o plano e a API key do dono do site
    const { configured, serviceKey } = getSupabaseEnv();
    if (configured && serviceKey && (slug || siteId)) {
      const filter = siteId
        ? `id=eq.${encodeURIComponent(siteId)}`
        : `slug=eq.${encodeURIComponent(slug)}`;
      const siteRes = await sbFetch(`/rest/v1/sites?${filter}&select=id,user_id,config&limit=1`, { useServiceRole: true });
      const site = siteRes.ok && Array.isArray(siteRes.data) ? siteRes.data[0] : null;
      if (site) {
        siteId = site.id;
        userId = site.user_id;

        // Preço oficial do plano configurado no site
        if (planoKey === 'extra12') {
          const customExtra = Number(site.config?.postPayment?.extraAmount);
          amount = Number.isFinite(customExtra) && customExtra >= 3 ? customExtra : 12.00;
        } else if (planoKey && site.config?.plans?.[planoKey]?.price) {
          amount = Number(site.config.plans[planoKey].price);
        }

        // Só usa a chave global do usuário se a pasta não tiver chave exclusiva
        if (!folderApiKey) {
          const gwRes = await sbFetch(
            `/rest/v1/gateways?user_id=eq.${encodeURIComponent(userId)}&provider=eq.wiinpay&is_active=eq.true&select=api_key&limit=1`,
            { useServiceRole: true }
          );
          if (gwRes.ok && Array.isArray(gwRes.data) && gwRes.data[0]?.api_key) {
            apiKey = gwRes.data[0].api_key;
          }
        }
      }
    }

    if (!Number.isFinite(amount) || amount < 3) {
      return res.status(400).json({ error: 'Valor inválido (mínimo R$ 3,00).' });
    }

    const host = req.headers['x-forwarded-host'] || req.headers.host || '';
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const webhookUrl = body.webhook_url || (host ? `${proto}://${host}/api/webhook` : undefined);

    const payload = {
      api_key: apiKey,
      value: Number(amount.toFixed(2)),
      name: String(body.name || 'Assinante Privacy').slice(0, 100),
      email: String(body.email || 'assinante@souprivacy.com').slice(0, 120),
      description: String(body.description || 'Assinatura Exclusiva').slice(0, 200),
      metadata: {
        external_id: body.external_id || `sub_${Date.now()}`,
        plano: planoKey,
        slug: slug || ''
      }
    };
    if (webhookUrl) payload.webhook_url = webhookUrl;

    const response = await fetch(WIINPAY_API_URL, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.data?.qr_code) {
      const msg = data?.error?.message || data?.message || 'Erro ao gerar PIX na WiinPay.';
      return res.status(response.status || 502).json({ error: msg, details: data });
    }

    const paymentId = String(data.data.paymentId || body.external_id || `wp_${Date.now()}`);
    const qrCode = data.data.qr_code;

    global.__wiinpayPayments.set(paymentId, {
      status: 'pending',
      amount: payload.value,
      siteId,
      userId,
      plano: planoKey,
      createdAt: Date.now()
    });

    // Registra pix_generated no Supabase para métricas em tempo real
    if (configured && serviceKey && siteId && userId) {
      sbFetch('/rest/v1/analytics_events', {
        method: 'POST',
        useServiceRole: true,
        body: {
          site_id: siteId,
          user_id: userId,
          event_type: 'pix_generated',
          plan_key: planoKey || null,
          amount: payload.value,
          tx_id: paymentId
        }
      }).catch(() => {});
    }

    return res.status(200).json({
      transaction_id: paymentId,
      paymentId,
      pix_copia_cola: qrCode,
      qr_code: qrCode,
      status: 'pending',
      message: data.data.message || 'Pagamento gerado com sucesso.'
    });
  } catch (err) {
    return res.status(500).json({ error: 'Erro interno ao processar pagamento PIX.' });
  }
}
