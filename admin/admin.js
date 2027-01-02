(function () {
  'use strict';

  let awsCfg = null; // { provider: 'aws', apiBase, region, cognitoClientId, cognitoUserPoolId }
  let isDemoMode = false;
  let idToken = localStorage.getItem('sp_aws_id_token') || '';
  let refreshToken = localStorage.getItem('sp_aws_refresh_token') || '';
  let refreshInFlight = null;
  let reauthPromise = null;
  let profile = null;
  let mySites = [];
  let myEvents = [];
  const GATEWAY_CATALOG = [
    {
      provider: 'wiinpay',
      name: 'WiinPay',
      method: 'PIX',
      description: 'PIX: o dinheiro cai direto na sua conta da WiinPay',
      dashboardUrl: 'https://wiinpay.com.br',
      keyLabel: 'Sua API Key da WiinPay',
      keyPlaceholder: 'Cole aqui sua api_key da WiinPay'
    },
    {
      provider: 'syncpay',
      name: 'SyncPay',
      method: 'PIX',
      description: 'PIX: o dinheiro cai direto na sua conta da SyncPay',
      dashboardUrl: 'https://app.syncpayments.com.br',
      keyLabel: 'Client ID da SyncPay',
      keyPlaceholder: 'Cole aqui seu client_id da SyncPay',
      needsSecret: true,
      secretLabel: 'Client Secret da SyncPay',
      secretPlaceholder: 'Cole aqui seu client_secret da SyncPay'
    },
    {
      provider: 'xyronpay',
      name: 'XyronPay',
      method: 'PIX',
      description: 'PIX: o dinheiro cai direto na sua conta da XyronPay',
      dashboardUrl: 'https://xyronbot.com.br/wallet?aba=api',
      keyLabel: 'Sua chave API da XyronPay',
      keyPlaceholder: 'Cole aqui sua chave xyp_live_... ou xyp_test_...',
      webhookHint: 'Crie uma chave com permissões charges:write e charges:read, e cadastre a URL de webhook abaixo em XyronPay › Wallet › API › Webhooks (evento charge.paid).'
    },
    {
      provider: 'sandbox',
      name: 'Gateway de Teste',
      method: 'Teste',
      description: 'Aprova todo pagamento em 3 segundos, para testar o fluxo',
      dashboardUrl: '',
      keyLabel: 'Tempo para aprovar o PIX (segundos)',
      keyPlaceholder: 'Ex: 3',
      isTest: true,
      defaultKey: '3',
      webhookHint: 'Nenhuma chave real é necessária. Dica: use "Escolher links" para ativar o Gateway de Teste só no link que você quer testar.'
    }
  ];

  let myGateways = [];
  let gwBackendSupportsMulti = true;
  let editingGatewayProvider = null;
  let dashPeriod = 'today';
  let dashHistoryDays = 7;
  let dashCustomStart = '';
  let dashCustomEnd = '';
  let dashSiteFilterVal = 'all';
  let gwModalScope = 'all';
  let currentSiteId = null;
  let editorPosts = [];
  let editorMedia = [];
  let metricsTimer = null;
  let autoRefreshEnabled = true;
  let pendingVerifyEmail = '';
  let hasUnsavedChanges = false;
  let activeView = 'dashboard';
  let phonePreviewMode = 'posts'; // 'posts' | 'media' | 'postpay'

  // Filter states
  let linksStatusFilter = 'all';
  let linksViewMode = 'cards'; // 'cards' | 'list'
  let lastSavedSlug = '';
  let metricsTypeFilter = 'all';
  let adminUsersCache = [];
  let adminMetricsCache = {};
  let adminStatusFilter = 'all';

  const $ = (id) => document.getElementById(id);

  // ---------- Helpers ----------
  function toast(msg, type = 'info') {
    const el = $('adminToast');
    if (!el) return;
    el.className = 'toast' + (type && type !== 'info' ? ` ${type}` : '');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function brl(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function pct(part, total) {
    if (!total || total <= 0) return '0%';
    return `${((part / total) * 100).toFixed(1)}%`;
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function stripEmojis(str) {
    return String(str || '')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function sanitizeSlug(raw) {
    return String(raw || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function csvCell(val) {
    const str = String(val ?? '').replace(/"/g, '""');
    return `"${str}"`;
  }

  // ---------- Theme ----------
  function initTheme() {
    const saved = localStorage.getItem('sp_admin_theme') || 'light';
    applyTheme(saved);
    const toggle = () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      localStorage.setItem('sp_admin_theme', next);
    };
    $('btnThemeToggle')?.addEventListener('click', toggle);
    $('btnMobileTheme')?.addEventListener('click', toggle);
  }

  function applyTheme(theme) {
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    $('themeIconSun')?.classList.toggle('hidden', theme !== 'dark');
    $('themeIconMoon')?.classList.toggle('hidden', theme === 'dark');
  }

  // ---------- Modal ----------
  let modalOnClose = null;

  function openModal({ title, bodyHtml, actions = [], onClose = null }) {
    modalOnClose = typeof onClose === 'function' ? onClose : null;
    $('modalTitle').textContent = title || 'Confirmação';
    $('modalBody').innerHTML = bodyHtml || '';
    const foot = $('modalFoot');
    foot.innerHTML = '';
    actions.forEach((act) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = act.className || 'btn btn-secondary btn-sm';
      btn.textContent = act.label;
      btn.addEventListener('click', () => {
        if (act.onClick) act.onClick();
        if (act.close !== false) closeModal();
      });
      foot.appendChild(btn);
    });
    $('adminModal').classList.remove('hidden');
  }

  function closeModal() {
    $('adminModal')?.classList.add('hidden');
    const cb = modalOnClose;
    modalOnClose = null;
    if (cb) cb();
  }

  function setupModalEvents() {
    $('modalCloseBtn')?.addEventListener('click', closeModal);
    $('adminModal')?.addEventListener('click', (e) => {
      if (e.target === $('adminModal')) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!$('adminModal').classList.contains('hidden')) closeModal();
        if (!$('gatewayConfigModal')?.classList.contains('hidden')) closeGatewayModal();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && activeView === 'builder') {
        e.preventDefault();
        saveSite();
      }
    });
  }

  function defaultSiteConfig() {
    return {
      slug: '',
      displayName: 'Gabizinha Costa',
      handle: '@gabizinhacosta',
      avatarUrl: '/exclusiivip/images/perfil.webp',
      bannerUrl: '/exclusiivip/images/banner.webp',
      bio: 'Bem-vindo, amor, ao meu lado mais safado! Aqui é onde eu fico mais safada, sem vergonha e me exibo da melhor forma para você.',
      keepBioEmojis: true,
      stats: { photos: 327, videos: 197, subscribers: 1339 },
      sectionTitle1: 'Assinaturas',
      sectionTitle2: 'Assinaturas Especiais',
      keepPlanEmojis: true,
      plans: {
        mensal: { label: 'Plano Mensal', price: 25.00, enabled: true },
        trimestral: { label: 'VIP + Chamada de Vídeo', price: 45.00, enabled: true },
        semestral: { label: 'Meu WhatsApp Pessoal', price: 80.00, enabled: true }
      },
      totalPosts: 268,
      totalMedia: 489,
      posts: [
        {
          mediaUrl: '/exclusiivip/images/post-blur.jpg',
          blurMedia: true,
          isVideo: false,
          videoDuration: '0:42',
          dateLabel: '29 de nov.',
          caption: 'Eu no meu dia menos puta kkkk',
          likesCount: 557,
          commentsCount: 23
        },
        {
          mediaUrl: '/exclusiivip/images/post-blur.jpg',
          blurMedia: true,
          isVideo: true,
          videoDuration: '0:42',
          dateLabel: '29 de nov.',
          caption: 'eu adoro ser fudida nessa posição, que delicia prr',
          likesCount: 788,
          commentsCount: 44
        }
      ],
      useDefaultMediaGrid: true,
      mediaGrid: [],
      postPaymentMode: 'default',
      postPayment: {
        title: 'Pagamento confirmado!',
        subtitle: 'Escolha onde deseja receber os conteúdos:',
        buttonText: 'Continuar',
        redirectUrl: 'https://www.souprivacy.com',
        enableExtraStep: true,
        extraAmount: 12.00,
        upsellBadge: 'OFERTA ÚNICA · SÓ AGORA',
        upsellTitle: 'Desbloqueie o Pacote VIP Completo',
        upsellDesc: 'Aproveite agora com desconto exclusivo antes de sair desta página e receba tudo liberado junto com sua assinatura.',
        upsellBenefits: [
          'Envio imediato junto com sua assinatura',
          'Vídeos extras exclusivos e bastidores sem censura',
          'Acesso prioritário vitalício ao pacote bônus'
        ],
        upsellOldPrice: 39.90,
        upsellButtonText: 'LIBERAR OFERTA AGORA',
        upsellTimerMinutes: 5,
        allowSkip: false
      }
    };
  }

  // ---------- AWS Cognito IDP Helper ----------
  async function cognitoCall(action, payload) {
    const endpoint = `https://cognito-idp.${awsCfg.region}.amazonaws.com/`;
    const r = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': `AWSCognitoIdentityProviderService.${action}`
      },
      body: JSON.stringify(payload)
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(data.message || data.__type || 'Erro na autenticação AWS.');
      err.code = String(data.__type || '').replace(/^.*#/, '');
      throw err;
    }
    return data;
  }

  function friendlyAuthError(err, fallback) {
    const raw = String(err?.message || '');
    const code = String(err?.code || '');
    if (code === 'NotAuthorizedException' || /incorrect username or password/i.test(raw)) {
      return 'E-mail ou senha incorretos. Se esqueceu a senha, use "Esqueci minha senha".';
    }
    if (code === 'UserNotFoundException' || /user does not exist/i.test(raw)) {
      return 'Não encontramos uma conta com este e-mail. Use a aba "Criar Conta" para se cadastrar.';
    }
    if (code === 'UserNotConfirmedException' || /user is not confirmed/i.test(raw)) {
      return 'Seu e-mail ainda não foi confirmado. Confirme o código enviado para continuar.';
    }
    if (code === 'CodeMismatchException') return 'Código inválido. Confira o código recebido por e-mail.';
    if (code === 'ExpiredCodeException') return 'O código expirou. Solicite um novo código.';
    if (code === 'InvalidPasswordException') return 'A senha precisa ter pelo menos 6 caracteres.';
    if (code === 'LimitExceededException' || code === 'TooManyRequestsException' || /too many|attempts/i.test(raw)) {
      return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
    }
    if (code === 'TooManyFailedAttemptsException') {
      return 'Muitas tentativas incorretas. Solicite uma nova senha.';
    }
    if (/failed to fetch|networkerror|load failed/i.test(raw)) {
      return 'Falha de conexão. Verifique sua internet e tente novamente.';
    }
    return raw || fallback;
  }

  function persistSessionTokens(newIdToken, newRefreshToken) {
    if (newIdToken) {
      idToken = newIdToken;
      localStorage.setItem('sp_aws_id_token', idToken);
    }
    if (newRefreshToken) {
      refreshToken = newRefreshToken;
      localStorage.setItem('sp_aws_refresh_token', refreshToken);
    }
  }

  function getJwtExpMs(token) {
    try {
      const parts = String(token || '').split('.');
      if (parts.length !== 3) return 0;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const pad = '='.repeat((4 - (b64.length % 4)) % 4);
      const payload = JSON.parse(atob(b64 + pad));
      return Number(payload?.exp || 0) * 1000;
    } catch {
      return 0;
    }
  }

  function isTokenExpiringSoon(token, bufferMs = 5 * 60 * 1000) {
    const expMs = getJwtExpMs(token);
    if (!expMs) return true;
    return Date.now() + bufferMs >= expMs;
  }

  async function refreshIdToken({ force = false } = {}) {
    if (!awsCfg?.cognitoClientId || !refreshToken) return false;
    if (!force && idToken && !isTokenExpiringSoon(idToken)) return true;
    if (refreshInFlight) return refreshInFlight;

    refreshInFlight = (async () => {
      try {
        const res = await cognitoCall('InitiateAuth', {
          AuthFlow: 'REFRESH_TOKEN_AUTH',
          ClientId: awsCfg.cognitoClientId,
          AuthParameters: { REFRESH_TOKEN: refreshToken }
        });
        const newId = res?.AuthenticationResult?.IdToken;
        if (!newId) return false;
        persistSessionTokens(newId, res?.AuthenticationResult?.RefreshToken);
        return true;
      } catch (err) {
        const code = String(err?.code || '');
        if (code === 'NotAuthorizedException' || code === 'InvalidParameterException') {
          refreshToken = '';
          localStorage.removeItem('sp_aws_refresh_token');
        }
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();

    return refreshInFlight;
  }

  function promptInlineReauth() {
    if (reauthPromise) return reauthPromise;
    if (!awsCfg || !profile) return Promise.resolve(false);

    reauthPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        reauthPromise = null;
        resolve(ok);
      };

      const emailVal = String(profile?.email || '').trim();
      openModal({
        title: 'Sessão expirada',
        bodyHtml: `
          <p style="margin-bottom:14px;color:var(--text-muted);font-size:13.5px;line-height:1.45">
            Sua sessão expirou. Confirme sua senha abaixo para continuar sem perder suas alterações.
          </p>
          <form id="reauthForm" style="display:flex;flex-direction:column;gap:10px">
            <div class="form-group">
              <label class="form-label">E-mail</label>
              <input class="form-input" id="reauthEmail" type="email" value="${escapeHtml(emailVal)}" required>
            </div>
            <div class="form-group">
              <label class="form-label">Senha</label>
              <input class="form-input" id="reauthPassword" type="password" placeholder="Digite sua senha" autocomplete="current-password" required>
            </div>
            <div id="reauthError" class="hidden" style="color:var(--red);font-size:12.5px;font-weight:600"></div>
          </form>
        `,
        onClose: () => finish(false),
        actions: [
          {
            label: 'Sair da conta',
            className: 'btn btn-secondary btn-sm',
            onClick: () => {
              finish(false);
              logout();
            }
          },
          {
            label: 'Continuar sessão',
            className: 'btn btn-primary btn-sm',
            close: false,
            onClick: () => {
              const f = $('reauthForm');
              if (f && typeof f.requestSubmit === 'function') {
                f.requestSubmit();
              } else if (f) {
                f.dispatchEvent(new Event('submit', { cancelable: true }));
              }
            }
          }
        ]
      });

      const form = $('reauthForm');
      setTimeout(() => $('reauthPassword')?.focus(), 60);

      form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = ($('reauthEmail')?.value || '').trim().toLowerCase();
        const password = $('reauthPassword')?.value || '';
        const errEl = $('reauthError');
        const submitBtn = $('modalFoot')?.querySelector('.btn-primary');
        if (!email || !password) {
          if (errEl) {
            errEl.textContent = 'Informe seu e-mail e senha.';
            errEl.classList.remove('hidden');
          }
          return;
        }
        if (errEl) errEl.classList.add('hidden');
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Entrando...';
        }
        try {
          const res = await cognitoCall('InitiateAuth', {
            AuthFlow: 'USER_PASSWORD_AUTH',
            ClientId: awsCfg.cognitoClientId,
            AuthParameters: { USERNAME: email, PASSWORD: password }
          });
          const newIdToken = res?.AuthenticationResult?.IdToken;
          const newRefreshToken = res?.AuthenticationResult?.RefreshToken;
          if (!newIdToken) throw new Error('Falha ao renovar a sessão.');
          persistSessionTokens(newIdToken, newRefreshToken);
          toast('Sessão renovada! Continuando...', 'success');
          modalOnClose = null;
          closeModal();
          finish(true);
        } catch (err) {
          if (errEl) {
            errEl.textContent = friendlyAuthError(err, 'Senha incorreta. Tente novamente.');
            errEl.classList.remove('hidden');
          }
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Continuar sessão';
          }
        }
      });
    });

    return reauthPromise;
  }

  async function apiFetch(path, { method = 'GET', body, silentAuth = false } = {}) {
    const base = awsCfg?.apiBase || '';

    if (refreshToken && isTokenExpiringSoon(idToken)) {
      await refreshIdToken();
    }

    const doFetch = async () => {
      const r = await fetch(`${base}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {})
        },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const data = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, data };
    };

    let result = await doFetch();
    if (result.status === 401) {
      const refreshed = await refreshIdToken({ force: true });
      if (refreshed) {
        result = await doFetch();
      } else if (!silentAuth && profile) {
        const reauthed = await promptInlineReauth();
        if (reauthed) {
          result = await doFetch();
        }
      }
    }

    return result;
  }

  // ---------- Auth UI ----------
  let authMode = 'login';

  function setAuthFeedback(msg, isError) {
    const el = $('authFeedback');
    if (!el) return;
    if (!msg) {
      el.classList.add('hidden');
      el.classList.remove('error', 'success');
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden', 'error', 'success');
    el.classList.add(isError ? 'error' : 'success');
  }

  function setAuthMode(mode) {
    authMode = mode;
    $('tabLoginMode').classList.toggle('active', mode === 'login');
    $('tabSignupMode').classList.toggle('active', mode === 'signup');
    $('tabLoginMode').setAttribute('aria-selected', String(mode === 'login'));
    $('tabSignupMode').setAttribute('aria-selected', String(mode === 'signup'));
    $('authNameWrap').classList.toggle('hidden', mode !== 'signup');
    $('btnAuthSubmit').textContent = mode === 'signup' ? 'Criar conta e enviar código' : 'Entrar';
    $('authVerifyWrap').classList.add('hidden');
    $('authResetWrap').classList.add('hidden');
    setAuthFeedback('');
  }

  // ---------- Inicialização ----------
  async function init() {
    initTheme();
    setupModalEvents();

    $('tabLoginMode').addEventListener('click', () => setAuthMode('login'));
    $('tabSignupMode').addEventListener('click', () => setAuthMode('signup'));
    $('authForm').addEventListener('submit', handleAuthSubmit);
    $('authVerifyWrap').addEventListener('submit', handleVerifyCode);
    $('btnResendCode').addEventListener('click', handleResendCode);
    $('btnForgotPassword').addEventListener('click', handleForgotPassword);
    $('authResetWrap').addEventListener('submit', handleResetPassword);
    $('btnCancelReset').addEventListener('click', () => {
      $('authResetWrap').classList.add('hidden');
      setAuthMode('login');
    });
    $('btnToggleAuthPass')?.addEventListener('click', () => {
      const inp = $('authPassword');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });
    $('btnLogout').addEventListener('click', logout);
    $('btnPendingLogout').addEventListener('click', logout);
    $('btnMobileLogout').addEventListener('click', logout);
    $('btnExitDemo')?.addEventListener('click', logout);
    $('btnDemoMode')?.addEventListener('click', bootDemoMode);

    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === '1') {
      bootDemoMode();
      return;
    }

    try {
      const cfgRes = await fetch('/api/config');
      const cfg = await cfgRes.json();
      if (!cfg.configured || cfg.provider !== 'aws') {
        $('setupWarning').classList.remove('hidden');
        $('btnAuthSubmit').disabled = true;
        return;
      }
      awsCfg = cfg;
    } catch (e) {
      $('setupWarning').classList.remove('hidden');
      return;
    }

    if (idToken || refreshToken) {
      await loadProfileAndBoot();
    } else {
      showAuthScreen();
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    if (!awsCfg) return;
    setAuthFeedback('');

    const email = $('authEmail').value.trim().toLowerCase();
    const password = $('authPassword').value;
    const fullName = $('authName').value.trim();
    const btn = $('btnAuthSubmit');
    btn.disabled = true;
    btn.textContent = authMode === 'signup' ? 'Criando conta...' : 'Entrando...';

    try {
      if (authMode === 'signup') {
        await cognitoCall('SignUp', {
          ClientId: awsCfg.cognitoClientId,
          Username: email,
          Password: password,
          UserAttributes: [
            { Name: 'email', Value: email },
            { Name: 'name', Value: fullName || email.split('@')[0] }
          ]
        });
        pendingVerifyEmail = email;
        $('authVerifyWrap').classList.remove('hidden');
        setAuthFeedback(`Enviamos um código de verificação para ${email}. Digite o código abaixo para confirmar.`, false);
      } else {
        const res = await cognitoCall('InitiateAuth', {
          AuthFlow: 'USER_PASSWORD_AUTH',
          ClientId: awsCfg.cognitoClientId,
          AuthParameters: { USERNAME: email, PASSWORD: password }
        });
        const token = res?.AuthenticationResult?.IdToken;
        const rToken = res?.AuthenticationResult?.RefreshToken;
        if (!token) throw new Error('Falha ao obter token de acesso.');
        persistSessionTokens(token, rToken);
        await loadProfileAndBoot();
      }
    } catch (err) {
      const msg = String(err.message || '');
      const code = String(err.code || '');
      if (msg.includes('User is not confirmed') || code === 'UserNotConfirmedException') {
        pendingVerifyEmail = email;
        $('authVerifyWrap').classList.remove('hidden');
        setAuthFeedback('Seu e-mail ainda não foi confirmado. Digite o código enviado ou clique em Reenviar código.', true);
      } else if (code === 'UsernameExistsException' || msg.includes('UsernameExistsException')) {
        setAuthFeedback('Este e-mail já possui cadastro. Faça login na aba Entrar.', true);
      } else {
        setAuthFeedback(friendlyAuthError(err, 'E-mail ou senha inválidos.'), true);
      }
    } finally {
      btn.disabled = false;
      btn.textContent = authMode === 'signup' ? 'Criar conta e enviar código' : 'Entrar';
    }
  }

  async function handleVerifyCode(e) {
    e.preventDefault();
    const email = pendingVerifyEmail || $('authEmail').value.trim().toLowerCase();
    const code = $('authVerifyCode').value.trim();
    if (!email || !code) {
      setAuthFeedback('Informe o código de 6 dígitos enviado ao seu e-mail.', true);
      return;
    }
    const btn = $('btnVerifyCode');
    btn.disabled = true;
    try {
      await cognitoCall('ConfirmSignUp', {
        ClientId: awsCfg.cognitoClientId,
        Username: email,
        ConfirmationCode: code
      });
      $('authVerifyWrap').classList.add('hidden');
      setAuthMode('login');
      setAuthFeedback('E-mail verificado com sucesso! Agora clique em Entrar.', false);
    } catch (err) {
      setAuthFeedback('Código inválido ou expirado: ' + friendlyAuthError(err, 'tente novamente.'), true);
    } finally {
      btn.disabled = false;
    }
  }

  async function handleResendCode() {
    const email = pendingVerifyEmail || $('authEmail').value.trim().toLowerCase();
    if (!email) return;
    try {
      await cognitoCall('ResendConfirmationCode', {
        ClientId: awsCfg.cognitoClientId,
        Username: email
      });
      setAuthFeedback(`Novo código enviado para ${email}!`, false);
    } catch (err) {
      setAuthFeedback('Erro ao reenviar: ' + friendlyAuthError(err, 'tente novamente.'), true);
    }
  }

  async function handleForgotPassword() {
    if (!awsCfg) return;
    const email = $('authEmail').value.trim().toLowerCase();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setAuthFeedback('Informe seu e-mail para receber o código de recuperação.', true);
      $('authEmail').focus();
      return;
    }
    const btn = $('btnForgotPassword');
    btn.disabled = true;
    setAuthFeedback('');
    try {
      await cognitoCall('ForgotPassword', {
        ClientId: awsCfg.cognitoClientId,
        Username: email
      });
      $('authVerifyWrap').classList.add('hidden');
      $('authResetWrap').classList.remove('hidden');
      setAuthFeedback(`Enviamos um código de recuperação para ${email}. Confira também a caixa de spam.`, false);
    } catch (err) {
      setAuthFeedback(friendlyAuthError(err, 'Não foi possível enviar o código de recuperação.'), true);
    } finally {
      btn.disabled = false;
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    if (!awsCfg) return;
    const email = $('authEmail').value.trim().toLowerCase();
    const code = $('authResetCode').value.trim();
    const password = $('authResetPassword').value;
    const confirm = $('authResetConfirm').value;
    if (!email) {
      setAuthFeedback('Informe seu e-mail para redefinir a senha.', true);
      return;
    }
    if (!code) {
      setAuthFeedback('Digite o código recebido por e-mail.', true);
      return;
    }
    if (!password || password.length < 6) {
      setAuthFeedback('A nova senha precisa ter pelo menos 6 caracteres.', true);
      return;
    }
    if (password !== confirm) {
      setAuthFeedback('As senhas não conferem. Digite novamente.', true);
      return;
    }
    const btn = $('btnConfirmReset');
    btn.disabled = true;
    try {
      await cognitoCall('ConfirmForgotPassword', {
        ClientId: awsCfg.cognitoClientId,
        Username: email,
        ConfirmationCode: code,
        Password: password
      });
      $('authResetWrap').classList.add('hidden');
      $('authPassword').value = '';
      setAuthMode('login');
      $('authEmail').value = email;
      setAuthFeedback('Senha redefinida com sucesso! Agora entre com a nova senha.', false);
    } catch (err) {
      setAuthFeedback(friendlyAuthError(err, 'Não foi possível redefinir a senha.'), true);
    } finally {
      btn.disabled = false;
    }
  }

  function logout() {
    localStorage.removeItem('sp_aws_id_token');
    localStorage.removeItem('sp_aws_refresh_token');
    idToken = '';
    refreshToken = '';
    refreshInFlight = null;
    reauthPromise = null;
    profile = null;
    isDemoMode = false;
    $('demoBanner')?.classList.add('hidden');
    if (metricsTimer) {
      clearInterval(metricsTimer);
      metricsTimer = null;
    }
    showAuthScreen();
  }

  function showAuthScreen() {
    $('authScreen').classList.remove('hidden');
    $('pendingScreen').classList.add('hidden');
    $('appShell').classList.add('hidden');
  }

  function updateGreeting() {
    const displayName = String(profile?.full_name || profile?.email?.split('@')[0] || 'Criador').trim();
    const hour = new Date().getHours();
    const saudacao = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
    if ($('dashGreetingKicker')) $('dashGreetingKicker').textContent = saudacao;
    if ($('dashGreeting')) $('dashGreeting').textContent = displayName;
    if ($('dashDateLabel')) {
      const dateStr = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
      $('dashDateLabel').textContent = dateStr.toUpperCase();
    }
  }

  async function loadProfileAndBoot() {
    isDemoMode = false;
    $('demoBanner')?.classList.add('hidden');
    const res = await apiFetch('/api/my/profile', { silentAuth: true });
    if (res.status === 401) {
      logout();
      return;
    }
    profile = res.data?.profile || null;
    if (!profile) {
      showAuthScreen();
      return;
    }

    if (profile.status !== 'approved') {
      $('authScreen').classList.add('hidden');
      $('appShell').classList.add('hidden');
      $('pendingScreen').classList.remove('hidden');
      $('pendingEmail').textContent = profile.email || '';
      if (profile.status === 'rejected') {
        $('pendingBadge').className = 'status-pill rejected';
        $('pendingBadge').textContent = 'Acesso recusado';
        $('pendingTitle').textContent = 'Acesso não autorizado';
        $('pendingDesc').textContent = 'Seu cadastro não foi aprovado pelo administrador.';
      }
      return;
    }

    bootAppShell();
    await Promise.all([loadSites(), loadGateway(), loadMetrics()]);
    if (profile.role === 'admin') await loadAdminPanel();

    startMetricsPolling();
  }

  function bootAppShell() {
    $('authScreen').classList.add('hidden');
    $('pendingScreen').classList.add('hidden');
    $('appShell').classList.remove('hidden');

    $('userName').textContent = profile.full_name || 'Usuário';
    $('userEmail').textContent = profile.email || '';
    const isAdmin = profile.role === 'admin';
    $('userRoleChip')?.classList.toggle('hidden', !isAdmin);
    $('navAdminBtn').classList.toggle('hidden', !isAdmin);
    $('navAdminSectionLabel')?.classList.toggle('hidden', !isAdmin);

    updateGreeting();
    setupNavigation();
    setupDashboardEvents();
    setupLinksEvents();
    setupBuilderEvents();
    setupGatewayEvents();
    setupMetricsEvents();
    setupAdminEvents();
  }

  function startMetricsPolling() {
    if (metricsTimer) clearInterval(metricsTimer);
    metricsTimer = setInterval(() => {
      if (autoRefreshEnabled && !isDemoMode) loadMetrics();
    }, 10000);
  }

  // ---------- Modo Demonstração ----------
  function bootDemoMode() {
    isDemoMode = true;
    profile = {
      id: 'demo-admin',
      userId: 'demo-admin',
      email: 'valdickalves19@gmail.com',
      full_name: 'Valdick Alves',
      role: 'admin',
      status: 'approved'
    };

    const cfg1 = defaultSiteConfig();
    const cfg2 = defaultSiteConfig();
    cfg2.displayName = 'Sofia Morais';
    cfg2.handle = '@sofiamorais';
    cfg2.bio = 'Conteúdo exclusivo todos os dias 🔥 Vem conferir meu lado mais ousado!';
    cfg2.plans.mensal.price = 29.90;
    cfg2.plans.trimestral.price = 59.90;
    cfg2.plans.semestral.price = 99.90;

    mySites = [
      {
        id: 'demo-site-1',
        user_id: 'demo-admin',
        slug: 'gabizinha',
        is_published: true,
        config: cfg1,
        created_at: new Date(Date.now() - 86400000 * 6).toISOString()
      },
      {
        id: 'demo-site-2',
        user_id: 'demo-admin',
        slug: 'sofiamorais',
        is_published: true,
        config: cfg2,
        created_at: new Date(Date.now() - 86400000 * 3).toISOString()
      },
      {
        id: 'demo-site-3',
        user_id: 'demo-admin',
        slug: 'rascunho-vip',
        is_published: false,
        config: Object.assign(defaultSiteConfig(), { displayName: 'Novo Modelo VIP', handle: '@modelovip' }),
        created_at: new Date(Date.now() - 86400000).toISOString()
      }
    ];

    // Generate realistic 7-day demo events
    const now = Date.now();
    const dayMs = 86400000;
    myEvents = [];
    const planPrices = { mensal: 25, trimestral: 45, semestral: 80 };
    const planKeys = ['mensal', 'trimestral', 'semestral'];
    for (let d = 6; d >= 0; d--) {
      const baseTime = now - d * dayMs;
      const viewsCount = 12 + (6 - d) * 3;
      const clicksCount = 5 + Math.floor((6 - d) * 1.5);
      const genCount = 3 + Math.floor((6 - d) * 0.9);
      const paidCount = Math.max(1, Math.floor(genCount * 0.55));
      for (let i = 0; i < viewsCount; i++) {
        myEvents.push({
          siteId: i % 3 === 0 ? 'demo-site-2' : 'demo-site-1',
          event_type: 'pageview',
          created_at: new Date(baseTime - i * 180000).toISOString()
        });
      }
      for (let i = 0; i < clicksCount; i++) {
        const pk = planKeys[i % planKeys.length];
        myEvents.push({
          siteId: i % 3 === 0 ? 'demo-site-2' : 'demo-site-1',
          event_type: 'click',
          plan_key: pk,
          created_at: new Date(baseTime - i * 240000).toISOString()
        });
      }
      for (let i = 0; i < genCount; i++) {
        const pk = planKeys[i % planKeys.length];
        const sid = i % 3 === 0 ? 'demo-site-2' : 'demo-site-1';
        const amt = sid === 'demo-site-2' ? planPrices[pk] + 4.9 : planPrices[pk];
        myEvents.push({
          siteId: sid,
          event_type: 'pix_generated',
          plan_key: pk,
          amount: amt,
          created_at: new Date(baseTime - i * 300000).toISOString()
        });
      }
      for (let i = 0; i < paidCount; i++) {
        const pk = planKeys[i % planKeys.length];
        const sid = i % 3 === 0 ? 'demo-site-2' : 'demo-site-1';
        const amt = sid === 'demo-site-2' ? planPrices[pk] + 4.9 : planPrices[pk];
        myEvents.push({
          siteId: sid,
          event_type: 'pix_paid',
          plan_key: pk,
          amount: amt,
          created_at: new Date(baseTime - i * 350000).toISOString()
        });
      }
    }
    myEvents.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    myGateways = [{
      provider: 'wiinpay',
      api_key: 'wp_demo_live_9f8a7c6b5e4d3c2b1a',
      is_active: true,
      priority: 1,
      scope_mode: 'all',
      site_ids: [],
      updated_at: new Date().toISOString()
    }];

    adminUsersCache = [
      { id: 'demo-admin', full_name: 'Valdick Alves', email: 'valdickalves19@gmail.com', role: 'admin', status: 'approved', created_at: new Date(now - dayMs * 30).toISOString() },
      { id: 'demo-u2', full_name: 'Camila Ferreira', email: 'camila.vip@gmail.com', role: 'user', status: 'approved', created_at: new Date(now - dayMs * 12).toISOString() },
      { id: 'demo-u3', full_name: 'Lucas Mendes', email: 'lucas.mendes@outlook.com', role: 'user', status: 'pending', created_at: new Date(now - dayMs * 1).toISOString() },
      { id: 'demo-u4', full_name: 'Mariana Rocha', email: 'mari.rocha@hotmail.com', role: 'user', status: 'pending', created_at: new Date(now - 3600000 * 4).toISOString() },
      { id: 'demo-u5', full_name: 'Conta Teste Bloqueada', email: 'spam@teste.com', role: 'user', status: 'rejected', created_at: new Date(now - dayMs * 8).toISOString() }
    ];
    adminMetricsCache = {
      'demo-admin': { sites: 3, pageviews: 147, clicks: 63, pix_generated: 38, pix_paid: 21, revenue: 942.50 },
      'demo-u2': { sites: 2, pageviews: 210, clicks: 89, pix_generated: 44, pix_paid: 26, revenue: 1185.00 },
      'demo-u3': { sites: 0, pageviews: 0, clicks: 0, pix_generated: 0, pix_paid: 0, revenue: 0 },
      'demo-u4': { sites: 0, pageviews: 0, clicks: 0, pix_generated: 0, pix_paid: 0, revenue: 0 },
      'demo-u5': { sites: 0, pageviews: 0, clicks: 0, pix_generated: 0, pix_paid: 0, revenue: 0 }
    };

    $('demoBanner')?.classList.remove('hidden');
    bootAppShell();

    renderDashboardSites();
    renderLinksView();
    populateSiteSelectors();
    startNewSite();
    renderMetrics();
    renderGatewaysView();
    renderAdminPanel();

    toast('Modo Demonstração ativo — explore todos os recursos livremente!', 'info');
  }

  // ---------- Navegação ----------
  function setupNavigation() {
    if (setupNavigation._done) {
      rebuildMobileNav();
      return;
    }
    setupNavigation._done = true;

    document.querySelectorAll('#sidebarNav .nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
    rebuildMobileNav();
  }

  function rebuildMobileNav() {
    const sidebarBtns = Array.from(document.querySelectorAll('#sidebarNav .nav-btn'));
    const mobileNav = $('mobileNav');
    if (!mobileNav) return;
    mobileNav.innerHTML = '';
    sidebarBtns.forEach((btn) => {
      if (btn.classList.contains('hidden')) return;
      const clone = btn.cloneNode(true);
      clone.removeAttribute('id');
      clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
      clone.addEventListener('click', () => switchView(btn.dataset.view));
      mobileNav.appendChild(clone);
    });
  }

  function closeBuilderDropdown() {
    $('builderMoreMenu')?.classList.add('hidden');
    $('btnBuilderMore')?.setAttribute('aria-expanded', 'false');
  }

  function switchView(view) {
    closeBuilderDropdown();

    if (view === 'create') {
      const proceed = () => {
        startNewSite();
        activeView = 'builder';
        ['dashboard', 'links', 'builder', 'gateway', 'metrics', 'admin'].forEach((v) => {
          $('view-' + v)?.classList.toggle('hidden', v !== 'builder');
        });
        document.querySelectorAll('.nav-btn[data-view]').forEach((b) => {
          b.classList.toggle('active', b.dataset.view === 'create');
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };

      // If already creating a brand-new link, just show it without losing progress
      if (currentSiteId === null && activeView === 'builder') {
        return;
      }
      if (hasUnsavedChanges && activeView === 'builder' && currentSiteId !== null) {
        openModal({
          title: 'Descartar alterações não salvas?',
          bodyHtml: 'Você tem alterações não salvas neste link. Deseja descartá-las e iniciar a criação de um novo link?',
          actions: [
            { label: 'Continuar editando', className: 'btn btn-secondary btn-sm' },
            { label: 'Criar novo link', className: 'btn btn-primary btn-sm', onClick: proceed }
          ]
        });
        return;
      }
      proceed();
      return;
    }

    activeView = view;
    ['dashboard', 'links', 'builder', 'gateway', 'metrics', 'admin'].forEach((v) => {
      const sec = $('view-' + v);
      if (sec) sec.classList.toggle('hidden', v !== view);
    });

    const navActiveKey = view === 'builder'
      ? (currentSiteId ? 'links' : 'create')
      : view;
    document.querySelectorAll('.nav-btn[data-view]').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === navActiveKey);
    });

    if (view === 'links') renderLinksView();
    if (view === 'gateway') renderGatewaysView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  window.irParaNovoSite = function () {
    switchView('create');
  };

  // ---------- Dashboard Events & Visuals ----------
  function setupDashboardEvents() {
    if (setupDashboardEvents._done) return;
    setupDashboardEvents._done = true;

    $('btnDashToLinks')?.addEventListener('click', () => switchView('links'));
    $('btnDashManageLinks')?.addEventListener('click', () => switchView('links'));
    $('btnDashToMetrics')?.addEventListener('click', () => switchView('metrics'));

    $('dashPeriodBar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.dash2-pill');
      if (!btn) return;
      dashPeriod = btn.dataset.period || 'today';
      document.querySelectorAll('#dashPeriodBar .dash2-pill').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      $('dashCustomRange')?.classList.toggle('hidden', dashPeriod !== 'custom');
      renderNewDashboard();
    });

    $('dashDateStart')?.addEventListener('change', (e) => {
      dashCustomStart = e.target.value;
      renderNewDashboard();
    });
    $('dashDateEnd')?.addEventListener('change', (e) => {
      dashCustomEnd = e.target.value;
      renderNewDashboard();
    });

    $('dashHistoryToggle')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.dash2-seg-btn');
      if (!btn) return;
      dashHistoryDays = Number(btn.dataset.days) === 30 ? 30 : 7;
      document.querySelectorAll('#dashHistoryToggle .dash2-seg-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderDashSalesSpline();
    });

    $('btnDashLiveRefresh')?.addEventListener('click', async () => {
      const btn = $('btnDashLiveRefresh');
      if (btn) btn.style.opacity = '0.6';
      await loadMetrics();
      if (btn) btn.style.opacity = '1';
      toast('Dashboard atualizado!', 'info');
    });
    $('btnGoGatewayAlert')?.addEventListener('click', () => switchView('gateway'));
    $('btnDashGatewayChip')?.addEventListener('click', () => switchView('gateway'));
    $('dashSiteFilter')?.addEventListener('change', (e) => {
      dashSiteFilterVal = e.target.value || 'all';
      renderNewDashboard();
    });
  }

  function filterDashEvents(events) {
    if (dashPeriod === 'all') return events;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    let from = 0;
    let to = Infinity;

    if (dashPeriod === 'today') {
      from = startOfToday;
    } else if (dashPeriod === 'yesterday') {
      from = startOfToday - 86400000;
      to = startOfToday;
    } else if (dashPeriod === '7d') {
      from = startOfToday - 6 * 86400000;
    } else if (dashPeriod === '30d') {
      from = startOfToday - 29 * 86400000;
    } else if (dashPeriod === 'month') {
      from = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    } else if (dashPeriod === 'custom') {
      if (dashCustomStart) from = new Date(dashCustomStart + 'T00:00:00').getTime();
      if (dashCustomEnd) to = new Date(dashCustomEnd + 'T23:59:59.999').getTime();
    }

    return events.filter((ev) => {
      const ts = new Date(ev.created_at).getTime();
      return Number.isFinite(ts) && ts >= from && ts <= to;
    });
  }

  function formatCompactAxis(val) {
    if (val >= 1000) {
      const k = val / 1000;
      return Number.isInteger(k) ? `${k}k` : `${k.toFixed(1).replace('.', ',')}k`;
    }
    return String(Math.round(val));
  }

  function buildSmoothPath(pts, minY = 0, maxY = 9999) {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    const clampY = (y) => Math.max(minY, Math.min(maxY, y));
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] || p2;
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  }

  function renderDashSalesSpline() {
    const stage = $('dashSalesSpline');
    if (!stage) return;

    const daysCount = dashHistoryDays === 30 ? 30 : 7;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const buckets = [];
    for (let i = daysCount - 1; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      buckets.push({ key, label, rev: 0, paid: 0 });
    }
    const byKey = Object.fromEntries(buckets.map((b) => [b.key, b]));

    myEvents.forEach((ev) => {
      if (ev.event_type !== 'pix_paid' || ev.gateway_provider === 'sandbox') return;
      if (dashSiteFilterVal !== 'all' && (ev.siteId || ev.site_id) !== dashSiteFilterVal) return;
      const d = new Date(ev.created_at);
      if (!Number.isFinite(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (byKey[key]) {
        byKey[key].rev += Number(ev.amount || 0);
        byKey[key].paid += 1;
      }
    });

    const totalPeriod = buckets.reduce((a, b) => a + b.rev, 0);
    const avgPeriod = totalPeriod / daysCount;
    let best = buckets[0];
    buckets.forEach((b) => { if (b.rev > best.rev) best = b; });

    if ($('dashHistTotal')) $('dashHistTotal').textContent = brl(totalPeriod);
    if ($('dashHistBest')) $('dashHistBest').textContent = brl(best.rev);
    if ($('dashHistBestDay')) $('dashHistBestDay').textContent = best.rev > 0 ? `· ${best.label}` : '';
    if ($('dashHistAvg')) $('dashHistAvg').textContent = brl(avgPeriod);

    const W = 680;
    const H = 250;
    const padL = 42;
    const padR = 18;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const rawMax = Math.max(...buckets.map((b) => b.rev), 0);
    let yMax = 300;
    if (rawMax > 0) {
      const mag = Math.pow(10, Math.floor(Math.log10(rawMax)));
      yMax = Math.ceil((rawMax * 1.18) / mag) * mag;
      if (yMax < 30) yMax = 30;
    }

    const pts = buckets.map((b, idx) => {
      const x = padL + (buckets.length === 1 ? plotW / 2 : (idx / (buckets.length - 1)) * plotW);
      const y = padT + plotH - Math.min(1, b.rev / yMax) * plotH;
      return { x, y, ...b };
    });

    const linePath = buildSmoothPath(pts, padT, padT + plotH);
    const areaPath = pts.length
      ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

    const yTicks = [0, 1 / 3, 2 / 3, 1].map((t) => {
      const val = yMax * t;
      const y = padT + plotH - t * plotH;
      return `
        <line class="dash2-grid-line" x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"/>
        <text class="dash2-axis-label" x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end">${escapeHtml(formatCompactAxis(val))}</text>`;
    }).join('');

    const stepX = daysCount === 30 ? 5 : 1;
    const xTicks = pts.map((pt, i) => {
      if (i % stepX !== 0 && i !== pts.length - 1) return '';
      return `<text class="dash2-axis-label" x="${pt.x.toFixed(1)}" y="${H - 8}" text-anchor="middle">${escapeHtml(pt.label)}</text>`;
    }).join('');

    const last = pts[pts.length - 1];
    const hitTargets = pts.map((pt, i) => `
      <circle class="dash2-spline-hit" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="16"
        data-tip="${escapeHtml(`${pt.label}: ${brl(pt.rev)} (${pt.paid} venda${pt.paid === 1 ? '' : 's'})`)}"
        data-idx="${i}"/>`).join('');

    stage.innerHTML = `
      <div class="dash2-spline-tooltip" id="dashSplineTooltip"></div>
      <svg class="dash2-spline-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Gráfico de histórico de vendas">
        <defs>
          <linearGradient id="dash2AreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#f47c2b" stop-opacity="0.24"/>
            <stop offset="100%" stop-color="#f47c2b" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${yTicks}
        ${xTicks}
        <path d="${areaPath}" fill="url(#dash2AreaGrad)"/>
        <path class="dash2-spline-line" d="${linePath}"/>
        ${last ? `<circle class="dash2-spline-dot" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="5"/>` : ''}
        ${hitTargets}
      </svg>`;

    const tip = stage.querySelector('#dashSplineTooltip');
    stage.querySelectorAll('.dash2-spline-hit').forEach((circle) => {
      circle.addEventListener('mouseenter', () => {
        if (!tip) return;
        tip.textContent = circle.dataset.tip || '';
        tip.classList.add('visible');
      });
      circle.addEventListener('mouseleave', () => {
        tip?.classList.remove('visible');
      });
    });
  }

  function updateDashPrimaryGatewayChip() {
    const lbl = $('dashPrimaryGwLabel');
    const dot = document.querySelector('#btnDashGatewayChip .dash2-gw-dot');
    if (!lbl) return;
    const active = myGateways.find((g) => gwIsReady(g) && g.is_active !== false);
    if (active) {
      const meta = getGatewayMeta(active.provider);
      lbl.textContent = `Principal: ${meta.name}`;
      dot?.classList.remove('warn');
    } else {
      lbl.textContent = 'Configurar gateway';
      dot?.classList.add('warn');
    }
  }

  function renderNewDashboard() {
    updateGreeting();
    updateDashPrimaryGatewayChip();

    const periodNames = {
      today: 'Hoje',
      yesterday: 'Ontem',
      '7d': 'Últimos 7 dias',
      '30d': 'Últimos 30 dias',
      month: 'Este mês',
      all: 'Todo o período',
      custom: 'Período personalizado'
    };
    if ($('dashPeriodTag')) $('dashPeriodTag').textContent = periodNames[dashPeriod] || 'Hoje';

    const scopedEvents = dashSiteFilterVal === 'all'
      ? myEvents
      : myEvents.filter((e) => (e.siteId || e.site_id) === dashSiteFilterVal);
    const periodEvents = filterDashEvents(scopedEvents);

    let views = 0, clicks = 0, pixGen = 0, pixPaid = 0, revenue = 0;
    periodEvents.forEach((e) => {
      if (e.event_type === 'pageview') views++;
      else if (e.event_type === 'click') clicks++;
      else if (e.gateway_provider === 'sandbox') return;
      else if (e.event_type === 'pix_generated') pixGen++;
      else if (e.event_type === 'pix_paid') {
        pixPaid++;
        revenue += Number(e.amount || 0);
      }
    });

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayTs = startOfToday.getTime();
    let todayViews = 0;
    scopedEvents.forEach((e) => {
      if (e.event_type === 'pageview' && new Date(e.created_at).getTime() >= todayTs) todayViews++;
    });

    const avgTicket = pixPaid > 0 ? revenue / pixPaid : 0;
    const convRatio = pixGen > 0 ? Math.min(1, pixPaid / pixGen) : 0;
    const convPctNum = Math.round(convRatio * 100);

    if ($('dashApprovedRev')) $('dashApprovedRev').textContent = brl(revenue);
    if ($('dashApprovedCount')) $('dashApprovedCount').textContent = String(pixPaid);
    if ($('dashAvgTicket')) $('dashAvgTicket').textContent = brl(avgTicket);
    if ($('dashPixGenCount')) $('dashPixGenCount').textContent = String(pixGen);
    if ($('dashSalesProgress')) $('dashSalesProgress').style.width = `${convPctNum}%`;
    if ($('dashSalesFootTxt')) {
      $('dashSalesFootTxt').textContent = pixGen > 0
        ? `${pixPaid} de ${pixGen} PIX confirmados (${convPctNum}% de aprovação)`
        : 'Aguardando novas vendas no período';
    }

    if ($('dashConvPct')) $('dashConvPct').textContent = `${convPctNum}%`;
    if ($('dashConvSub')) $('dashConvSub').innerHTML = `de <strong>${pixGen}</strong> PIX gerado${pixGen === 1 ? '' : 's'} no período`;
    if ($('dashConvRing')) {
      const circ = 2 * Math.PI * 56;
      $('dashConvRing').style.strokeDasharray = circ.toFixed(2);
      $('dashConvRing').style.strokeDashoffset = (circ * (1 - convRatio)).toFixed(2);
    }

    if ($('dashTotalViews')) $('dashTotalViews').textContent = String(views);
    if ($('dashTotalClicks')) $('dashTotalClicks').textContent = String(clicks);
    if ($('dashTodayViews')) $('dashTodayViews').textContent = String(todayViews);

    const visitConv = views > 0 ? `${Math.round((pixPaid / views) * 100)}%` : '0%';
    const viewsPerSale = pixPaid > 0 ? String(Math.max(1, Math.round(views / pixPaid))) : '—';
    const ctrText = views > 0 ? `CTR ${Math.round((clicks / views) * 100)}%` : 'CTR 0%';
    const publishedLinks = mySites.filter((st) => st.is_published !== false).length;
    if ($('dashVisitConv')) $('dashVisitConv').textContent = visitConv;
    if ($('dashViewsPerSale')) $('dashViewsPerSale').textContent = viewsPerSale;
    if ($('dashCheckoutRateSub')) $('dashCheckoutRateSub').textContent = ctrText;
    if ($('dashActiveLinks')) $('dashActiveLinks').textContent = String(publishedLinks);

    renderDashSalesSpline();

    // Atividade Recente (últimos 20 eventos)
    const logEl = $('dashActivityLog');
    if (logEl) {
      const siteMap = Object.fromEntries(mySites.map((st) => [st.id || st.siteId, st]));
      const gwLabels = { wiinpay: 'WiinPay', syncpay: 'SyncPay', xyronpay: 'XyronPay', sandbox: 'Teste' };
      const recent = [...scopedEvents]
        .filter((ev) => ['pix_paid', 'pix_generated', 'pageview'].includes(ev.event_type))
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, 20);

      if (recent.length === 0) {
        logEl.innerHTML = `<div class="dash2-log-empty">Nenhuma atividade registrada ainda.</div>`;
      } else {
        logEl.innerHTML = recent.map((ev) => {
          const st = siteMap[ev.siteId || ev.site_id];
          const siteLabel = st?.config?.displayName || (st?.slug ? `/${st.slug}` : 'Link');
          const gwTag = ev.gateway_provider ? `<span class="dash2-log-gw">${escapeHtml(gwLabels[ev.gateway_provider] || ev.gateway_provider)}</span>` : '';
          const dt = new Date(ev.created_at);
          const hhmm = Number.isFinite(dt.getTime()) ? dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '--:--';
          const ddmm = Number.isFinite(dt.getTime()) ? dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';

          if (ev.event_type === 'pix_paid') {
            return `<div class="dash2-log-item">
              <span class="dash2-log-badge paid"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="20 6 9 17 4 12"/></svg></span>
              <div class="dash2-log-main">
                <div class="dash2-log-title paid">PIX Aprovado ${gwTag}</div>
                <div class="dash2-log-desc">${escapeHtml(brl(Number(ev.amount || 0)))} · ${escapeHtml(siteLabel)}</div>
              </div>
              <div class="dash2-log-time"><strong>${hhmm}</strong><span>${ddmm}</span></div>
            </div>`;
          }
          if (ev.event_type === 'pix_generated') {
            return `<div class="dash2-log-item">
              <span class="dash2-log-badge pix"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3z"/></svg></span>
              <div class="dash2-log-main">
                <div class="dash2-log-title pix">PIX Gerado ${gwTag}</div>
                <div class="dash2-log-desc">${escapeHtml(brl(Number(ev.amount || 0)))} · ${escapeHtml(siteLabel)}</div>
              </div>
              <div class="dash2-log-time"><strong>${hhmm}</strong><span>${ddmm}</span></div>
            </div>`;
          }
          return `<div class="dash2-log-item">
            <span class="dash2-log-badge view"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg></span>
            <div class="dash2-log-main">
              <div class="dash2-log-title">Nova Visita</div>
              <div class="dash2-log-desc">Acessou ${escapeHtml(siteLabel)}</div>
            </div>
            <div class="dash2-log-time"><strong>${hhmm}</strong><span>${ddmm}</span></div>
          </div>`;
        }).join('');
      }
    }
  }

  function renderDashboardCharts(events) {
    // 1. 7-day PIX bar chart
    const chartEl = $('dashActivityChart');
    if (chartEl) {
      const days = [];
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      for (let i = 6; i >= 0; i--) {
        const d = new Date(today.getTime() - i * 86400000);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
        days.push({ key, label, gen: 0, paid: 0, rev: 0 });
      }
      const byDay = Object.fromEntries(days.map((d) => [d.key, d]));
      events.forEach((e) => {
        if (e.gateway_provider === 'sandbox') return;
        const k = String(e.created_at || '').slice(0, 10);
        if (!byDay[k]) return;
        if (e.event_type === 'pix_generated') byDay[k].gen += 1;
        else if (e.event_type === 'pix_paid') {
          byDay[k].paid += 1;
          byDay[k].rev += Number(e.amount || 0);
        }
      });
      const maxVal = Math.max(1, ...days.map((d) => Math.max(d.gen, d.paid)));
      chartEl.innerHTML = days.map((d) => {
        const hGen = Math.max(3, Math.round((d.gen / maxVal) * 100));
        const hPaid = Math.max(3, Math.round((d.paid / maxVal) * 100));
        const tip = `${d.label}: ${d.gen} PIX gerados · ${d.paid} pagos (${brl(d.rev)})`;
        return `
          <div class="chart-col" title="${escapeHtml(tip)}">
            <div class="chart-bar-pair">
              <div class="chart-bar gen" style="height:${d.gen ? hGen : 3}%"></div>
              <div class="chart-bar paid" style="height:${d.paid ? hPaid : 3}%"></div>
            </div>
            <div class="chart-label">${d.label}</div>
          </div>`;
      }).join('');
    }

    // 2. Conversion Funnel
    const funnelEl = $('dashFunnel');
    if (funnelEl) {
      let views = 0, clicks = 0, gen = 0, paid = 0;
      events.forEach((e) => {
        if (e.event_type === 'pageview') views++;
        else if (e.event_type === 'click') clicks++;
        else if (e.gateway_provider === 'sandbox') return;
        else if (e.event_type === 'pix_generated') gen++;
        else if (e.event_type === 'pix_paid') paid++;
      });
      const base = Math.max(1, views, clicks, gen, paid);
      const steps = [
        { name: 'Visualizações', val: views, cls: 'views', rate: '100%' },
        { name: 'Cliques nos planos', val: clicks, cls: 'clicks', rate: views ? pct(clicks, views) : '—' },
        { name: 'PIX Gerados', val: gen, cls: 'gen', rate: clicks ? pct(gen, clicks) : '—' },
        { name: 'PIX Confirmados', val: paid, cls: 'paid', rate: gen ? pct(paid, gen) : '—' }
      ];
      funnelEl.innerHTML = steps.map((s) => {
        const w = Math.max(s.val > 0 ? 5 : 2, Math.round((s.val / base) * 100));
        return `
          <div class="funnel-row">
            <div class="funnel-row-head">
              <span class="funnel-step-name">${s.name}</span>
              <span class="funnel-step-nums"><strong>${s.val}</strong> · ${s.rate}</span>
            </div>
            <div class="funnel-track">
              <div class="funnel-fill ${s.cls}" style="width:${w}%"></div>
            </div>
          </div>`;
      }).join('');
    }
  }

  // ---------- Sites & Meus Links ----------
  async function loadSites() {
    const res = await apiFetch('/api/my/sites');
    if (!res.ok) {
      toast('Erro ao carregar sites', 'error');
      return;
    }
    mySites = res.data?.sites || [];
    renderDashboardSites();
    renderLinksView();
    populateSiteSelectors();

    if (currentSiteId) {
      const target = mySites.find((s) => s.id === currentSiteId);
      if (target) loadSiteIntoEditor(target, { keepBanner: true });
      else startNewSite();
    } else if (!hasUnsavedChanges) {
      startNewSite();
    }
  }

  function getSiteStatsMap() {
    const map = {};
    myEvents.forEach((e) => {
      const sid = e.siteId || e.site_id;
      if (!sid) return;
      if (!map[sid]) map[sid] = { views: 0, clicks: 0, gen: 0, paid: 0, rev: 0 };
      if (e.event_type === 'pageview') map[sid].views++;
      else if (e.event_type === 'click') map[sid].clicks++;
      else if (e.gateway_provider === 'sandbox') return;
      else if (e.event_type === 'pix_generated') map[sid].gen++;
      else if (e.event_type === 'pix_paid') {
        map[sid].paid++;
        map[sid].rev += Number(e.amount || 0);
      }
    });
    return map;
  }

  function updateLinksCountBadges() {
    const total = mySites.length;
    const badge = $('linksCountBadge');
    if (badge) badge.textContent = String(total);
    document.querySelectorAll('#mobileNav .nav-btn[data-view="links"] .nav-badge').forEach((b) => {
      b.textContent = String(total);
    });
  }

  function setupLinksEvents() {
    if (setupLinksEvents._done) return;
    setupLinksEvents._done = true;

    $('linksSearch')?.addEventListener('input', renderLinksView);
    $('linksSort')?.addEventListener('change', renderLinksView);

    document.querySelectorAll('#linksStatusFilter .filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#linksStatusFilter .filter-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        linksStatusFilter = btn.dataset.status;
        renderLinksView();
      });
    });

    document.querySelectorAll('#linksViewMode .filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#linksViewMode .filter-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        linksViewMode = btn.dataset.vmode;
        renderLinksView();
      });
    });
  }

  function renderLinksView() {
    updateLinksCountBadges();

    const total = mySites.length;
    const pubCount = mySites.filter((s) => s.is_published !== false).length;
    const draftCount = total - pubCount;

    if ($('linksTotalCount')) $('linksTotalCount').textContent = String(total);
    if ($('linksPublishedCount')) $('linksPublishedCount').textContent = String(pubCount);
    if ($('linksDraftCount')) $('linksDraftCount').textContent = String(draftCount);

    const query = ($('linksSearch')?.value || '').trim().toLowerCase();
    const sortBy = $('linksSort')?.value || 'recent';
    const statsMap = getSiteStatsMap();

    let list = mySites.filter((s) => {
      if (linksStatusFilter === 'published' && s.is_published === false) return false;
      if (linksStatusFilter === 'draft' && s.is_published !== false) return false;
      if (query) {
        const hay = `${s.slug} ${s.config?.displayName || ''} ${s.config?.handle || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const sa = statsMap[a.id] || { rev: 0, paid: 0 };
      const sb = statsMap[b.id] || { rev: 0, paid: 0 };
      if (sortBy === 'revenue_desc') return sb.rev - sa.rev;
      if (sortBy === 'paid_desc') return sb.paid - sa.paid;
      if (sortBy === 'name_asc') {
        return String(a.config?.displayName || a.slug).localeCompare(String(b.config?.displayName || b.slug), 'pt-BR');
      }
      return new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0);
    });

    const cardsGrid = $('linksCardsGrid');
    const listCard = $('linksListCard');
    const tableBody = $('linksTableBody');
    if (!cardsGrid || !listCard || !tableBody) return;

    const isCards = linksViewMode === 'cards';
    cardsGrid.classList.toggle('hidden', !isCards);
    listCard.classList.toggle('hidden', isCards);

    if (list.length === 0) {
      const emptyHtml = `
        <div class="card" style="grid-column:1/-1">
          <div class="empty-state">
            <div class="empty-state-title">${total === 0 ? 'Você ainda não tem links criados' : 'Nenhum link encontrado'}</div>
            <div style="margin-bottom:14px">${total === 0 ? 'Crie seu primeiro link personalizado e comece a receber via PIX.' : 'Tente mudar o filtro de status ou o termo de busca.'}</div>
            ${total === 0 ? '<button class="btn btn-primary btn-sm" type="button" onclick="irParaNovoSite()">+ Criar meu primeiro link</button>' : ''}
          </div>
        </div>`;
      if (isCards) {
        cardsGrid.innerHTML = emptyHtml;
      } else {
        tableBody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><div class="empty-state-title">${total === 0 ? 'Você ainda não tem links criados' : 'Nenhum link encontrado'}</div></div></td></tr>`;
      }
      return;
    }

    if (isCards) {
      cardsGrid.innerHTML = list.map((s) => {
        const url = `${window.location.origin}/${s.slug}`;
        const name = s.config?.displayName || s.slug;
        const handle = s.config?.handle || `@${s.slug}`;
        const avatar = s.config?.avatarUrl || '/exclusiivip/images/perfil.webp';
        const banner = s.config?.bannerUrl || '/exclusiivip/images/banner.webp';
        const st = statsMap[s.id] || { views: 0, paid: 0, rev: 0 };
        const isPub = s.is_published !== false;
        const pill = isPub
          ? '<span class="status-pill approved">Publicado</span>'
          : '<span class="status-pill pending">Rascunho</span>';

        return `
          <article class="link-card">
            <div class="link-card-cover">
              <img src="${escapeHtml(banner)}" alt="">
              <div class="link-card-status">${pill}</div>
            </div>
            <div class="link-card-body">
              <div class="link-card-profile">
                <img class="link-card-avatar" src="${escapeHtml(avatar)}" alt="">
                <div class="link-card-identity">
                  <div class="link-card-name">${escapeHtml(name)}</div>
                  <div class="link-card-handle">${escapeHtml(handle)}</div>
                </div>
              </div>

              <div class="link-url-box">
                <a class="link-url-text" href="${escapeHtml(url)}" target="_blank" rel="noopener">souprivacy.com/${escapeHtml(s.slug)}</a>
                <button class="btn btn-secondary btn-xs" type="button" onclick="window.__copyLink('${escapeHtml(url)}')">Copiar</button>
                <a class="btn btn-ghost btn-xs" href="${escapeHtml(url)}" target="_blank" rel="noopener" title="Abrir site">↗</a>
              </div>

              <div class="link-card-metrics">
                <div class="link-metric-item">
                  <span class="link-metric-label">Views</span>
                  <span class="link-metric-val">${st.views}</span>
                </div>
                <div class="link-metric-item">
                  <span class="link-metric-label">PIX Pagos</span>
                  <span class="link-metric-val">${st.paid}</span>
                </div>
                <div class="link-metric-item">
                  <span class="link-metric-label">Faturamento</span>
                  <span class="link-metric-val">${brl(st.rev)}</span>
                </div>
              </div>

              <div class="link-card-actions">
                <button class="btn btn-edit-primary btn-sm" type="button" onclick="window.__editSite('${escapeHtml(s.id)}')">Editar</button>
                <button class="btn btn-secondary btn-sm" type="button" onclick="window.__duplicateFromDash('${escapeHtml(s.id)}')">Duplicar</button>
                <button class="btn btn-ghost btn-sm" type="button" onclick="window.__toggleSitePublish('${escapeHtml(s.id)}')" title="${isPub ? 'Mover para rascunho' : 'Publicar site'}">${isPub ? 'Ocultar' : 'Publicar'}</button>
                <button class="btn btn-danger btn-sm" type="button" onclick="window.__deleteSite('${escapeHtml(s.id)}')" title="Excluir link" aria-label="Excluir link">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                </button>
              </div>
            </div>
          </article>`;
      }).join('');
    } else {
      tableBody.innerHTML = list.map((s) => {
        const url = `${window.location.origin}/${s.slug}`;
        const name = s.config?.displayName || s.slug;
        const handle = s.config?.handle || `@${s.slug}`;
        const avatar = s.config?.avatarUrl || '/exclusiivip/images/perfil.webp';
        const st = statsMap[s.id] || { views: 0, paid: 0, rev: 0 };
        const isPub = s.is_published !== false;
        const pill = isPub
          ? '<span class="status-pill approved">Publicado</span>'
          : '<span class="status-pill pending">Rascunho</span>';
        return `<tr>
          <td>
            <div class="site-cell">
              <img class="site-cell-avatar" src="${escapeHtml(avatar)}" alt="">
              <div>
                <div class="site-cell-name">${escapeHtml(name)}</div>
                <div class="site-cell-handle">${escapeHtml(handle)}</div>
              </div>
            </div>
          </td>
          <td style="white-space:nowrap"><a href="${escapeHtml(url)}" target="_blank" rel="noopener" style="color:var(--accent-strong);font-weight:600">souprivacy.com/${escapeHtml(s.slug)}</a></td>
          <td>${pill}</td>
          <td>${st.views}</td>
          <td><strong>${st.paid}</strong></td>
          <td><strong>${brl(st.rev)}</strong></td>
          <td style="white-space:nowrap">
            <div style="display:flex;gap:5px;flex-wrap:nowrap">
              <button class="btn btn-secondary btn-xs" type="button" onclick="window.__copyLink('${escapeHtml(url)}')">Copiar</button>
              <button class="btn btn-secondary btn-xs" type="button" onclick="window.__editSite('${escapeHtml(s.id)}')">Editar</button>
              <button class="btn btn-secondary btn-xs" type="button" onclick="window.__duplicateFromDash('${escapeHtml(s.id)}')">Duplicar</button>
              <button class="btn btn-ghost btn-xs" type="button" onclick="window.__toggleSitePublish('${escapeHtml(s.id)}')">${isPub ? 'Ocultar' : 'Publicar'}</button>
              <button class="btn btn-danger btn-xs" type="button" onclick="window.__deleteSite('${escapeHtml(s.id)}')">Excluir</button>
            </div>
          </td>
        </tr>`;
      }).join('');
    }
  }

  function renderDashboardSites() {
    updateLinksCountBadges();
    if ($('dashActiveLinks')) {
      const published = mySites.filter((st) => st.is_published !== false).length;
      $('dashActiveLinks').textContent = String(published);
    }
    if ($('dashSitesCount')) $('dashSitesCount').textContent = `${mySites.length} link${mySites.length === 1 ? '' : 's'}`;
    const body = $('dashSitesBody');
    if (!body) return;
    if (mySites.length === 0) {
      body.innerHTML = `<tr><td colspan="6"><div class="empty-state">
        <div class="empty-state-title">Nenhum link criado ainda</div>
        <div>Clique em "Criar novo link" para publicar sua primeira página.</div>
      </div></td></tr>`;
      return;
    }

    const statsMap = getSiteStatsMap();
    const recent = [...mySites]
      .sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0))
      .slice(0, 5);

    body.innerHTML = recent.map((s) => {
      const url = `${window.location.origin}/${s.slug}`;
      const name = s.config?.displayName || s.slug;
      const handle = s.config?.handle || `@${s.slug}`;
      const avatar = s.config?.avatarUrl || '/exclusiivip/images/perfil.webp';
      const st = statsMap[s.id] || { paid: 0, rev: 0 };
      const isPub = s.is_published !== false;
      const pill = isPub
        ? '<span class="status-pill approved">Publicado</span>'
        : '<span class="status-pill pending">Rascunho</span>';
      return `<tr>
        <td>
          <div class="site-cell">
            <img class="site-cell-avatar" src="${escapeHtml(avatar)}" alt="">
            <div>
              <div class="site-cell-name">${escapeHtml(name)}</div>
              <div class="site-cell-handle">${escapeHtml(handle)}</div>
            </div>
          </div>
        </td>
        <td><a href="${escapeHtml(url)}" target="_blank" rel="noopener" style="color:var(--accent-strong);font-weight:600">souprivacy.com/${escapeHtml(s.slug)}</a></td>
        <td>${pill}</td>
        <td><strong>${st.paid}</strong></td>
        <td><strong>${brl(st.rev)}</strong></td>
        <td>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn btn-secondary btn-xs" type="button" onclick="window.__copyLink('${escapeHtml(url)}')">Copiar</button>
            <button class="btn btn-secondary btn-xs" type="button" onclick="window.__editSite('${escapeHtml(s.id)}')">Editar</button>
            <button class="btn btn-danger btn-xs" type="button" onclick="window.__deleteSite('${escapeHtml(s.id)}')">Excluir</button>
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  window.__copyLink = function (url) {
    navigator.clipboard?.writeText(url)
      .then(() => toast('Link copiado para a área de transferência!', 'success'))
      .catch(() => toast(url, 'info'));
  };

  window.__editSite = function (id) {
    const s = mySites.find((x) => x.id === id);
    if (!s) return;
    loadSiteIntoEditor(s);
    switchView('builder');
  };

  window.__duplicateFromDash = function (id) {
    const s = mySites.find((x) => x.id === id);
    if (!s) return;
    loadSiteIntoEditor(s);
    duplicateCurrentSite();
    switchView('builder');
  };

  window.__toggleSitePublish = async function (id) {
    const s = mySites.find((x) => x.id === id);
    if (!s) return;
    const nextState = s.is_published === false;
    if (isDemoMode) {
      s.is_published = nextState;
      renderDashboardSites();
      renderLinksView();
      toast(nextState ? 'Link publicado (demo)!' : 'Link movido para rascunho (demo).', 'success');
      return;
    }
    const res = await apiFetch('/api/my/sites', {
      method: 'POST',
      body: {
        id: s.id,
        slug: s.slug,
        config: s.config,
        is_published: nextState,
        created_at: s.created_at
      }
    });
    if (res.ok) {
      toast(nextState ? 'Link publicado!' : 'Link movido para rascunho.', 'success');
      await loadSites();
    } else {
      toast('Erro ao atualizar status: ' + (res.data?.error || ''), 'error');
    }
  };

  window.__deleteSite = function (id) {
    const s = mySites.find((x) => x.id === id);
    if (!s) return;
    const name = s.config?.displayName || s.slug;
    openModal({
      title: 'Excluir link',
      bodyHtml: `
        <p style="margin:0 0 10px">Tem certeza que deseja excluir o link <strong>${escapeHtml(name)}</strong> (<code>/${escapeHtml(s.slug)}</code>)?</p>
        <p style="margin:0;font-size:12.5px;color:var(--muted)">A página deixará de abrir imediatamente e essa ação não pode ser desfeita.</p>`,
      actions: [
        { label: 'Cancelar', className: 'btn btn-secondary btn-sm' },
        {
          label: 'Excluir link',
          className: 'btn btn-danger btn-sm',
          onClick: async () => {
            if (isDemoMode) {
              mySites = mySites.filter((x) => x.id !== id);
              if (currentSiteId === id) {
                startNewSite();
                switchView('links');
              }
              if (dashSiteFilterVal === id) dashSiteFilterVal = 'all';
              populateSiteSelectors();
              renderDashboardSites();
              renderLinksView();
              renderNewDashboard();
              toast('Link excluído (demo)!', 'success');
              return;
            }
            const res = await apiFetch(`/api/my/sites?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
            if (res.ok) {
              mySites = mySites.filter((x) => x.id !== id);
              if (currentSiteId === id) {
                startNewSite();
                switchView('links');
              }
              if (dashSiteFilterVal === id) dashSiteFilterVal = 'all';
              populateSiteSelectors();
              renderDashboardSites();
              renderLinksView();
              renderNewDashboard();
              renderGatewaysView();
              toast('Link excluído com sucesso!', 'success');
            } else {
              const msg = res.status === 404 && !res.data?.error
                ? 'Atualize o Lambda na AWS para ativar a exclusão de links.'
                : (res.data?.error || 'Erro ao excluir link.');
              toast(msg, 'error');
            }
          }
        }
      ]
    });
  };

  function populateSiteSelectors() {
    const opts = mySites.map((st) => `<option value="${escapeHtml(st.id)}">${escapeHtml(st.config?.displayName || st.slug)} (/${escapeHtml(st.slug)})</option>`).join('');
    const mSel = $('metricsSiteFilter');
    if (mSel) {
      const prevMetricVal = mSel.value || 'all';
      mSel.innerHTML = '<option value="all">Todos os sites</option>' + opts;
      mSel.value = prevMetricVal;
    }
    const dSel = $('dashSiteFilter');
    if (dSel) {
      dSel.innerHTML = '<option value="all">Todos os links</option>' + opts;
      dSel.value = dashSiteFilterVal;
    }
  }

  function setDirty(flag) {
    hasUnsavedChanges = Boolean(flag);
    $('unsavedBadge')?.classList.toggle('hidden', !hasUnsavedChanges);
  }

  function syncBuilderHeader() {
    const isEdit = Boolean(currentSiteId);
    const slug = sanitizeSlug($('edSlug')?.value || '');
    const name = ($('edName')?.value || '').trim() || slug || 'Link';
    const isPub = $('edPublished')?.value !== 'false';

    if ($('builderTitle')) {
      $('builderTitle').textContent = isEdit ? `Editar: ${name}` : 'Criar Novo Link';
    }
    if ($('builderSubtitle')) {
      $('builderSubtitle').textContent = isEdit
        ? 'Você está editando um link já pronto. Salve para aplicar as alterações.'
        : 'Preencha os detalhes abaixo e publique um novo link do zero.';
    }

    const pill = $('builderModePill');
    if (pill) {
      if (!isEdit) {
        pill.className = 'status-pill info';
        pill.textContent = 'Novo Link';
      } else if (isPub) {
        pill.className = 'status-pill approved';
        pill.textContent = 'Publicado';
      } else {
        pill.className = 'status-pill pending';
        pill.textContent = 'Rascunho';
      }
    }

    const chip = $('builderSlugChip');
    if (chip) {
      if (isEdit && slug) {
        chip.textContent = `souprivacy.com/${slug}`;
        chip.classList.remove('hidden');
      } else {
        chip.classList.add('hidden');
      }
    }

    const openBtn = $('btnOpenLiveSite');
    if (openBtn) {
      if (isEdit && slug) {
        openBtn.href = `/${slug}`;
        openBtn.classList.remove('hidden');
      } else {
        openBtn.classList.add('hidden');
      }
    }

    $('btnMenuCopyLink')?.classList.toggle('hidden', !isEdit || !slug);
    $('btnDuplicateSite')?.classList.toggle('hidden', !isEdit);
    $('builderMenuSep')?.classList.toggle('hidden', !isEdit);
    $('btnResetTemplate')?.classList.toggle('hidden', isEdit);
    $('builderDeleteSep')?.classList.toggle('hidden', !isEdit);
    $('btnDeleteSite')?.classList.toggle('hidden', !isEdit);

    const saveBtn = $('btnSaveSite');
    if (saveBtn && !saveBtn.disabled) {
      saveBtn.textContent = isEdit
        ? 'Salvar alterações'
        : (isPub ? 'Criar e Publicar' : 'Salvar Rascunho');
    }

    // Keep sidebar highlight aligned with create vs edit mode
    if (activeView === 'builder') {
      const targetKey = isEdit ? 'links' : 'create';
      document.querySelectorAll('.nav-btn[data-view]').forEach((b) => {
        b.classList.toggle('active', b.dataset.view === targetKey);
      });
    }
  }

  function showPublishedBanner(slug) {
    lastSavedSlug = slug;
    const url = `${window.location.origin}/${slug}`;
    if ($('publishedBannerUrl')) $('publishedBannerUrl').textContent = `souprivacy.com/${slug}`;
    if ($('btnBannerOpen')) $('btnBannerOpen').href = `/${slug}`;
    $('builderPublishedBanner')?.classList.remove('hidden');
    if ($('btnBannerCopy')) {
      $('btnBannerCopy').onclick = () => window.__copyLink(url);
    }
  }

  function hidePublishedBanner() {
    $('builderPublishedBanner')?.classList.add('hidden');
  }

  function startNewSite() {
    currentSiteId = null;
    hidePublishedBanner();
    loadConfigIntoForm('', true, defaultSiteConfig());
    setDirty(false);
    syncBuilderHeader();
  }

  function loadSiteIntoEditor(site, { keepBanner = false } = {}) {
    currentSiteId = site.id;
    if (!keepBanner) hidePublishedBanner();
    loadConfigIntoForm(site.slug, site.is_published, site.config || defaultSiteConfig());
    setDirty(false);
    syncBuilderHeader();
  }

  function duplicateCurrentSite() {
    currentSiteId = null;
    hidePublishedBanner();
    const curSlug = sanitizeSlug($('edSlug').value);
    $('edSlug').value = curSlug ? `${curSlug}-2` : '';
    setDirty(true);
    syncBuilderHeader();
    updateLivePreview();
    toast('Link duplicado! Defina o novo endereço e clique em Criar e Publicar.', 'info');
  }

  function loadConfigIntoForm(slug, isPublished, cfg) {
    const def = defaultSiteConfig();
    const c = Object.assign({}, def, cfg);
    c.stats = Object.assign({}, def.stats, cfg.stats || {});
    c.plans = {
      mensal: Object.assign({}, def.plans.mensal, cfg.plans?.mensal || {}),
      trimestral: Object.assign({}, def.plans.trimestral, cfg.plans?.trimestral || {}),
      semestral: Object.assign({}, def.plans.semestral, cfg.plans?.semestral || {})
    };
    c.postPayment = Object.assign({}, def.postPayment, cfg.postPayment || {});

    $('edSlug').value = slug || c.slug || '';
    $('edName').value = c.displayName || '';
    $('edHandle').value = c.handle || '';
    $('edPublished').value = isPublished === false ? 'false' : 'true';
    $('edAvatarUrl').value = c.avatarUrl || '';
    $('prevAvatar').src = c.avatarUrl || '/exclusiivip/images/perfil.webp';
    $('edBannerUrl').value = c.bannerUrl || '';
    $('prevBanner').src = c.bannerUrl || '/exclusiivip/images/banner.webp';
    $('edBio').value = c.bio || '';
    $('edKeepBioEmojis').checked = c.keepBioEmojis !== false;
    $('edStatPhotos').value = c.stats.photos ?? 327;
    $('edStatVideos').value = c.stats.videos ?? 197;
    $('edStatSubs').value = c.stats.subscribers ?? 1339;

    $('edSecTitle1').value = c.sectionTitle1 || 'Assinaturas';
    $('edSecTitle2').value = c.sectionTitle2 || 'Assinaturas Especiais';
    $('edKeepPlanEmojis').checked = c.keepPlanEmojis !== false;

    $('edPlanMensalEnabled').checked = c.plans.mensal.enabled !== false;
    $('edPlanMensalLabel').value = c.plans.mensal.label || 'Plano Mensal';
    $('edPlanMensalPrice').value = c.plans.mensal.price ?? 25;

    $('edPlanTrimestralEnabled').checked = c.plans.trimestral.enabled !== false;
    $('edPlanTrimestralLabel').value = c.plans.trimestral.label || 'VIP + Chamada de Vídeo';
    $('edPlanTrimestralPrice').value = c.plans.trimestral.price ?? 45;

    $('edPlanSemestralEnabled').checked = c.plans.semestral.enabled !== false;
    $('edPlanSemestralLabel').value = c.plans.semestral.label || 'Meu WhatsApp Pessoal';
    $('edPlanSemestralPrice').value = c.plans.semestral.price ?? 80;
    syncPlanCardsUI();

    $('edTotalPosts').value = c.totalPosts ?? 268;
    editorPosts = Array.isArray(c.posts) && c.posts.length
      ? JSON.parse(JSON.stringify(c.posts))
      : JSON.parse(JSON.stringify(def.posts));
    renderPostsEditor();

    $('edTotalMedia').value = c.totalMedia ?? 489;
    $('edUseDefaultMedia').checked = c.useDefaultMediaGrid !== false;
    $('customMediaSection').classList.toggle('hidden', $('edUseDefaultMedia').checked);
    editorMedia = Array.isArray(c.mediaGrid) ? JSON.parse(JSON.stringify(c.mediaGrid)) : [];
    renderMediaEditor();

    $('edCustomPostPay').checked = c.postPaymentMode === 'custom';
    $('customPostPayFields').classList.toggle('hidden', !$('edCustomPostPay').checked);
    $('edPpTitle').value = c.postPayment.title || 'Pagamento confirmado!';
    $('edPpSub').value = c.postPayment.subtitle || 'Escolha onde deseja receber os conteúdos:';
    $('edPpBtn').value = c.postPayment.buttonText || 'Continuar';
    $('edPpRedirect').value = c.postPayment.redirectUrl || 'https://www.souprivacy.com';
    $('edPpExtraStep').checked = c.postPayment.enableExtraStep !== false;
    $('edPpExtraAmount').value = c.postPayment.extraAmount ?? 12.00;
    if ($('edPpUpsellBadge')) $('edPpUpsellBadge').value = c.postPayment.upsellBadge || def.postPayment.upsellBadge;
    if ($('edPpUpsellTimer')) $('edPpUpsellTimer').value = c.postPayment.upsellTimerMinutes ?? def.postPayment.upsellTimerMinutes;
    if ($('edPpUpsellTitle')) $('edPpUpsellTitle').value = c.postPayment.upsellTitle || def.postPayment.upsellTitle;
    if ($('edPpUpsellDesc')) $('edPpUpsellDesc').value = c.postPayment.upsellDesc || def.postPayment.upsellDesc;
    if ($('edPpUpsellBenefits')) {
      const bList = Array.isArray(c.postPayment.upsellBenefits)
        ? c.postPayment.upsellBenefits
        : (typeof c.postPayment.upsellBenefits === 'string' && c.postPayment.upsellBenefits.trim()
            ? c.postPayment.upsellBenefits.split(/\r?\n/)
            : def.postPayment.upsellBenefits);
      $('edPpUpsellBenefits').value = bList.map((s) => String(s || '').trim()).filter(Boolean).join('\n');
    }
    if ($('edPpUpsellOldPrice')) $('edPpUpsellOldPrice').value = c.postPayment.upsellOldPrice ?? def.postPayment.upsellOldPrice;
    if ($('edPpUpsellBtn')) $('edPpUpsellBtn').value = c.postPayment.upsellButtonText || def.postPayment.upsellButtonText;
    if ($('edPpAllowSkip')) $('edPpAllowSkip').checked = c.postPayment.allowSkip === true;
    $('edPpExtraAmountWrap').classList.toggle('hidden', !$('edPpExtraStep').checked);

    const openBtn = $('btnOpenLiveSite');
    if (openBtn) {
      if (currentSiteId && slug) {
        openBtn.href = `/${slug}`;
        openBtn.classList.remove('hidden');
      } else {
        openBtn.classList.add('hidden');
      }
    }
    updateLivePreview();
  }

  function syncPlanCardsUI() {
    [
      { key: 'Mensal', card: 'planCardMensal', cb: 'edPlanMensalEnabled', badge: 'planMensalBadge', price: 'edPlanMensalPrice', hint: 'edPlanMensalHint' },
      { key: 'Trimestral', card: 'planCardTrimestral', cb: 'edPlanTrimestralEnabled', badge: 'planTrimestralBadge', price: 'edPlanTrimestralPrice', hint: 'edPlanTrimestralHint' },
      { key: 'Semestral', card: 'planCardSemestral', cb: 'edPlanSemestralEnabled', badge: 'planSemestralBadge', price: 'edPlanSemestralPrice', hint: 'edPlanSemestralHint' }
    ].forEach((p) => {
      const enabled = $(p.cb).checked;
      $(p.card).classList.toggle('disabled-item', !enabled);
      const b = $(p.badge);
      b.className = `status-pill ${enabled ? 'approved' : 'neutral'}`;
      b.textContent = enabled ? 'Ativo' : 'Oculto';

      const val = Number($(p.price).value || 0);
      const invalid = enabled && (!Number.isFinite(val) || val < 3);
      $(p.price).classList.toggle('invalid', invalid);
      $(p.hint).textContent = invalid ? 'Valor mínimo: R$ 3,00' : `Preview: ${brl(val)}`;
      $(p.hint).style.color = invalid ? 'var(--red)' : '';
    });
  }

  function updateTabCounts() {
    if ($('tabPostsCount')) $('tabPostsCount').textContent = String(editorPosts.length);
    if ($('tabMediaCount')) {
      $('tabMediaCount').textContent = $('edUseDefaultMedia').checked ? 'Padrão' : String(editorMedia.length);
    }
  }

  function updateLivePreview() {
    if (!$('livePhonePreview')) return;
    syncPostsFromDOM();
    syncMediaFromDOM();
    syncPlanCardsUI();
    updateTabCounts();

    const rawSlug = $('edSlug').value || '';
    const slug = sanitizeSlug(rawSlug);
    $('prevSlugHint').textContent = slug ? `souprivacy.com/${slug}` : 'souprivacy.com/...';
    if ($('edSlugPreviewHint')) {
      if (rawSlug && rawSlug !== slug) {
        $('edSlugPreviewHint').textContent = `Será salvo como: souprivacy.com/${slug || '...'}`;
      } else {
        $('edSlugPreviewHint').textContent = slug
          ? `URL pública: https://souprivacy.com/${slug}`
          : 'Use apenas letras minúsculas, números e hífen.';
      }
    }

    if ($('edBioCount')) {
      $('edBioCount').textContent = `${($('edBio').value || '').length} caracteres`;
    }

    const avatar = $('edAvatarUrl').value.trim() || '/exclusiivip/images/perfil.webp';
    const banner = $('edBannerUrl').value.trim() || '/exclusiivip/images/banner.webp';
    const name = $('edName').value.trim() || 'Gabizinha Costa';
    let handle = $('edHandle').value.trim() || ('@' + (slug || 'gabizinhacosta'));
    if (handle[0] !== '@') handle = '@' + handle;

    const keepBio = $('edKeepBioEmojis').checked;
    const bioRaw = $('edBio').value || '';
    const bio = keepBio ? bioRaw : stripEmojis(bioRaw);

    $('pmStatusText').textContent = $('edPublished').value === 'false' ? 'Rascunho' : 'Online';
    $('pmCover').src = banner;
    $('pmAvatar').src = avatar;
    $('pmName').textContent = name;
    $('pmHandle').textContent = handle;
    $('pmBio').textContent = bio;

    $('pmStatPhotos').textContent = `📷 ${$('edStatPhotos').value || 0}`;
    $('pmStatVideos').textContent = `🎥 ${$('edStatVideos').value || 0}`;
    $('pmStatSubs').textContent = `👥 ${$('edStatSubs').value || 0}`;

    $('pmSec1').textContent = $('edSecTitle1').value.trim() || 'Assinaturas';
    $('pmSec2').textContent = $('edSecTitle2').value.trim() || 'Assinaturas Especiais';

    const keepPE = $('edKeepPlanEmojis').checked;
    const p1On = $('edPlanMensalEnabled').checked;
    const p2On = $('edPlanTrimestralEnabled').checked;
    const p3On = $('edPlanSemestralEnabled').checked;
    $('pmPlan1').classList.toggle('hidden', !p1On);
    $('pmSec1').classList.toggle('hidden', !p1On);
    $('pmPlan2').classList.toggle('hidden', !p2On);
    $('pmPlan3').classList.toggle('hidden', !p3On);
    $('pmSec2').classList.toggle('hidden', !p2On && !p3On);

    $('pmP1Name').textContent = (keepPE ? '🔞 ' : '') + ($('edPlanMensalLabel').value.trim() || 'Plano Mensal');
    $('pmP1Price').textContent = brl($('edPlanMensalPrice').value || 25);
    $('pmP2Name').textContent = (keepPE ? '📞 ' : '') + ($('edPlanTrimestralLabel').value.trim() || 'VIP + Chamada de Vídeo');
    $('pmP2Price').textContent = brl($('edPlanTrimestralPrice').value || 45);
    $('pmP3Name').textContent = (keepPE ? '💬 ' : '') + ($('edPlanSemestralLabel').value.trim() || 'Meu WhatsApp Pessoal');
    $('pmP3Price').textContent = brl($('edPlanSemestralPrice').value || 80);

    $('pmTabPosts').textContent = `${$('edTotalPosts').value || 0} Postagens`;
    $('pmTabMedia').textContent = `${$('edTotalMedia').value || 0} Mídias`;

    $('pmPostsWrap').innerHTML = editorPosts.slice(0, 4).map((p) => {
      const cap = keepBio ? (p.caption || '') : stripEmojis(p.caption || '');
      const blurCls = p.blurMedia !== false ? 'blurred' : '';
      const vidBadge = p.isVideo ? `<span class="pm-vid-badge">▶ ${escapeHtml(p.videoDuration || '0:42')}</span>` : '';
      return `<div class="pm-post">
        <div class="pm-post-head">
          <img class="pm-post-av" src="${escapeHtml(avatar)}" alt="">
          <div>
            <div style="font-size:11.5px;font-weight:700;color:#111827">${escapeHtml(name)}</div>
            <div style="font-size:10px;color:#8f8f8f">${escapeHtml(handle)} · ${escapeHtml(p.dateLabel || '')}</div>
          </div>
        </div>
        <div class="pm-post-media">
          <img class="${blurCls}" src="${escapeHtml(p.mediaUrl || '/exclusiivip/images/post-blur.jpg')}" alt="">
          <div class="pm-post-lock">🔒 Assinar para desbloquear</div>
          ${vidBadge}
        </div>
        <div style="font-size:11px;color:#374151;line-height:1.35">${escapeHtml(cap)}</div>
        <div style="font-size:10px;color:#8f8f8f;margin-top:5px">♡ ${Number(p.likesCount || 0)}  ·  💬 ${Number(p.commentsCount || 0)}</div>
      </div>`;
    }).join('');

    // Media preview grid
    const useDefault = $('edUseDefaultMedia').checked;
    const previewMediaItems = useDefault
      ? Array.from({ length: 9 }, (_, i) => ({
          mediaUrl: '/exclusiivip/images/post-blur.jpg',
          blurMedia: true,
          isVideo: i % 3 === 1,
          videoDuration: '0:45'
        }))
      : editorMedia;

    $('pmMediaWrap').innerHTML = previewMediaItems.length
      ? `<div class="pm-media-grid">${previewMediaItems.slice(0, 12).map((m) => `
          <div class="pm-media-tile">
            <img class="${m.blurMedia !== false ? 'blurred' : ''}" src="${escapeHtml(m.mediaUrl || '/exclusiivip/images/post-blur.jpg')}" alt="">
            <div class="pm-post-lock" style="font-size:12px">🔒</div>
            ${m.isVideo ? `<span class="pm-vid-badge" style="font-size:8.5px">▶ ${escapeHtml(m.videoDuration || '0:45')}</span>` : ''}
          </div>`).join('')}</div>`
      : '<div style="padding:20px;text-align:center;font-size:11px;color:#737373">Nenhuma mídia personalizada adicionada ainda.</div>';

    // Post-payment & Upsell live preview
    const defPP = defaultSiteConfig().postPayment;
    const isCustomPP = $('edCustomPostPay').checked;
    $('pmPpTitle').textContent = isCustomPP ? ($('edPpTitle').value.trim() || defPP.title) : defPP.title;
    $('pmPpSub').textContent = isCustomPP ? ($('edPpSub').value.trim() || defPP.subtitle) : defPP.subtitle;
    $('pmPpBtn').textContent = isCustomPP ? ($('edPpBtn').value.trim() || defPP.buttonText) : defPP.buttonText;
    const extraOn = !isCustomPP || $('edPpExtraStep').checked;
    const rawExtra = Number($('edPpExtraAmount').value);
    const extraVal = isCustomPP && Number.isFinite(rawExtra) && rawExtra >= 3 ? rawExtra : 12.00;
    const upsellCard = $('pmPpUpsellCard');
    if (upsellCard) {
      upsellCard.classList.toggle('hidden', !extraOn);
      if (extraOn) {
        const uBadge = isCustomPP ? ($('edPpUpsellBadge')?.value.trim() || defPP.upsellBadge) : defPP.upsellBadge;
        const uTitle = isCustomPP ? ($('edPpUpsellTitle')?.value.trim() || defPP.upsellTitle) : defPP.upsellTitle;
        const uDesc = isCustomPP ? ($('edPpUpsellDesc')?.value.trim() || defPP.upsellDesc) : defPP.upsellDesc;
        const uBtn = isCustomPP ? ($('edPpUpsellBtn')?.value.trim() || defPP.upsellButtonText) : defPP.upsellButtonText;
        const uTimer = isCustomPP ? Math.max(0, Math.min(60, Number($('edPpUpsellTimer')?.value ?? 5) || 0)) : 5;
        const rawOld = isCustomPP && $('edPpUpsellOldPrice')?.value !== '' ? Number($('edPpUpsellOldPrice').value) : defPP.upsellOldPrice;
        const uOld = Number.isFinite(rawOld) ? rawOld : defPP.upsellOldPrice;
        const rawBenefits = isCustomPP ? ($('edPpUpsellBenefits')?.value || '') : '';
        const uBenefits = isCustomPP && rawBenefits.trim()
          ? rawBenefits.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
          : defPP.upsellBenefits;
        const allowSkip = isCustomPP && Boolean($('edPpAllowSkip')?.checked);

        if ($('pmPpUpsellBadge')) $('pmPpUpsellBadge').textContent = uBadge;
        if ($('pmPpUpsellTimer')) {
          $('pmPpUpsellTimer').classList.toggle('hidden', uTimer <= 0);
          $('pmPpUpsellTimer').textContent = `⏱ ${String(Math.floor(uTimer)).padStart(2, '0')}:00`;
        }
        if ($('pmPpUpsellTitle')) $('pmPpUpsellTitle').textContent = uTitle;
        if ($('pmPpUpsellDesc')) $('pmPpUpsellDesc').textContent = uDesc;
        if ($('pmPpUpsellBenefits')) {
          $('pmPpUpsellBenefits').innerHTML = uBenefits.slice(0, 5).map((item) =>
            `<div style="display:flex;align-items:flex-start;gap:5px"><span style="color:#10b981;font-weight:800">✓</span><span>${escapeHtml(item)}</span></div>`
          ).join('');
        }
        if ($('pmPpUpsellOldWrap')) {
          if (uOld > extraVal) {
            const offPct = Math.min(95, Math.max(5, Math.round((1 - extraVal / uOld) * 100)));
            $('pmPpUpsellOldWrap').style.display = 'flex';
            if ($('pmPpUpsellOldPrice')) $('pmPpUpsellOldPrice').textContent = brl(uOld);
            if ($('pmPpUpsellOff')) $('pmPpUpsellOff').textContent = `-${offPct}% OFF`;
          } else {
            $('pmPpUpsellOldWrap').style.display = 'none';
          }
        }
        if ($('pmPpUpsellPrice')) $('pmPpUpsellPrice').textContent = brl(extraVal);
        if ($('pmPpUpsellBtn')) $('pmPpUpsellBtn').textContent = `${uBtn} · ${brl(extraVal)}`;
        if ($('pmPpUpsellSkip')) $('pmPpUpsellSkip').classList.toggle('hidden', !allowSkip);
      }
    }
    const redirPreview = isCustomPP ? ($('edPpRedirect').value.trim() || defPP.redirectUrl) : defPP.redirectUrl;
    $('pmPpExtraHint').textContent = extraOn
      ? `Destino pós-upsell: ${redirPreview}`
      : `Redireciona direto para: ${redirPreview}`;

    applyPhonePreviewMode();
  }

  function applyPhonePreviewMode() {
    document.querySelectorAll('#phoneModePills .phone-mode-pill').forEach((b) => {
      b.classList.toggle('active', b.dataset.pmode === phonePreviewMode);
    });
    const isPP = phonePreviewMode === 'postpay';
    $('pmProfileView').classList.toggle('hidden', isPP);
    $('pmPostPayView').classList.toggle('hidden', !isPP);
    if (!isPP) {
      const showMedia = phonePreviewMode === 'media';
      $('pmTabPosts').classList.toggle('active', !showMedia);
      $('pmTabMedia').classList.toggle('active', showMedia);
      $('pmPostsWrap').classList.toggle('hidden', showMedia);
      $('pmMediaWrap').classList.toggle('hidden', !showMedia);
    }
  }

  // ---------- Posts Editor ----------
  function renderPostsEditor() {
    const wrap = $('postsEditorList');
    if (editorPosts.length === 0) {
      wrap.innerHTML = '<div class="empty-state"><div class="empty-state-title">Nenhuma postagem</div><div>Clique em "+ Adicionar Postagem" para criar a primeira.</div></div>';
      updateTabCounts();
      return;
    }
    wrap.innerHTML = editorPosts.map((p, idx) => `
      <div class="item-card" data-post-idx="${idx}">
        <div class="item-card-head">
          <span class="item-card-title">Postagem #${idx + 1}</span>
          <div class="item-card-actions">
            <button class="btn btn-secondary btn-xs" type="button" onclick="window.__movePost(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} title="Mover para cima">↑</button>
            <button class="btn btn-secondary btn-xs" type="button" onclick="window.__movePost(${idx}, 1)" ${idx === editorPosts.length - 1 ? 'disabled' : ''} title="Mover para baixo">↓</button>
            <button class="btn btn-secondary btn-xs" type="button" onclick="window.__duplicatePost(${idx})">Duplicar</button>
            <button class="btn btn-danger btn-xs" type="button" onclick="window.__removePost(${idx})">Remover</button>
          </div>
        </div>
        <div class="form-grid">
          <div class="form-group full">
            <label class="form-label">Mídia da postagem (URL ou Upload S3)</label>
            <div class="upload-box">
              <img class="upload-preview ${p.blurMedia !== false ? 'blurred' : ''}" src="${escapeHtml(p.mediaUrl || '/exclusiivip/images/post-blur.jpg')}" alt="">
              <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:7px">
                <input class="form-input" data-pf="mediaUrl" value="${escapeHtml(p.mediaUrl || '')}" placeholder="URL da imagem">
                <label class="file-upload-label">
                  Enviar imagem (S3)
                  <input type="file" accept="image/*" onchange="window.__uploadPostMedia(this, ${idx})">
                </label>
              </div>
            </div>
          </div>
          <div class="form-group full">
            <div class="toggle-row">
              <div class="toggle-info">
                <div class="toggle-title">Aplicar desfoque na mídia</div>
                <div class="toggle-desc">Ative para desfocar a foto da postagem, ou desative para exibir sem desfoque.</div>
              </div>
              <label class="switch"><input type="checkbox" data-pf="blurMedia" ${p.blurMedia !== false ? 'checked' : ''}><span class="slider"></span></label>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Tipo de mídia</label>
            <select class="form-select" data-pf="isVideo">
              <option value="false" ${!p.isVideo ? 'selected' : ''}>Foto</option>
              <option value="true" ${p.isVideo ? 'selected' : ''}>Vídeo</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Duração (se vídeo)</label>
            <input class="form-input" data-pf="videoDuration" value="${escapeHtml(p.videoDuration || '0:42')}" ${!p.isVideo ? 'disabled style="opacity:.6"' : ''}>
          </div>
          <div class="form-group">
            <label class="form-label">Data de publicação</label>
            <input class="form-input" data-pf="dateLabel" value="${escapeHtml(p.dateLabel || '29 de nov.')}">
          </div>
          <div class="form-group">
            <div class="form-grid" style="gap:10px">
              <div class="form-group">
                <label class="form-label">Curtidas</label>
                <input class="form-input" type="number" min="0" data-pf="likesCount" value="${Number(p.likesCount || 0)}">
              </div>
              <div class="form-group">
                <label class="form-label">Comentários</label>
                <input class="form-input" type="number" min="0" data-pf="commentsCount" value="${Number(p.commentsCount || 0)}">
              </div>
            </div>
          </div>
          <div class="form-group full">
            <label class="form-label">Legenda da postagem</label>
            <textarea class="form-textarea" data-pf="caption">${escapeHtml(p.caption || '')}</textarea>
          </div>
        </div>
      </div>
    `).join('');
    updateTabCounts();
  }

  function syncPostsFromDOM() {
    document.querySelectorAll('#postsEditorList .item-card').forEach((card) => {
      const idx = Number(card.dataset.postIdx);
      if (!editorPosts[idx]) return;
      editorPosts[idx].mediaUrl = card.querySelector('[data-pf="mediaUrl"]').value.trim();
      editorPosts[idx].blurMedia = card.querySelector('[data-pf="blurMedia"]').checked;
      editorPosts[idx].isVideo = card.querySelector('[data-pf="isVideo"]').value === 'true';
      editorPosts[idx].videoDuration = card.querySelector('[data-pf="videoDuration"]').value.trim();
      editorPosts[idx].dateLabel = card.querySelector('[data-pf="dateLabel"]').value.trim();
      editorPosts[idx].likesCount = Number(card.querySelector('[data-pf="likesCount"]').value || 0);
      editorPosts[idx].commentsCount = Number(card.querySelector('[data-pf="commentsCount"]').value || 0);
      editorPosts[idx].caption = card.querySelector('[data-pf="caption"]').value;
    });
  }

  window.__movePost = function (idx, delta) {
    syncPostsFromDOM();
    const target = idx + delta;
    if (target < 0 || target >= editorPosts.length) return;
    const [item] = editorPosts.splice(idx, 1);
    editorPosts.splice(target, 0, item);
    renderPostsEditor();
    setDirty(true);
    updateLivePreview();
  };

  window.__duplicatePost = function (idx) {
    syncPostsFromDOM();
    const clone = JSON.parse(JSON.stringify(editorPosts[idx]));
    editorPosts.splice(idx + 1, 0, clone);
    renderPostsEditor();
    setDirty(true);
    updateLivePreview();
    toast('Postagem duplicada!', 'success');
  };

  window.__removePost = function (idx) {
    syncPostsFromDOM();
    editorPosts.splice(idx, 1);
    renderPostsEditor();
    setDirty(true);
    updateLivePreview();
  };

  // ---------- Media Editor ----------
  function renderMediaEditor() {
    const wrap = $('mediaEditorList');
    if (editorMedia.length === 0) {
      wrap.innerHTML = '<div class="empty-state"><div class="empty-state-title">Nenhuma mídia personalizada</div><div>Clique em "+ Adicionar Mídia" ou envie várias imagens de uma vez.</div></div>';
      updateTabCounts();
      return;
    }
    wrap.innerHTML = editorMedia.map((m, idx) => `
      <div class="item-card" data-media-idx="${idx}">
        <div class="item-card-head">
          <span class="item-card-title">Mídia #${idx + 1}</span>
          <div class="item-card-actions">
            <button class="btn btn-secondary btn-xs" type="button" onclick="window.__moveMedia(${idx}, -1)" ${idx === 0 ? 'disabled' : ''}>↑</button>
            <button class="btn btn-secondary btn-xs" type="button" onclick="window.__moveMedia(${idx}, 1)" ${idx === editorMedia.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="btn btn-danger btn-xs" type="button" onclick="window.__removeMedia(${idx})">Remover</button>
          </div>
        </div>
        <div class="form-grid">
          <div class="form-group full">
            <label class="form-label">Imagem (URL ou Upload S3)</label>
            <div class="upload-box">
              <img class="upload-preview ${m.blurMedia !== false ? 'blurred' : ''}" src="${escapeHtml(m.mediaUrl || '/exclusiivip/images/post-blur.jpg')}" alt="">
              <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:7px">
                <input class="form-input" data-mf="mediaUrl" value="${escapeHtml(m.mediaUrl || '')}" placeholder="URL da mídia">
                <label class="file-upload-label">
                  Enviar imagem (S3)
                  <input type="file" accept="image/*" onchange="window.__uploadGridMedia(this, ${idx})">
                </label>
              </div>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Tipo</label>
            <select class="form-select" data-mf="isVideo">
              <option value="false" ${!m.isVideo ? 'selected' : ''}>Foto</option>
              <option value="true" ${m.isVideo ? 'selected' : ''}>Vídeo</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Duração (se vídeo)</label>
            <input class="form-input" data-mf="videoDuration" value="${escapeHtml(m.videoDuration || '0:45')}" ${!m.isVideo ? 'disabled style="opacity:.6"' : ''}>
          </div>
          <div class="form-group full">
            <div class="toggle-row">
              <div class="toggle-info"><div class="toggle-title">Aplicar desfoque</div></div>
              <label class="switch"><input type="checkbox" data-mf="blurMedia" ${m.blurMedia !== false ? 'checked' : ''}><span class="slider"></span></label>
            </div>
          </div>
        </div>
      </div>
    `).join('');
    updateTabCounts();
  }

  function syncMediaFromDOM() {
    document.querySelectorAll('#mediaEditorList .item-card').forEach((card) => {
      const idx = Number(card.dataset.mediaIdx);
      if (!editorMedia[idx]) return;
      editorMedia[idx].mediaUrl = card.querySelector('[data-mf="mediaUrl"]').value.trim();
      editorMedia[idx].isVideo = card.querySelector('[data-mf="isVideo"]').value === 'true';
      editorMedia[idx].videoDuration = card.querySelector('[data-mf="videoDuration"]').value.trim();
      editorMedia[idx].blurMedia = card.querySelector('[data-mf="blurMedia"]').checked;
    });
  }

  window.__moveMedia = function (idx, delta) {
    syncMediaFromDOM();
    const target = idx + delta;
    if (target < 0 || target >= editorMedia.length) return;
    const [item] = editorMedia.splice(idx, 1);
    editorMedia.splice(target, 0, item);
    renderMediaEditor();
    setDirty(true);
    updateLivePreview();
  };

  window.__removeMedia = function (idx) {
    syncMediaFromDOM();
    editorMedia.splice(idx, 1);
    renderMediaEditor();
    setDirty(true);
    updateLivePreview();
  };

  async function uploadImageFile(file) {
    if (!file) return null;
    if (isDemoMode || !awsCfg) {
      return URL.createObjectURL(file);
    }
    const nameParts = String(file.name || '').split('.');
    const typeExt = String(file.type || '').split('/')[1]?.split('+')[0] || '';
    const ext = ((nameParts.length > 1 ? nameParts.pop() : '') || typeExt || 'jpg')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '') || 'jpg';
    const contentType = file.type || (ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg');
    const res = await apiFetch('/api/my/upload-url', {
      method: 'POST',
      body: { ext, contentType }
    });
    if (!res.ok || !res.data?.uploadUrl) {
      const msg = res.status === 401
        ? 'Sua sessão expirou. Faça login novamente para enviar imagens.'
        : 'Erro ao gerar URL S3: ' + (res.data?.error || 'tente novamente.');
      toast(msg, 'error');
      return null;
    }
    const put = await fetch(res.data.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: file
    });
    if (!put.ok) {
      toast('Falha ao enviar arquivo para o S3.', 'error');
      return null;
    }
    return res.data.publicUrl;
  }

  window.__uploadPostMedia = async function (input, idx) {
    const file = input.files?.[0];
    if (!file) return;
    toast('Enviando imagem...');
    try {
      const url = await uploadImageFile(file);
      if (url) {
        syncPostsFromDOM();
        editorPosts[idx].mediaUrl = url;
        renderPostsEditor();
        setDirty(true);
        updateLivePreview();
        toast('Imagem enviada!', 'success');
      }
    } finally {
      input.value = '';
    }
  };

  window.__uploadGridMedia = async function (input, idx) {
    const file = input.files?.[0];
    if (!file) return;
    toast('Enviando mídia...');
    try {
      const url = await uploadImageFile(file);
      if (url) {
        syncMediaFromDOM();
        editorMedia[idx].mediaUrl = url;
        renderMediaEditor();
        setDirty(true);
        updateLivePreview();
        toast('Mídia enviada!', 'success');
      }
    } finally {
      input.value = '';
    }
  };

  function collectBuilderConfig() {
    syncPostsFromDOM();
    syncMediaFromDOM();
    const defPP = defaultSiteConfig().postPayment;
    const slug = sanitizeSlug($('edSlug').value);
    const extraAmt = Number($('edPpExtraAmount').value || 12);
    const rawOld = $('edPpUpsellOldPrice')?.value;
    const oldPriceNum = rawOld !== undefined && rawOld !== '' ? Number(rawOld) : defPP.upsellOldPrice;
    const rawTimer = $('edPpUpsellTimer')?.value;
    const timerNum = rawTimer !== undefined && rawTimer !== '' ? Number(rawTimer) : defPP.upsellTimerMinutes;
    const rawBenefits = $('edPpUpsellBenefits')?.value || '';
    const benefitsArr = rawBenefits.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    let rawRedir = ($('edPpRedirect').value || '').trim();
    if (rawRedir && !/^https?:\/\//i.test(rawRedir) && rawRedir[0] !== '/') {
      rawRedir = 'https://' + rawRedir.replace(/^\/+/, '');
    }
    return {
      slug,
      displayName: $('edName').value.trim() || 'Criadora VIP',
      handle: $('edHandle').value.trim() || '@' + (slug || 'criadora'),
      avatarUrl: $('edAvatarUrl').value.trim() || '/exclusiivip/images/perfil.webp',
      bannerUrl: $('edBannerUrl').value.trim() || '/exclusiivip/images/banner.webp',
      bio: $('edBio').value,
      keepBioEmojis: $('edKeepBioEmojis').checked,
      stats: {
        photos: Number($('edStatPhotos').value || 0),
        videos: Number($('edStatVideos').value || 0),
        subscribers: Number($('edStatSubs').value || 0)
      },
      sectionTitle1: $('edSecTitle1').value.trim() || 'Assinaturas',
      sectionTitle2: $('edSecTitle2').value.trim() || 'Assinaturas Especiais',
      keepPlanEmojis: $('edKeepPlanEmojis').checked,
      plans: {
        mensal: {
          label: $('edPlanMensalLabel').value.trim() || 'Plano Mensal',
          price: Number($('edPlanMensalPrice').value || 25),
          enabled: $('edPlanMensalEnabled').checked
        },
        trimestral: {
          label: $('edPlanTrimestralLabel').value.trim() || 'VIP + Chamada de Vídeo',
          price: Number($('edPlanTrimestralPrice').value || 45),
          enabled: $('edPlanTrimestralEnabled').checked
        },
        semestral: {
          label: $('edPlanSemestralLabel').value.trim() || 'Meu WhatsApp Pessoal',
          price: Number($('edPlanSemestralPrice').value || 80),
          enabled: $('edPlanSemestralEnabled').checked
        }
      },
      totalPosts: Number($('edTotalPosts').value || 0),
      posts: editorPosts,
      totalMedia: Number($('edTotalMedia').value || 0),
      useDefaultMediaGrid: $('edUseDefaultMedia').checked,
      mediaGrid: editorMedia,
      postPaymentMode: $('edCustomPostPay').checked ? 'custom' : 'default',
      postPayment: {
        title: $('edPpTitle').value.trim() || defPP.title,
        subtitle: $('edPpSub').value.trim() || defPP.subtitle,
        buttonText: $('edPpBtn').value.trim() || defPP.buttonText,
        redirectUrl: rawRedir || defPP.redirectUrl,
        enableExtraStep: $('edPpExtraStep').checked,
        extraAmount: Number.isFinite(extraAmt) && extraAmt >= 3 ? extraAmt : 12.00,
        upsellBadge: $('edPpUpsellBadge')?.value.trim() || defPP.upsellBadge,
        upsellTitle: $('edPpUpsellTitle')?.value.trim() || defPP.upsellTitle,
        upsellDesc: $('edPpUpsellDesc')?.value.trim() || defPP.upsellDesc,
        upsellBenefits: benefitsArr.length ? benefitsArr : defPP.upsellBenefits,
        upsellOldPrice: Number.isFinite(oldPriceNum) && oldPriceNum >= 0 ? oldPriceNum : defPP.upsellOldPrice,
        upsellButtonText: $('edPpUpsellBtn')?.value.trim() || defPP.upsellButtonText,
        upsellTimerMinutes: Number.isFinite(timerNum) ? Math.max(0, Math.min(60, Math.round(timerNum))) : defPP.upsellTimerMinutes,
        allowSkip: Boolean($('edPpAllowSkip')?.checked)
      }
    };
  }

  function setupBuilderEvents() {
    if (setupBuilderEvents._done) return;
    setupBuilderEvents._done = true;

    document.querySelectorAll('#editorTabs .editor-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#editorTabs .editor-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        ['perfil', 'planos', 'posts', 'midias', 'pos'].forEach((t) => {
          $('etab-' + t).classList.toggle('hidden', t !== btn.dataset.etab);
        });
        if (btn.dataset.etab === 'midias') {
          phonePreviewMode = 'media';
          applyPhonePreviewMode();
        } else if (btn.dataset.etab === 'pos') {
          phonePreviewMode = 'postpay';
          applyPhonePreviewMode();
        } else {
          phonePreviewMode = 'posts';
          applyPhonePreviewMode();
        }
      });
    });

    document.querySelectorAll('#phoneModePills .phone-mode-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        phonePreviewMode = btn.dataset.pmode;
        applyPhonePreviewMode();
      });
    });
    $('pmTabPosts')?.addEventListener('click', () => { phonePreviewMode = 'posts'; applyPhonePreviewMode(); });
    $('pmTabMedia')?.addEventListener('click', () => { phonePreviewMode = 'media'; applyPhonePreviewMode(); });

    $('btnBackToLinks')?.addEventListener('click', () => {
      if (hasUnsavedChanges) {
        openModal({
          title: 'Sair sem salvar?',
          bodyHtml: 'Você possui alterações não salvas neste link. Deseja descartá-las e voltar para Meus Links?',
          actions: [
            { label: 'Continuar editando', className: 'btn btn-secondary btn-sm' },
            { label: 'Voltar para Meus Links', className: 'btn btn-danger btn-sm', onClick: () => { setDirty(false); switchView('links'); } }
          ]
        });
        return;
      }
      switchView('links');
    });

    $('btnBuilderMore')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = $('builderMoreMenu');
      const open = menu.classList.toggle('hidden') === false;
      $('btnBuilderMore').setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.dropdown-wrap')) closeBuilderDropdown();
    });

    $('btnMenuCopyLink')?.addEventListener('click', () => {
      closeBuilderDropdown();
      const slug = sanitizeSlug($('edSlug').value);
      if (slug) window.__copyLink(`${window.location.origin}/${slug}`);
    });

    $('btnDuplicateSite')?.addEventListener('click', () => {
      closeBuilderDropdown();
      duplicateCurrentSite();
    });

    $('btnDeleteSite')?.addEventListener('click', () => {
      closeBuilderDropdown();
      if (currentSiteId) window.__deleteSite(currentSiteId);
    });

    $('btnResetTemplate')?.addEventListener('click', () => {
      closeBuilderDropdown();
      startNewSite();
      toast('Modelo padrão restaurado.', 'info');
    });

    $('btnBannerGoLinks')?.addEventListener('click', () => switchView('links'));
    $('btnBannerCreateAnother')?.addEventListener('click', () => startNewSite());

    // Export / Import JSON
    $('btnExportConfig')?.addEventListener('click', () => {
      closeBuilderDropdown();
      const cfg = collectBuilderConfig();
      const fname = `souprivacy-${cfg.slug || 'modelo'}.json`;
      downloadFile(fname, JSON.stringify(cfg, null, 2), 'application/json');
      toast('Configuração exportada em JSON!', 'success');
    });

    $('fileImportConfig')?.addEventListener('change', async (e) => {
      closeBuilderDropdown();
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object') throw new Error('Arquivo inválido');
        loadConfigIntoForm(parsed.slug || $('edSlug').value, $('edPublished').value !== 'false', parsed);
        setDirty(true);
        syncBuilderHeader();
        toast('Configuração importada! Revise e clique em Salvar.', 'success');
      } catch (err) {
        toast('Arquivo JSON inválido.', 'error');
      } finally {
        e.target.value = '';
      }
    });

    // Bio emoji quick insert
    document.querySelectorAll('#bioEmojiBar .emoji-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ta = $('edBio');
        const emoji = btn.dataset.emoji || '';
        const start = ta.selectionStart ?? ta.value.length;
        const end = ta.selectionEnd ?? ta.value.length;
        ta.value = ta.value.slice(0, start) + emoji + ta.value.slice(end);
        ta.focus();
        ta.selectionStart = ta.selectionEnd = start + emoji.length;
        setDirty(true);
        updateLivePreview();
      });
    });

    $('edUseDefaultMedia').addEventListener('change', (e) => {
      $('customMediaSection').classList.toggle('hidden', e.target.checked);
      setDirty(true);
      updateLivePreview();
    });

    $('edCustomPostPay').addEventListener('change', (e) => {
      $('customPostPayFields').classList.toggle('hidden', !e.target.checked);
      setDirty(true);
      updateLivePreview();
    });

    $('edPpExtraStep')?.addEventListener('change', (e) => {
      $('edPpExtraAmountWrap').classList.toggle('hidden', !e.target.checked);
      setDirty(true);
      updateLivePreview();
    });

    $('edAvatarUrl').addEventListener('input', (e) => { if (e.target.value) $('prevAvatar').src = e.target.value; });
    $('edBannerUrl').addEventListener('input', (e) => { if (e.target.value) $('prevBanner').src = e.target.value; });

    $('fileAvatar').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      toast('Enviando foto de perfil...');
      try {
        const url = await uploadImageFile(file);
        if (url) {
          $('edAvatarUrl').value = url;
          $('prevAvatar').src = url;
          setDirty(true);
          updateLivePreview();
          toast('Foto de perfil atualizada!', 'success');
        }
      } finally {
        e.target.value = '';
      }
    });

    $('fileBanner').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      toast('Enviando banner...');
      try {
        const url = await uploadImageFile(file);
        if (url) {
          $('edBannerUrl').value = url;
          $('prevBanner').src = url;
          setDirty(true);
          updateLivePreview();
          toast('Banner atualizado!', 'success');
        }
      } finally {
        e.target.value = '';
      }
    });

    $('fileBulkMedia')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      toast(`Enviando ${files.length} imagem(ns)...`);
      syncMediaFromDOM();
      let okCount = 0;
      for (const file of files) {
        const url = await uploadImageFile(file);
        if (url) {
          editorMedia.push({ mediaUrl: url, blurMedia: true, isVideo: false, videoDuration: '0:45' });
          okCount++;
        }
      }
      renderMediaEditor();
      setDirty(true);
      updateLivePreview();
      toast(`${okCount} mídia(s) adicionada(s)!`, 'success');
      e.target.value = '';
    });

    $('btnAddPost').addEventListener('click', () => {
      syncPostsFromDOM();
      editorPosts.push({
        mediaUrl: '/exclusiivip/images/post-blur.jpg',
        blurMedia: true,
        isVideo: false,
        videoDuration: '0:42',
        dateLabel: 'Hoje',
        caption: 'Novo conteúdo exclusivo',
        likesCount: 120,
        commentsCount: 8
      });
      renderPostsEditor();
      setDirty(true);
      updateLivePreview();
    });

    $('btnAddMedia').addEventListener('click', () => {
      syncMediaFromDOM();
      editorMedia.push({
        mediaUrl: '/exclusiivip/images/post-blur.jpg',
        blurMedia: true,
        isVideo: false,
        videoDuration: '0:45'
      });
      renderMediaEditor();
      setDirty(true);
      updateLivePreview();
    });

    $('view-builder').addEventListener('input', (e) => {
      if (e.target.matches('[data-pf="mediaUrl"], [data-mf="mediaUrl"]')) {
        const img = e.target.closest('.upload-box')?.querySelector('.upload-preview');
        if (img && e.target.value) img.src = e.target.value;
      }
      setDirty(true);
      syncBuilderHeader();
      updateLivePreview();
    });

    $('view-builder').addEventListener('change', (e) => {
      if (e.target.matches('#fileImportConfig, #fileAvatar, #fileBanner, #fileBulkMedia')) return;
      if (e.target.matches('[data-pf="blurMedia"], [data-mf="blurMedia"]')) {
        const img = e.target.closest('.item-card')?.querySelector('.upload-preview');
        if (img) img.classList.toggle('blurred', e.target.checked);
      }
      if (e.target.matches('[data-pf="isVideo"]')) {
        const dur = e.target.closest('.item-card')?.querySelector('[data-pf="videoDuration"]');
        if (dur) {
          const isVid = e.target.value === 'true';
          dur.disabled = !isVid;
          dur.style.opacity = isVid ? '1' : '.6';
        }
      }
      if (e.target.matches('[data-mf="isVideo"]')) {
        const dur = e.target.closest('.item-card')?.querySelector('[data-mf="videoDuration"]');
        if (dur) {
          const isVid = e.target.value === 'true';
          dur.disabled = !isVid;
          dur.style.opacity = isVid ? '1' : '.6';
        }
      }
      setDirty(true);
      syncBuilderHeader();
      updateLivePreview();
    });

    $('btnSaveSite').addEventListener('click', saveSite);
  }

  async function saveSite() {
    const config = collectBuilderConfig();
    const slug = config.slug;
    if (!slug) {
      toast('Informe o link do site (ex: seunome).', 'warning');
      $('edSlug').focus();
      return;
    }

    // Validate enabled plan prices >= 3
    for (const key of ['mensal', 'trimestral', 'semestral']) {
      const p = config.plans[key];
      if (p.enabled && (!Number.isFinite(p.price) || p.price < 3)) {
        toast(`O valor de "${p.label}" precisa ser no mínimo R$ 3,00.`, 'warning');
        return;
      }
    }

    if (isDemoMode || !awsCfg) {
      const isPub = $('edPublished').value === 'true';
      const nowIso = new Date().toISOString();
      if (currentSiteId) {
        const idx = mySites.findIndex((s) => s.id === currentSiteId);
        if (idx >= 0) {
          mySites[idx] = { ...mySites[idx], slug, config, is_published: isPub, updated_at: nowIso };
        }
      } else {
        const newId = 'demo-site-' + Date.now();
        currentSiteId = newId;
        mySites.unshift({
          id: newId,
          user_id: profile.id,
          slug,
          config,
          is_published: isPub,
          created_at: nowIso,
          updated_at: nowIso
        });
      }
      setDirty(false);
      syncBuilderHeader();
      showPublishedBanner(slug);
      renderDashboardSites();
      renderLinksView();
      populateSiteSelectors();
      toast(`Link salvo (demo) em souprivacy.com/${slug}!`, 'success');
      return;
    }

    const btn = $('btnSaveSite');
    btn.disabled = true;
    btn.textContent = 'Salvando...';

    const existing = mySites.find((s) => s.id === currentSiteId);
    const res = await apiFetch('/api/my/sites', {
      method: 'POST',
      body: {
        id: currentSiteId,
        slug,
        config,
        is_published: $('edPublished').value === 'true',
        created_at: existing?.created_at
      }
    });

    btn.disabled = false;

    if (!res.ok) {
      syncBuilderHeader();
      toast('Erro ao salvar: ' + (res.data?.error || ''), 'error');
      return;
    }

    currentSiteId = res.data.site.id;
    setDirty(false);
    syncBuilderHeader();
    showPublishedBanner(slug);
    toast(`Link publicado em souprivacy.com/${slug}!`, 'success');
    await loadSites();
  }

  // ---------- Gateways (Ordem de Cobrança — Multi-Gateway Ready) ----------
  function getWebhookUrl() {
    return `${awsCfg?.apiBase || window.location.origin}/api/webhook`;
  }

  function gwPrefsStorageKey() {
    const uid = profile?.userId || profile?.id || 'default';
    return `sp_gw_prefs_${uid}`;
  }

  function readGatewayLocalPrefs() {
    try {
      return JSON.parse(localStorage.getItem(gwPrefsStorageKey()) || '{}') || {};
    } catch {
      return {};
    }
  }

  function writeGatewayLocalPrefs(gateways) {
    try {
      const map = {};
      gateways.forEach((g) => {
        map[g.provider] = {
          is_active: g.is_active !== false,
          priority: g.priority || 1,
          scope_mode: g.scope_mode === 'selected' ? 'selected' : 'all',
          site_ids: Array.isArray(g.site_ids) ? g.site_ids : []
        };
      });
      localStorage.setItem(gwPrefsStorageKey(), JSON.stringify(map));
    } catch {}
  }

  function normalizeGatewaysList(serverGateways, legacyWiinpayKey) {
    const localPrefs = readGatewayLocalPrefs();
    const byProvider = {};
    if (Array.isArray(serverGateways)) {
      serverGateways.forEach((g) => {
        if (g?.provider) byProvider[g.provider] = g;
      });
    } else if (legacyWiinpayKey) {
      byProvider.wiinpay = { provider: 'wiinpay', api_key: legacyWiinpayKey };
    }

    const list = GATEWAY_CATALOG.map((meta, idx) => {
      const srv = byProvider[meta.provider];
      const loc = localPrefs[meta.provider] || {};
      const hasSrvMeta = Boolean(srv && srv.scope_mode !== undefined);
      return {
        provider: meta.provider,
        api_key: srv?.api_key || '',
        has_secret: Boolean(srv?.has_secret),
        is_active: hasSrvMeta ? srv.is_active !== false : (loc.is_active !== undefined ? Boolean(loc.is_active) : !meta.isTest),
        priority: hasSrvMeta && Number.isFinite(Number(srv.priority))
          ? Number(srv.priority)
          : (Number.isFinite(Number(loc.priority)) ? Number(loc.priority) : idx + 1),
        scope_mode: hasSrvMeta
          ? (srv.scope_mode === 'selected' ? 'selected' : 'all')
          : (loc.scope_mode === 'selected' ? 'selected' : 'all'),
        site_ids: hasSrvMeta
          ? (Array.isArray(srv.site_ids) ? srv.site_ids : [])
          : (Array.isArray(loc.site_ids) ? loc.site_ids : []),
        updated_at: srv?.updated_at || null
      };
    });

    list.sort((a, b) => a.priority - b.priority);
    list.forEach((g, i) => { g.priority = i + 1; });
    return list;
  }

  function gwIsReady(gw) {
    if (!gw || !gw.api_key || !gw.api_key.trim()) return false;
    return getGatewayMeta(gw.provider).needsSecret ? Boolean(gw.has_secret) : true;
  }

  function getGatewayMeta(provider) {
    return GATEWAY_CATALOG.find((c) => c.provider === provider) || GATEWAY_CATALOG[0];
  }

  function getGatewayLogoSvg(provider) {
    if (provider === 'sandbox') {
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#facc15" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6"/><path d="M10 3v6.5L4.8 18.4A2 2 0 0 0 6.5 21h11a2 2 0 0 0 1.7-2.6L14 9.5V3"/><path d="M8.5 14h7"/></svg>`;
    }
    if (provider === 'xyronpay') {
      return `<img class="gw-logo-cover" src="assets/logo-xyronpay.png?v=20261229k" alt="XyronPay">`;
    }
    if (provider === 'syncpay') {
      return `<img src="assets/logo-syncpay.jpg?v=20261229j" alt="SyncPay">`;
    }
    return `<img class="gw-logo-cover" src="assets/logo-wiinpay.jpg?v=20261229j" alt="WiinPay">`;
  }

  function computeGatewayStats(gw) {
    const allowedIds = gw.scope_mode === 'selected' && Array.isArray(gw.site_ids) ? new Set(gw.site_ids) : null;
    let genCount = 0;
    let paidCount = 0;
    let revenue = 0;
    let lastSaleTs = 0;

    // Build 14-day sparkline buckets
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      days.push({ key, label, paid: 0, rev: 0 });
    }
    const byDay = Object.fromEntries(days.map((d) => [d.key, d]));

    myEvents.forEach((ev) => {
      const evProv = ev.gateway_provider || 'wiinpay';
      if (evProv !== gw.provider) return;
      const sid = ev.siteId || ev.site_id;
      if (allowedIds && sid && !allowedIds.has(sid)) return;

      if (ev.event_type === 'pix_generated') {
        genCount++;
      } else if (ev.event_type === 'pix_paid') {
        const amt = Number(ev.amount || 0);
        paidCount++;
        revenue += amt;
        const ts = new Date(ev.created_at).getTime();
        if (Number.isFinite(ts) && ts > lastSaleTs) lastSaleTs = ts;
        const dayKey = String(ev.created_at || '').slice(0, 10);
        if (byDay[dayKey]) {
          byDay[dayKey].paid += 1;
          byDay[dayKey].rev += amt;
        }
      }
    });

    let lastSaleText = 'sem venda';
    if (lastSaleTs > 0) {
      const dt = new Date(lastSaleTs);
      const dd = dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      const hh = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      lastSaleText = `${dd}, ${hh}`;
    }

    return {
      genCount,
      paidCount,
      revenue,
      conversion: pct(paidCount, genCount),
      lastSaleText,
      hasSales: paidCount > 0,
      spark14: days
    };
  }

  function updateGatewayUIState() {
    const hasActiveReady = myGateways.some((g) => gwIsReady(g) && g.is_active !== false);
    $('dashGatewayAlert')?.classList.toggle('hidden', hasActiveReady);
    $('gatewayWarnBadge')?.classList.toggle('hidden', hasActiveReady);
    updateDashPrimaryGatewayChip();
  }

  function renderGatewaysView() {
    updateGatewayUIState();
    const grid = $('gatewaysGrid');
    if (!grid) return;

    if (myGateways.length === 0) {
      myGateways = normalizeGatewaysList([], '');
    }

    const firstActiveIndex = myGateways.findIndex((g) => gwIsReady(g) && g.is_active !== false);

    const cardsHtml = myGateways.map((gw, idx) => {
      const meta = getGatewayMeta(gw.provider);
      const rank = idx + 1;
      const isPrimarySlot = rank === 1;
      const hasKey = gwIsReady(gw);
      const isPaused = gw.is_active === false;
      const stats = computeGatewayStats(gw);

      const roleLabel = isPrimarySlot ? 'Principal' : `Reserva ${rank - 1}`;
      let roleSub = 'cobra primeiro';
      if (!hasKey) {
        roleSub = meta.isTest ? 'clique em Conectar' : 'aguardando chave API';
      } else if (isPaused) {
        roleSub = 'pausado · não cobra';
      } else if (idx === firstActiveIndex) {
        roleSub = 'cobra primeiro';
      } else {
        roleSub = `assume se o ${rank - 1} falhar`;
      }

      const keySuffix = hasKey ? gw.api_key.trim().slice(-4) : '';
      const keyLabelText = meta.needsSecret ? 'Credenciais' : 'Chave';
      const keyChipHtml = meta.isTest
        ? (hasKey
          ? `<button class="gw-chip ok-key" type="button" onclick="window.__openGatewayModal('${escapeHtml(gw.provider)}')" title="Ajustar tempo de aprovação">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              Aprova em ${escapeHtml(gw.api_key)}s
            </button>`
          : `<button class="gw-chip" type="button" onclick="window.__connectTestGateway()" title="Conectar Gateway de Teste">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 3h6"/><path d="M10 3v6.5L4.8 18.4A2 2 0 0 0 6.5 21h11a2 2 0 0 0 1.7-2.6L14 9.5V3"/></svg>
              Pronto para conectar
            </button>`)
        : (hasKey
          ? `<button class="gw-chip ok-key" type="button" onclick="window.__openGatewayModal('${escapeHtml(gw.provider)}')" title="Alterar chave API">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>
              ${keyLabelText} final ${escapeHtml(keySuffix)}
            </button>`
          : `<button class="gw-chip warn" type="button" onclick="window.__openGatewayModal('${escapeHtml(gw.provider)}')" title="Configurar chave API">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
              ${meta.needsSecret ? 'Credenciais não configuradas' : 'Chave não configurada'}
            </button>`);

      const pausedChipHtml = isPaused && hasKey
        ? `<button class="gw-chip warn" type="button" onclick="window.__toggleGatewayActive('${escapeHtml(gw.provider)}')" title="Clique para reativar">Pausado por você</button>`
        : '';

      const selectedCount = Array.isArray(gw.site_ids) ? gw.site_ids.length : 0;
      const scopeLabel = gw.scope_mode === 'selected'
        ? (selectedCount > 0 ? `${selectedCount} link${selectedCount === 1 ? '' : 's'}` : 'Nenhum link')
        : 'Todos os links';
      const scopeChipHtml = `<button class="gw-chip" type="button" onclick="window.__openGatewayModal('${escapeHtml(gw.provider)}')" title="Escolher em quais links este gateway cobra">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>
        ${escapeHtml(scopeLabel)}
      </button>`;

      const maxSpark = Math.max(1, ...stats.spark14.map((d) => d.paid));
      const sparkBarsHtml = stats.spark14.map((d) => {
        const hasVal = d.paid > 0;
        const hPx = hasVal ? Math.max(7, Math.round((d.paid / maxSpark) * 28)) : 3;
        const tip = `${d.label}: ${d.paid} paga${d.paid === 1 ? '' : 's'} (${brl(d.rev)})`;
        return `<div class="gw-spark-bar ${hasVal ? 'has-val' : ''} ${isPaused ? 'paused' : ''}" style="height:${hPx}px" title="${escapeHtml(tip)}"></div>`;
      }).join('');

      const canMoveUp = idx > 0;
      const canMoveDown = idx < myGateways.length - 1;
      const powerCls = hasKey ? (isPaused ? 'power-off' : 'power-on') : '';
      const powerTitle = !hasKey
        ? 'Configure a chave primeiro'
        : (isPaused ? 'Ativar gateway' : 'Pausar gateway');

      return `
        <article class="gw-card ${isPrimarySlot ? 'is-primary' : ''} ${hasKey ? 'is-ready' : ''} ${isPaused ? 'is-paused' : ''}">
          <div class="gw-card-top">
            <div class="gw-rank-wrap">
              <div class="gw-rank-num">${rank}</div>
              <div class="gw-rank-meta">
                <span class="gw-role-pill ${isPrimarySlot ? 'primary' : ''}">${roleLabel}</span>
                <span class="gw-role-sub">${roleSub}</span>
              </div>
            </div>
            <span class="gw-method-tag">${escapeHtml(meta.method)}</span>
          </div>

          <div class="gw-identity">
            <div class="gw-logo">${getGatewayLogoSvg(gw.provider)}</div>
            <div style="min-width:0">
              <div class="gw-name">${escapeHtml(meta.name)}</div>
              <div class="gw-desc">${escapeHtml(meta.description)}</div>
            </div>
          </div>

          <div class="gw-chips">
            ${pausedChipHtml}
            ${keyChipHtml}
            ${scopeChipHtml}
          </div>

          <div class="gw-divider"></div>

          <div class="gw-stats-grid">
            <div>
              <div class="gw-stat-kicker">Recebido</div>
              <div class="gw-stat-val">${brl(stats.revenue)}</div>
              <div class="gw-stat-sub">${stats.paidCount} ${stats.paidCount === 1 ? 'paga' : 'pagas'}</div>
            </div>
            <div>
              <div class="gw-stat-kicker">Conversão</div>
              <div class="gw-stat-val">${stats.conversion}</div>
              <div class="gw-stat-sub">${stats.genCount} gerado${stats.genCount === 1 ? '' : 's'}</div>
            </div>
            <div>
              <div class="gw-stat-kicker">Última venda</div>
              <div class="gw-stat-val ${stats.hasSales ? '' : 'muted'}">${escapeHtml(stats.lastSaleText)}</div>
              <div class="gw-stat-sub">${stats.hasSales ? `ticket ${brl(stats.revenue / stats.paidCount)}` : 'aguardando'}</div>
            </div>
          </div>

          <div class="gw-spark-row">
            <span class="gw-spark-label">Últimos 14 dias</span>
            <div class="gw-spark-bars">${sparkBarsHtml}</div>
          </div>

          <div class="gw-card-footer">
            <div class="gw-order-group" title="Alterar ordem de prioridade">
              <button class="gw-order-btn" type="button" onclick="window.__moveGatewayOrder('${escapeHtml(gw.provider)}', -1)" ${canMoveUp ? '' : 'disabled'} aria-label="Subir prioridade">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m18 15-6-6-6 6"/></svg>
              </button>
              <button class="gw-order-btn" type="button" onclick="window.__moveGatewayOrder('${escapeHtml(gw.provider)}', 1)" ${canMoveDown ? '' : 'disabled'} aria-label="Descer prioridade">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m6 9 6 6 6-6"/></svg>
              </button>
            </div>

            <div class="gw-footer-actions">
              ${meta.dashboardUrl ? `<a class="gw-square-btn" href="${escapeHtml(meta.dashboardUrl)}" target="_blank" rel="noopener" title="Abrir painel ${escapeHtml(meta.name)}" aria-label="Abrir painel ${escapeHtml(meta.name)}">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </a>` : ''}
              ${meta.isTest && !hasKey
                ? `<button class="gw-config-btn primary-connect" type="button" onclick="window.__connectTestGateway()">Conectar</button>`
                : `<button class="gw-config-btn" type="button" onclick="window.__openGatewayModal('${escapeHtml(gw.provider)}')">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>
                Configurar
              </button>`}
              <button class="gw-square-btn ${powerCls}" type="button" onclick="window.__toggleGatewayActive('${escapeHtml(gw.provider)}')" title="${escapeHtml(powerTitle)}" aria-label="${escapeHtml(powerTitle)}">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></svg>
              </button>
            </div>
          </div>
        </article>`;
    }).join('');

    const nextRank = myGateways.length + 1;
    const reserveSlotHtml = `
      <div class="gw-slot-card">
        <div class="gw-card-top" style="margin-bottom:0">
          <div class="gw-rank-wrap">
            <div class="gw-rank-num">${nextRank}</div>
            <div class="gw-rank-meta">
              <span class="gw-role-pill">Reserva ${nextRank - 1}</span>
              <span class="gw-role-sub">assume se o ${nextRank - 1} falhar</span>
            </div>
          </div>
          <span class="gw-method-tag">PIX</span>
        </div>

        <div class="gw-slot-center">
          <div class="gw-slot-plus">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
          </div>
          <div class="gw-slot-title">Novos gateways em breve</div>
          <div class="gw-slot-desc">Outros gateways PIX serão liberados aqui para funcionar como reserva automática (fallback) na sua ordem de cobrança.</div>
        </div>

        <div style="text-align:center">
          <span class="status-pill neutral">Arquitetura multi-gateway pronta</span>
        </div>
      </div>`;

    grid.innerHTML = cardsHtml + reserveSlotHtml;
  }

  function renderGatewayModalChecklist(selectedIds) {
    const wrap = $('gwLinksChecklist');
    if (!wrap) return;
    const selectedSet = new Set(Array.isArray(selectedIds) ? selectedIds : []);

    if (mySites.length === 0) {
      wrap.innerHTML = '<div class="form-hint" style="padding:10px 4px">Nenhum link criado ainda. Crie um link em "Criar Novo Link" ou mantenha "Todos os links".</div>';
      updateGatewayScopeCount();
      return;
    }

    wrap.innerHTML = mySites.map((s) => {
      const name = s.config?.displayName || s.slug;
      const avatar = s.config?.avatarUrl || '/exclusiivip/images/perfil.webp';
      const checked = selectedSet.has(s.id) ? 'checked' : '';
      const isPub = s.is_published !== false;
      return `
        <label class="gw-link-check-item">
          <input type="checkbox" data-gw-site="${escapeHtml(s.id)}" ${checked}>
          <img class="gw-link-check-av" src="${escapeHtml(avatar)}" alt="">
          <div class="gw-link-check-meta">
            <div class="gw-link-check-name">${escapeHtml(name)}</div>
            <div class="gw-link-check-slug">souprivacy.com/${escapeHtml(s.slug)}</div>
          </div>
          <span class="status-pill ${isPub ? 'approved' : 'pending'}">${isPub ? 'Publicado' : 'Rascunho'}</span>
        </label>`;
    }).join('');
    updateGatewayScopeCount();
  }

  function updateGatewayScopeCount() {
    const checks = Array.from(document.querySelectorAll('#gwLinksChecklist input[type="checkbox"]'));
    const checkedCount = checks.filter((c) => c.checked).length;
    const el = $('gwScopeSelectedCount');
    if (el) {
      el.textContent = checks.length === 0
        ? 'Nenhum link criado ainda.'
        : `${checkedCount} de ${checks.length} link${checks.length === 1 ? '' : 's'} selecionado${checkedCount === 1 ? '' : 's'}`;
    }
    const toggleBtn = $('btnGwSelectAllLinks');
    if (toggleBtn) {
      toggleBtn.textContent = checks.length > 0 && checkedCount === checks.length ? 'Desmarcar todos' : 'Marcar todos';
    }
  }

  function applyGatewayModalScope(scope) {
    gwModalScope = scope === 'selected' ? 'selected' : 'all';
    document.querySelectorAll('#gwScopeSwitch .gw-scope-btn').forEach((b) => {
      const active = b.dataset.scope === gwModalScope;
      b.classList.toggle('active', active);
      b.setAttribute('aria-checked', String(active));
    });
    $('gwScopeNoteAll')?.classList.toggle('hidden', gwModalScope !== 'all');
    $('gwScopeLinksWrap')?.classList.toggle('hidden', gwModalScope !== 'selected');
  }

  function closeGatewayModal() {
    $('gatewayConfigModal')?.classList.add('hidden');
    editingGatewayProvider = null;
  }

  window.__openGatewayModal = function (provider) {
    const gw = myGateways.find((g) => g.provider === provider) || myGateways[0];
    if (!gw) return;
    const meta = getGatewayMeta(gw.provider);
    editingGatewayProvider = gw.provider;

    $('gwModalTitle').textContent = `Editar ${meta.name}`;
    $('gwModalSub').textContent = 'Configure sua chave API e escolha em quais links ela recebe';
    $('gwModalLogo').innerHTML = getGatewayLogoSvg(gw.provider);

    const apiInput = $('gwModalApiKey');
    apiInput.type = meta.isTest ? 'number' : 'password';
    apiInput.value = gw.api_key || (meta.isTest ? (meta.defaultKey || '3') : '');
    apiInput.placeholder = meta.keyPlaceholder;
    $('btnToggleGwModalKey')?.classList.toggle('hidden', Boolean(meta.isTest));
    $('gwModalWebhookUrl')?.closest('.form-group')?.classList.toggle('hidden', Boolean(meta.isTest));
    const keyLabelEl = document.querySelector('label[for="gwModalApiKey"]');
    if (keyLabelEl) keyLabelEl.textContent = meta.keyLabel;
    const secGroup = $('gwSecretGroup');
    if (secGroup) {
      secGroup.classList.toggle('hidden', !meta.needsSecret);
      const secInput = $('gwModalApiSecret');
      secInput.type = 'password';
      secInput.value = '';
      secInput.placeholder = gw.has_secret ? '•••••••• (já salvo — deixe vazio para manter)' : (meta.secretPlaceholder || '');
      const secLabel = document.querySelector('label[for="gwModalApiSecret"]');
      if (secLabel) secLabel.textContent = meta.secretLabel || 'Client Secret';
    }
    $('gwModalWebhookUrl').value = getWebhookUrl();
    $('gwModalKeyHint').textContent = meta.webhookHint
      ? (gw.api_key ? `Chave atual termina em ····${gw.api_key.slice(-4)}. ${meta.webhookHint}` : meta.webhookHint)
      : (gw.api_key
        ? `Chave atual termina em ····${gw.api_key.slice(-4)}. A posição na ordem de cobrança muda pelas setas do cartão.`
        : `O dinheiro cai diretamente na sua conta da ${meta.name}. A posição na ordem de cobrança muda pelas setas do cartão.`);

    $('gwModalActive').checked = gw.is_active !== false;
    renderGatewayModalChecklist(gw.site_ids);
    applyGatewayModalScope(gw.scope_mode);

    $('gatewayConfigModal').classList.remove('hidden');
  };

  window.__connectTestGateway = async function () {
    const gw = myGateways.find((g) => g.provider === 'sandbox');
    if (!gw) return;
    const payload = {
      provider: 'sandbox',
      api_key: gw.api_key || '3',
      is_active: true,
      priority: gw.priority || myGateways.length,
      scope_mode: gw.scope_mode || 'all',
      site_ids: Array.isArray(gw.site_ids) ? gw.site_ids : []
    };
    if (!isDemoMode && awsCfg) {
      const res = await apiFetch('/api/my/gateway', { method: 'POST', body: payload });
      if (!res.ok) {
        toast('Erro ao conectar Gateway de Teste: ' + (res.data?.error || ''), 'error');
        return;
      }
    }
    Object.assign(gw, payload, { updated_at: new Date().toISOString() });
    writeGatewayLocalPrefs(myGateways);
    renderGatewaysView();
    toast('Gateway de Teste conectado! Suba ele com ↑ para testar seus checkouts.', 'success');
  };

  window.__toggleGatewayActive = async function (provider) {
    const gw = myGateways.find((g) => g.provider === provider);
    if (!gw) return;
    if (!gwIsReady(gw)) {
      toast('Configure suas credenciais primeiro para ativar o gateway.', 'warning');
      window.__openGatewayModal(provider);
      return;
    }
    const nextActive = gw.is_active === false;
    gw.is_active = nextActive;
    writeGatewayLocalPrefs(myGateways);
    renderGatewaysView();

    if (!isDemoMode && awsCfg) {
      const res = await apiFetch('/api/my/gateway', {
        method: 'POST',
        body: {
          provider: gw.provider,
          is_active: gw.is_active,
          priority: gw.priority,
          scope_mode: gw.scope_mode,
          site_ids: gw.site_ids
        }
      });
      if (!res.ok) {
        gw.is_active = !nextActive;
        writeGatewayLocalPrefs(myGateways);
        renderGatewaysView();
        toast('Erro ao atualizar status do gateway.', 'error');
        return;
      }
    }

    const meta = getGatewayMeta(gw.provider);
    toast(nextActive ? `${meta.name} ativado para novas cobranças PIX!` : `${meta.name} pausado.`, nextActive ? 'success' : 'info');
  };

  window.__moveGatewayOrder = async function (provider, delta) {
    const idx = myGateways.findIndex((g) => g.provider === provider);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= myGateways.length) return;
    const [moved] = myGateways.splice(idx, 1);
    myGateways.splice(target, 0, moved);
    myGateways.forEach((g, i) => { g.priority = i + 1; });
    writeGatewayLocalPrefs(myGateways);
    renderGatewaysView();

    if (!isDemoMode && awsCfg) {
      await apiFetch('/api/my/gateway', {
        method: 'POST',
        body: { action: 'reorder', order: myGateways.map((g) => g.provider) }
      }).catch(() => {});
    }
    toast('Ordem de cobrança atualizada!', 'success');
  };

  async function loadGateway() {
    const res = await apiFetch('/api/my/gateway');
    if (res.ok) {
      gwBackendSupportsMulti = Array.isArray(res.data?.gateways);
      myGateways = normalizeGatewaysList(res.data?.gateways, res.data?.api_key || '');
    } else {
      gwBackendSupportsMulti = true;
      myGateways = normalizeGatewaysList([], '');
    }
    $('gwBackendSyncAlert')?.classList.toggle('hidden', isDemoMode || gwBackendSupportsMulti);
    renderGatewaysView();
  }

  function openGatewayGuideModal() {
    openModal({
      title: 'Como configurar seus gateways PIX',
      bodyHtml: `
        <div class="step-list" style="margin-top:4px">
          <div class="step-item">
            <span class="step-num">1</span>
            <div><strong>WiinPay:</strong> copie sua <code>api_key</code> na área de API da WiinPay e cole em <strong>Configurar</strong>. O webhook é enviado automaticamente.</div>
          </div>
          <div class="step-item">
            <span class="step-num">2</span>
            <div><strong>SyncPay:</strong> gere o par <code>client_id</code> + <code>client_secret</code> no painel da SyncPay e cole em <strong>Configurar</strong>. O webhook é enviado automaticamente.</div>
          </div>
          <div class="step-item">
            <span class="step-num">3</span>
            <div><strong>XyronPay:</strong> em <strong>Wallet › API</strong> crie uma chave (<code>xyp_live_...</code>) com <code>charges:write</code> e <code>charges:read</code>, e cadastre o webhook abaixo para o evento <code>charge.paid</code>.</div>
          </div>
          <div class="step-item">
            <span class="step-num">4</span>
            <div>Use as setas <strong>↑ / ↓</strong> nos cartões para definir a ordem de cobrança e o fallback automático. Webhook: <code>${escapeHtml(getWebhookUrl())}</code></div>
          </div>
        </div>`,
      actions: [
        { label: 'Copiar Webhook', className: 'btn btn-secondary btn-sm', close: false, onClick: () => window.__copyLink(getWebhookUrl()) },
        { label: 'Entendi', className: 'btn btn-primary btn-sm' }
      ]
    });
  }

  function setupGatewayEvents() {
    if (setupGatewayEvents._done) return;
    setupGatewayEvents._done = true;

    $('btnCopyWebhook')?.addEventListener('click', () => window.__copyLink(getWebhookUrl()));
    $('btnModalCopyWebhook')?.addEventListener('click', () => window.__copyLink(getWebhookUrl()));
    $('btnGatewayGuide')?.addEventListener('click', openGatewayGuideModal);

    $('gwModalCloseBtn')?.addEventListener('click', closeGatewayModal);
    $('gwModalCancelBtn')?.addEventListener('click', closeGatewayModal);
    $('gatewayConfigModal')?.addEventListener('click', (e) => {
      if (e.target === $('gatewayConfigModal')) closeGatewayModal();
    });

    $('btnToggleGwModalSecret')?.addEventListener('click', () => {
      const inp = $('gwModalApiSecret');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });
    $('btnToggleGwModalKey')?.addEventListener('click', () => {
      const inp = $('gwModalApiKey');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    document.querySelectorAll('#gwScopeSwitch .gw-scope-btn').forEach((btn) => {
      btn.addEventListener('click', () => applyGatewayModalScope(btn.dataset.scope));
    });

    $('gwLinksChecklist')?.addEventListener('change', updateGatewayScopeCount);
    $('btnGwSelectAllLinks')?.addEventListener('click', () => {
      const checks = Array.from(document.querySelectorAll('#gwLinksChecklist input[type="checkbox"]'));
      const allChecked = checks.length > 0 && checks.every((c) => c.checked);
      checks.forEach((c) => { c.checked = !allChecked; });
      updateGatewayScopeCount();
    });

    $('btnSaveGatewayModal')?.addEventListener('click', async () => {
      const provider = editingGatewayProvider || 'wiinpay';
      const gw = myGateways.find((g) => g.provider === provider);
      if (!gw) return;

      const gMeta = getGatewayMeta(provider);
      const apiKey = $('gwModalApiKey').value.trim();
      if (!apiKey) {
        toast(`Cole ${gMeta.needsSecret ? 'o Client ID' : 'sua API Key'} da ${gMeta.name}.`, 'warning');
        $('gwModalApiKey').focus();
        return;
      }
      const apiSecret = gMeta.needsSecret ? $('gwModalApiSecret').value.trim() : '';
      if (gMeta.needsSecret && !apiSecret && !gw.has_secret) {
        toast(`Cole o Client Secret da ${gMeta.name}.`, 'warning');
        $('gwModalApiSecret').focus();
        return;
      }

      const isActive = $('gwModalActive').checked;
      const selectedSiteIds = gwModalScope === 'selected'
        ? Array.from(document.querySelectorAll('#gwLinksChecklist input[type="checkbox"]:checked')).map((c) => c.dataset.gwSite)
        : [];

      if (gwModalScope === 'selected' && mySites.length > 0 && selectedSiteIds.length === 0) {
        toast('Selecione pelo menos um link ou escolha "Todos os links".', 'warning');
        return;
      }

      const payload = {
        provider,
        api_key: apiKey,
        is_active: isActive,
        priority: gw.priority || 1,
        scope_mode: gwModalScope,
        site_ids: selectedSiteIds,
        ...(apiSecret ? { api_secret: apiSecret } : {})
      };

      if (!isDemoMode && awsCfg) {
        const btn = $('btnSaveGatewayModal');
        btn.disabled = true;
        btn.textContent = 'Salvando...';
        const res = await apiFetch('/api/my/gateway', { method: 'POST', body: payload });
        btn.disabled = false;
        btn.textContent = 'Salvar';
        if (!res.ok) {
          toast('Erro ao salvar gateway: ' + (res.data?.error || ''), 'error');
          return;
        }
      }

      const { api_secret: _s, ...payloadSafe } = payload;
      Object.assign(gw, payloadSafe, { has_secret: gMeta.needsSecret ? (Boolean(apiSecret) || gw.has_secret) : false, updated_at: new Date().toISOString() });
      writeGatewayLocalPrefs(myGateways);
      renderGatewaysView();
      closeGatewayModal();
      toast(`${getGatewayMeta(provider).name} configurado com sucesso!`, 'success');
    });
  }

  // ---------- Métricas ----------
  async function loadMetrics() {
    if (isDemoMode) {
      renderMetrics();
      renderGatewaysView();
      return;
    }
    const res = await apiFetch('/api/my/metrics', { silentAuth: true });
    if (res.ok) {
      myEvents = res.data?.events || [];
      renderMetrics();
      renderDashboardSites();
      renderLinksView();
      renderGatewaysView();
    }
  }

  function filterEventsByPeriod(events, period) {
    if (period === 'all') return events;
    const now = Date.now();
    let cutoff = 0;
    if (period === 'today') {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      cutoff = d.getTime();
    } else if (period === '7d') {
      cutoff = now - 7 * 86400000;
    } else if (period === '30d') {
      cutoff = now - 30 * 86400000;
    }
    return events.filter((e) => new Date(e.created_at).getTime() >= cutoff);
  }

  function getFilteredMetricsEvents() {
    const filterSite = $('metricsSiteFilter')?.value || 'all';
    const filterPeriod = $('metricsPeriodFilter')?.value || 'all';
    let list = filterEventsByPeriod(myEvents, filterPeriod);
    if (filterSite !== 'all') {
      list = list.filter((e) => (e.siteId || e.site_id) === filterSite);
    }
    return list;
  }

  function renderMetrics() {
    // Overall dashboard KPIs (real events only — excludes sandbox test transactions)
    let views = 0, clicks = 0, pixGen = 0, pixPaid = 0, revenue = 0;
    myEvents.forEach((e) => {
      if (e.event_type === 'pageview') views++;
      else if (e.event_type === 'click') clicks++;
      else if (e.gateway_provider === 'sandbox') return;
      else if (e.event_type === 'pix_generated') pixGen++;
      else if (e.event_type === 'pix_paid') {
        pixPaid++;
        revenue += Number(e.amount || 0);
      }
    });

    if ($('kpiViews')) $('kpiViews').textContent = views;
    if ($('kpiCtrHint')) $('kpiCtrHint').textContent = `CTR de planos: ${pct(clicks, views)}`;
    if ($('kpiClicks')) $('kpiClicks').textContent = clicks;
    if ($('kpiCheckoutRate')) $('kpiCheckoutRate').textContent = `Início de checkout: ${pct(pixGen, clicks)}`;
    if ($('kpiPixGen')) $('kpiPixGen').textContent = pixGen;
    if ($('kpiPixPaidHint')) $('kpiPixPaidHint').textContent = `${pixPaid} confirmados`;
    if ($('kpiRevenue')) $('kpiRevenue').textContent = brl(revenue);
    const ticket = pixPaid > 0 ? revenue / pixPaid : 0;
    if ($('kpiConversion')) $('kpiConversion').textContent = `Conversão PIX: ${pct(pixPaid, pixGen)} · Ticket: ${brl(ticket)}`;

    renderNewDashboard();
    renderDashboardCharts(myEvents);

    // Metrics view (filtered by period + site; real sales KPIs exclude sandbox)
    const filtered = getFilteredMetricsEvents();
    let fViews = 0, fClicks = 0, fGen = 0, fPaid = 0, fRev = 0;
    const bySite = {};
    const byPlan = {};

    filtered.forEach((e) => {
      const sid = e.siteId || e.site_id || 'unknown';
      if (!bySite[sid]) bySite[sid] = { views: 0, gen: 0, paid: 0, rev: 0 };

      if (e.event_type === 'pageview') { fViews++; bySite[sid].views++; }
      else if (e.event_type === 'click') { fClicks++; }
      else if (e.gateway_provider === 'sandbox') return;
      else if (e.event_type === 'pix_generated') { fGen++; bySite[sid].gen++; }
      else if (e.event_type === 'pix_paid') {
        const amt = Number(e.amount || 0);
        fPaid++;
        fRev += amt;
        bySite[sid].paid++;
        bySite[sid].rev += amt;
        const pk = e.plan_key || 'outros';
        if (!byPlan[pk]) byPlan[pk] = { count: 0, rev: 0 };
        byPlan[pk].count++;
        byPlan[pk].rev += amt;
      }
    });

    $('mViews').textContent = fViews;
    $('mClicks').textContent = fClicks;
    $('mCtrHint').textContent = `CTR: ${pct(fClicks, fViews)}`;
    $('mPixGen').textContent = fGen;
    $('mCheckoutHint').textContent = `Checkout: ${pct(fGen, fClicks)}`;
    $('mPixPaid').textContent = fPaid;
    $('mConvHint').textContent = `Conversão: ${pct(fPaid, fGen)}`;
    $('mRevenue').textContent = brl(fRev);
    $('mTicketHint').textContent = `Ticket médio: ${brl(fPaid > 0 ? fRev / fPaid : 0)}`;

    const nowStr = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    $('metricsUpdatedAt').textContent = `Última atualização às ${nowStr} · ${autoRefreshEnabled ? 'atualizando a cada 10s' : 'atualização automática pausada'}`;

    // Site breakdown
    const siteBreakEl = $('metricsSiteBreakdown');
    const siteEntries = Object.entries(bySite).sort((a, b) => b[1].rev - a[1].rev);
    if (!siteEntries.length) {
      siteBreakEl.innerHTML = '<div class="form-hint" style="padding:12px 0">Sem dados para o período selecionado.</div>';
    } else {
      siteBreakEl.innerHTML = siteEntries.slice(0, 6).map(([sid, st]) => {
        const site = mySites.find((s) => s.id === sid);
        const label = site ? `${site.config?.displayName || site.slug} (/${site.slug})` : sid;
        return `<div class="breakdown-row">
          <div>
            <div class="breakdown-title">${escapeHtml(label)}</div>
            <div class="breakdown-sub">${st.views} views · ${st.gen} PIX ger. · ${st.paid} pagos (${pct(st.paid, st.gen)})</div>
          </div>
          <div class="breakdown-val">${brl(st.rev)}</div>
        </div>`;
      }).join('');
    }

    // Plan breakdown
    const planNames = {
      mensal: 'Plano Mensal (Principal)',
      trimestral: 'Plano Especial 1',
      semestral: 'Plano Especial 2',
      extra12: 'Oferta de Upsell (Etapa 2)',
      outros: 'Outros'
    };
    const planBreakEl = $('metricsPlanBreakdown');
    const planEntries = Object.entries(byPlan).sort((a, b) => b[1].rev - a[1].rev);
    if (!planEntries.length) {
      planBreakEl.innerHTML = '<div class="form-hint" style="padding:12px 0">Nenhum pagamento PIX confirmado neste período.</div>';
    } else {
      planBreakEl.innerHTML = planEntries.map(([pk, st]) => `
        <div class="breakdown-row">
          <div>
            <div class="breakdown-title">${escapeHtml(planNames[pk] || pk)}</div>
            <div class="breakdown-sub">${st.count} venda${st.count === 1 ? '' : 's'} confirmada${st.count === 1 ? '' : 's'}</div>
          </div>
          <div class="breakdown-val">${brl(st.rev)}</div>
        </div>`).join('');
    }

    // Events table
    const tableEvents = metricsTypeFilter === 'all'
      ? filtered
      : filtered.filter((e) => e.event_type === metricsTypeFilter);

    $('metricsEventsCount').textContent = `${tableEvents.length} evento${tableEvents.length === 1 ? '' : 's'}`;

    const badgeMap = {
      pageview: '<span class="status-pill info">Visualização</span>',
      click: '<span class="status-pill neutral">Clique no plano</span>',
      pix_generated: '<span class="status-pill pending">PIX gerado</span>',
      pix_paid: '<span class="status-pill approved">PIX confirmado</span>'
    };

    const body = $('metricsEventsBody');
    if (tableEvents.length === 0) {
      body.innerHTML = '<tr><td colspan="5"><div class="empty-state"><div class="empty-state-title">Nenhum evento encontrado</div><div>Ajuste os filtros ou aguarde novos acessos.</div></div></td></tr>';
      return;
    }

    body.innerHTML = tableEvents.slice(0, 80).map((e) => {
      const sid = e.siteId || e.site_id;
      const site = mySites.find((s) => s.id === sid);
      const dt = new Date(e.created_at);
      const time = dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' +
        dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const testTag = e.gateway_provider === 'sandbox' ? ' <span class="status-pill neutral" style="margin-left:4px">Teste</span>' : '';
      return `<tr>
        <td>${time}</td>
        <td>${badgeMap[e.event_type] || escapeHtml(e.event_type)}${testTag}</td>
        <td>/${escapeHtml(site?.slug || '-')}</td>
        <td>${escapeHtml(e.plan_key || '-')}</td>
        <td><strong>${e.amount ? brl(e.amount) : '-'}</strong></td>
      </tr>`;
    }).join('');
  }

  function exportMetricsCsv() {
    const filtered = getFilteredMetricsEvents();
    const list = metricsTypeFilter === 'all'
      ? filtered
      : filtered.filter((e) => e.event_type === metricsTypeFilter);
    const rows = [['Data/Hora', 'Evento', 'Site', 'Plano', 'Valor (BRL)']];
    list.forEach((e) => {
      const sid = e.siteId || e.site_id;
      const site = mySites.find((s) => s.id === sid);
      rows.push([
        e.created_at || '',
        e.event_type || '',
        site?.slug || '',
        e.plan_key || '',
        e.amount ? Number(e.amount).toFixed(2) : ''
      ]);
    });
    const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
    downloadFile(`souprivacy-metricas-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8;');
    toast('Relatório CSV exportado!', 'success');
  }

  function setupMetricsEvents() {
    if (setupMetricsEvents._done) return;
    setupMetricsEvents._done = true;

    $('metricsSiteFilter').addEventListener('change', renderMetrics);
    $('metricsPeriodFilter').addEventListener('change', renderMetrics);
    $('btnRefreshMetrics').addEventListener('click', () => {
      loadMetrics();
      toast('Métricas atualizadas!', 'success');
    });
    $('btnExportMetricsCsv')?.addEventListener('click', exportMetricsCsv);
    $('btnToggleAutoRefresh')?.addEventListener('click', () => {
      autoRefreshEnabled = !autoRefreshEnabled;
      $('btnToggleAutoRefresh').textContent = `Ao vivo: ${autoRefreshEnabled ? 'ON' : 'OFF'}`;
      $('metricsLiveDot').style.opacity = autoRefreshEnabled ? '1' : '0.25';
      renderMetrics();
    });

    document.querySelectorAll('#metricsTypeFilter .filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#metricsTypeFilter .filter-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        metricsTypeFilter = btn.dataset.etype;
        renderMetrics();
      });
    });
  }

  // ---------- Administração (Super Admin) ----------
  async function loadAdminPanel() {
    if (profile?.role !== 'admin') return;
    if (isDemoMode) {
      renderAdminPanel();
      return;
    }
    const res = await apiFetch('/api/admin');
    if (!res.ok) return;
    adminUsersCache = res.data?.users || [];
    adminMetricsCache = res.data?.metricsByUser || {};
    renderAdminPanel();
  }

  function renderAdminPanel() {
    const users = adminUsersCache;
    const metricsByUser = adminMetricsCache;

    const pending = users.filter((u) => u.status === 'pending').length;
    const approved = users.filter((u) => u.status === 'approved').length;
    const rejected = users.filter((u) => u.status === 'rejected').length;

    let totalSites = 0, totalPaid = 0, totalRev = 0;
    Object.values(metricsByUser).forEach((m) => {
      totalSites += Number(m.sites || 0);
      totalPaid += Number(m.pix_paid || 0);
      totalRev += Number(m.revenue || 0);
    });

    $('admTotalUsers').textContent = users.length;
    $('admUsersBreakdown').textContent = `${approved} aprovados · ${rejected} recusados`;
    $('admPendingUsers').textContent = pending;
    $('admTotalSites').textContent = totalSites;
    $('admTotalPixPaid').textContent = `${totalPaid} PIX confirmados`;
    $('admTotalRevenue').textContent = brl(totalRev);

    const badge = $('pendingCountBadge');
    if (pending > 0) {
      badge.textContent = pending;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }

    // Filter + Search + Sort
    const q = ($('adminUserSearch')?.value || '').trim().toLowerCase();
    const sortBy = $('adminUserSort')?.value || 'pending_first';

    let list = users.filter((u) => {
      if (adminStatusFilter !== 'all' && u.status !== adminStatusFilter) return false;
      if (q) {
        const hay = `${u.full_name || ''} ${u.email || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const statusOrder = { pending: 0, approved: 1, rejected: 2 };
    list.sort((a, b) => {
      const ma = metricsByUser[a.id] || {};
      const mb = metricsByUser[b.id] || {};
      if (sortBy === 'pending_first') {
        const diff = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
        if (diff !== 0) return diff;
        return Number(mb.revenue || 0) - Number(ma.revenue || 0);
      }
      if (sortBy === 'revenue_desc') return Number(mb.revenue || 0) - Number(ma.revenue || 0);
      if (sortBy === 'paid_desc') return Number(mb.pix_paid || 0) - Number(ma.pix_paid || 0);
      if (sortBy === 'sites_desc') return Number(mb.sites || 0) - Number(ma.sites || 0);
      return String(a.full_name || a.email || '').localeCompare(String(b.full_name || b.email || ''), 'pt-BR');
    });

    $('admFilteredCount').textContent = `${list.length} de ${users.length}`;

    const body = $('adminUsersBody');
    if (list.length === 0) {
      body.innerHTML = '<tr><td colspan="9"><div class="empty-state"><div class="empty-state-title">Nenhum usuário encontrado</div><div>Ajuste a busca ou o filtro de status.</div></div></td></tr>';
      return;
    }

    body.innerHTML = list.map((u) => {
      const m = metricsByUser[u.id] || {};
      const pillCls = u.status === 'approved' ? 'approved' : (u.status === 'rejected' ? 'rejected' : 'pending');
      const pillTxt = u.status === 'approved' ? 'Aprovado' : (u.status === 'rejected' ? 'Recusado' : 'Pendente');
      const conv = pct(m.pix_paid || 0, m.pix_generated || 0);
      return `<tr>
        <td>
          <div class="site-cell-name">
            ${escapeHtml(u.full_name || '-')}
            ${u.role === 'admin' ? '<span class="role-chip" style="margin-left:5px">Admin</span>' : ''}
          </div>
          <div class="site-cell-handle">${escapeHtml(u.email)}</div>
        </td>
        <td><span class="status-pill ${pillCls}">${pillTxt}</span></td>
        <td>${m.sites || 0}</td>
        <td>${m.clicks || 0}</td>
        <td>${m.pix_generated || 0}</td>
        <td>${m.pix_paid || 0}</td>
        <td>${conv}</td>
        <td><strong>${brl(m.revenue || 0)}</strong></td>
        <td>
          <div style="display:flex;gap:5px;flex-wrap:wrap">
            <button class="btn btn-secondary btn-xs" type="button" onclick="window.__inspectAdminUser('${escapeHtml(u.id)}')">Detalhes</button>
            ${u.status !== 'approved' ? `<button class="btn btn-success btn-xs" type="button" onclick="window.__confirmUserStatus('${escapeHtml(u.id)}','approved')">Aprovar</button>` : ''}
            ${u.status !== 'rejected' && u.role !== 'admin' ? `<button class="btn btn-danger btn-xs" type="button" onclick="window.__confirmUserStatus('${escapeHtml(u.id)}','rejected')">Recusar</button>` : ''}
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  window.__inspectAdminUser = function (userId) {
    const u = adminUsersCache.find((x) => x.id === userId);
    if (!u) return;
    const m = adminMetricsCache[u.id] || {};
    const created = u.created_at ? new Date(u.created_at).toLocaleDateString('pt-BR') : '-';
    const ticket = m.pix_paid > 0 ? (m.revenue || 0) / m.pix_paid : 0;
    const actions = [{ label: 'Fechar', className: 'btn btn-secondary btn-sm' }];
    if (u.status !== 'approved') {
      actions.push({
        label: 'Aprovar usuário',
        className: 'btn btn-success btn-sm',
        onClick: () => executeUserStatusChange(u.id, 'approved')
      });
    }
    if (u.status !== 'rejected' && u.role !== 'admin') {
      actions.push({
        label: 'Recusar acesso',
        className: 'btn btn-danger btn-sm',
        onClick: () => executeUserStatusChange(u.id, 'rejected')
      });
    }
    openModal({
      title: u.full_name || u.email,
      bodyHtml: `
        <div><strong>E-mail:</strong> ${escapeHtml(u.email)}</div>
        <div style="margin-top:4px"><strong>Cadastro:</strong> ${created} · <strong>Perfil:</strong> ${u.role === 'admin' ? 'Super Admin' : 'Criador'}</div>
        <div class="detail-grid">
          <div class="detail-box"><div class="detail-box-label">Sites criados</div><div class="detail-box-val">${m.sites || 0}</div></div>
          <div class="detail-box"><div class="detail-box-label">Visualizações</div><div class="detail-box-val">${m.pageviews || 0}</div></div>
          <div class="detail-box"><div class="detail-box-label">Cliques nos planos</div><div class="detail-box-val">${m.clicks || 0}</div></div>
          <div class="detail-box"><div class="detail-box-label">PIX Gerados / Pagos</div><div class="detail-box-val">${m.pix_generated || 0} / ${m.pix_paid || 0}</div></div>
          <div class="detail-box"><div class="detail-box-label">Faturamento</div><div class="detail-box-val">${brl(m.revenue || 0)}</div></div>
          <div class="detail-box"><div class="detail-box-label">Ticket Médio</div><div class="detail-box-val">${brl(ticket)}</div></div>
        </div>`,
      actions
    });
  };

  window.__confirmUserStatus = function (userId, status) {
    const u = adminUsersCache.find((x) => x.id === userId);
    const label = u ? (u.full_name || u.email) : 'este usuário';
    const isApprove = status === 'approved';
    openModal({
      title: isApprove ? 'Aprovar usuário?' : 'Recusar usuário?',
      bodyHtml: isApprove
        ? `Deseja liberar o acesso completo ao painel para <strong>${escapeHtml(label)}</strong>?`
        : `Deseja recusar o acesso de <strong>${escapeHtml(label)}</strong>? Ele não poderá entrar no painel até ser aprovado novamente.`,
      actions: [
        { label: 'Cancelar', className: 'btn btn-secondary btn-sm' },
        {
          label: isApprove ? 'Confirmar aprovação' : 'Confirmar recusa',
          className: isApprove ? 'btn btn-success btn-sm' : 'btn btn-danger btn-sm',
          onClick: () => executeUserStatusChange(userId, status)
        }
      ]
    });
  };

  async function executeUserStatusChange(userId, status) {
    if (isDemoMode) {
      const u = adminUsersCache.find((x) => x.id === userId);
      if (u) u.status = status;
      renderAdminPanel();
      toast(status === 'approved' ? 'Usuário aprovado (demo)!' : 'Usuário recusado (demo).', 'success');
      return;
    }
    const res = await apiFetch('/api/admin', {
      method: 'POST',
      body: { user_id: userId, status }
    });
    if (res.ok) {
      toast(status === 'approved' ? 'Usuário aprovado!' : 'Usuário recusado.', 'success');
      await loadAdminPanel();
    } else {
      toast('Erro ao atualizar usuário.', 'error');
    }
  }

  function exportAdminCsv() {
    const rows = [['Nome', 'Email', 'Status', 'Sites', 'Views', 'Cliques', 'PIX Gerados', 'PIX Pagos', 'Faturamento (BRL)']];
    adminUsersCache.forEach((u) => {
      const m = adminMetricsCache[u.id] || {};
      rows.push([
        u.full_name || '',
        u.email || '',
        u.status || '',
        m.sites || 0,
        m.pageviews || 0,
        m.clicks || 0,
        m.pix_generated || 0,
        m.pix_paid || 0,
        Number(m.revenue || 0).toFixed(2)
      ]);
    });
    const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
    downloadFile(`souprivacy-usuarios-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8;');
    toast('Relatório de usuários exportado!', 'success');
  }

  function setupAdminEvents() {
    if (setupAdminEvents._done) return;
    setupAdminEvents._done = true;

    $('btnRefreshAdmin')?.addEventListener('click', () => {
      loadAdminPanel();
      toast('Lista de usuários atualizada!', 'success');
    });
    $('btnExportAdminCsv')?.addEventListener('click', exportAdminCsv);
    $('adminUserSearch')?.addEventListener('input', renderAdminPanel);
    $('adminUserSort')?.addEventListener('change', renderAdminPanel);
    document.querySelectorAll('#adminStatusFilter .filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#adminStatusFilter .filter-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        adminStatusFilter = btn.dataset.ustatus;
        renderAdminPanel();
      });
    });
  }

  init();
})();
