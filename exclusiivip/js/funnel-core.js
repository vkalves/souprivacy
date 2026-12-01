/**
 * FUNNEL CORE — Gabizinha Costa
 * ==========================
 * Configuração compartilhada pelas 3 telas.
 * PIX: WiinPay (/api/pix & /api/check-pix). Sem chave estática, sem fallback manual.
 */

window.FunnelConfig = {
  modelName: 'Gabizinha Costa',
  modelHandle: '@gabizinhacosta',
  storageKey: 'gabizinha_funnel_state',
  whatsappNumber: '55619707015556',
  whatsappLink: 'https://wa.me/55619707015556'
};

// Renderiza o QR Code localmente, a partir do copia-e-cola.
function renderizarQRCode(containerId, texto) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';
  if (!texto) return;

  if (window.QRCode) {
    new QRCode(container, {
      text: texto,
      width: 190,
      height: 190,
      colorDark: '#111111',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
    return;
  }

  // Sem a lib local, avisa em vez de mandar o código PIX para um serviço externo.
  container.innerHTML = '<div style="font-size:12px;color:#ef4444;text-align:center;">' +
    'QR indisponível — use o código copia-e-cola acima.</div>';
}

// Mostra erro quando o gateway não responde.
function mostrarErroPix(statusId) {
  const msg = '❌ Não conseguimos gerar o PIX agora. Confira sua conexão e tente novamente.';
  const el = statusId ? document.getElementById(statusId) : null;
  if (el) {
    el.innerHTML = '<strong>' + msg + '</strong>';
    el.style.color = '#ef4444';
    el.style.display = 'block';
  }
}

// Formata valor em BRL.
function formatBRL(val) {
  return Number(val).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Estado local do funil (só para UX: exit-intent, retomada). Nada de liberação de conteúdo.
function saveFunnelState(key, value) {
  try {
    const sKey = (window.FunnelConfig && window.FunnelConfig.storageKey) || 'funnel_state';
    let state = JSON.parse(localStorage.getItem(sKey) || '{}');
    state[key] = value;
    state.updatedAt = Date.now();
    localStorage.setItem(sKey, JSON.stringify(state));
  } catch (e) {}
}

function getFunnelState(key) {
  try {
    const sKey = (window.FunnelConfig && window.FunnelConfig.storageKey) || 'funnel_state';
    let state = JSON.parse(localStorage.getItem(sKey) || '{}');
    return key ? state[key] : state;
  } catch (e) {
    return null;
  }
}
