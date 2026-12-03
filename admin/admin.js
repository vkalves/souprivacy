(function () {
  'use strict';

  let awsCfg = null; // { provider: 'aws', apiBase, region, cognitoClientId, cognitoUserPoolId }
  let idToken = localStorage.getItem('sp_aws_id_token') || '';
  let profile = null;
  let mySites = [];
  let myEvents = [];
  let currentSiteId = null;
  let editorPosts = [];
  let editorMedia = [];
  let metricsTimer = null;
  let pendingVerifyEmail = '';

  const $ = (id) => document.getElementById(id);

  function toast(msg) {
    const el = $('adminToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function brl(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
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
        enableExtraStep: true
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

  async function apiFetch(path, { method = 'GET', body } = {}) {
    const base = awsCfg?.apiBase || '';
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
  }

  // ---------- Auth UI ----------
  let authMode = 'login';

  function setAuthFeedback(msg, isError) {
    const el = $('authFeedback');
    if (!el) return;
    if (!msg) {
      el.classList.add('hidden');
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden');
    el.style.background = isError ? '#fef2f2' : '#ecfdf5';
    el.style.color = isError ? '#b91c1c' : '#047857';
    el.style.border = isError ? '1px solid #fecaca' : '1px solid #a7f3d0';
  }

  function setAuthMode(mode) {
    authMode = mode;
    $('tabLoginMode').classList.toggle('active', mode === 'login');
    $('tabSignupMode').classList.toggle('active', mode === 'signup');
    $('authNameWrap').classList.toggle('hidden', mode !== 'signup');
    $('btnAuthSubmit').textContent = mode === 'signup' ? 'Criar conta e enviar código' : 'Entrar';
    $('authVerifyWrap').classList.add('hidden');
    $('authResetWrap').classList.add('hidden');
    setAuthFeedback('');
  }

  // ---------- Inicialização ----------
  async function init() {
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
    $('btnLogout').addEventListener('click', logout);
    $('btnPendingLogout').addEventListener('click', logout);
    $('btnMobileLogout').addEventListener('click', logout);
    if ($('btnDemoMode')) {
      $('btnDemoMode').addEventListener('click', bootDemoMode);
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

    if (idToken) {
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
        if (!token) throw new Error('Falha ao obter token de acesso.');
        idToken = token;
        localStorage.setItem('sp_aws_id_token', idToken);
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
    idToken = '';
    profile = null;
    if (metricsTimer) { clearInterval(metricsTimer); metricsTimer = null; }
    showAuthScreen();
  }

  function showAuthScreen() {
    $('authScreen').classList.remove('hidden');
    $('pendingScreen').classList.add('hidden');
    $('appShell').classList.add('hidden');
  }

  async function loadProfileAndBoot() {
    const res = await apiFetch('/api/my/profile');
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

    $('authScreen').classList.add('hidden');
    $('pendingScreen').classList.add('hidden');
    $('appShell').classList.remove('hidden');

    $('userName').textContent = profile.full_name || 'Usuário';
    $('userEmail').textContent = profile.email || '';
    $('navAdminBtn').classList.toggle('hidden', profile.role !== 'admin');

    setupNavigation();
    setupBuilderEvents();
    setupGatewayEvents();
    setupMetricsEvents();

    await Promise.all([loadSites(), loadGateway(), loadMetrics()]);
    if (profile.role === 'admin') await loadAdminPanel();

    if (metricsTimer) clearInterval(metricsTimer);
    metricsTimer = setInterval(loadMetrics, 10000);
  }

  // ---------- Modo Demonstração ----------
  function bootDemoMode() {
    profile = {
      id: 'demo-admin',
      userId: 'demo-admin',
      email: 'valdickalves19@gmail.com',
      full_name: 'Admin (Demo)',
      role: 'admin',
      status: 'approved'
    };
    mySites = [{
      id: 'demo-site-1',
      user_id: 'demo-admin',
      slug: 'gabizinha',
      is_published: true,
      config: defaultSiteConfig()
    }];
    myEvents = [
      { id: 1, siteId: 'demo-site-1', event_type: 'pageview', created_at: new Date().toISOString() },
      { id: 2, siteId: 'demo-site-1', event_type: 'click', plan_key: 'mensal', created_at: new Date().toISOString() },
      { id: 3, siteId: 'demo-site-1', event_type: 'pix_generated', plan_key: 'mensal', amount: 25, created_at: new Date().toISOString() },
      { id: 4, siteId: 'demo-site-1', event_type: 'pix_paid', plan_key: 'mensal', amount: 25, created_at: new Date().toISOString() }
    ];

    $('authScreen').classList.add('hidden');
    $('pendingScreen').classList.add('hidden');
    $('appShell').classList.remove('hidden');
    $('userName').textContent = profile.full_name;
    $('userEmail').textContent = profile.email;
    $('navAdminBtn').classList.remove('hidden');

    setupNavigation();
    setupBuilderEvents();
    setupGatewayEvents();
    setupMetricsEvents();

    renderDashboardSites();
    populateSiteSelectors();
    loadSiteIntoEditor(mySites[0]);
    renderMetrics();
    $('gwWebhookUrl').value = `${window.location.origin}/api/webhook`;

    $('admTotalUsers').textContent = '3';
    $('admPendingUsers').textContent = '1';
    $('admApprovedUsers').textContent = '2';
    $('pendingCountBadge').textContent = '1';
    $('pendingCountBadge').classList.remove('hidden');
    $('adminUsersBody').innerHTML = `
      <tr>
        <td><strong>Valdick Alves</strong></td>
        <td>valdickalves19@gmail.com</td>
        <td><span class="status-pill approved" style="margin:0;padding:3px 9px;font-size:11.5px">Aprovado</span></td>
        <td>1</td><td>18</td><td>6</td><td>3</td><td><strong>R$ 95,00</strong></td>
        <td>-</td>
      </tr>
      <tr>
        <td><strong>Usuário Exemplo</strong></td>
        <td>exemplo@outlook.com</td>
        <td><span class="status-pill pending" style="margin:0;padding:3px 9px;font-size:11.5px">Pendente</span></td>
        <td>0</td><td>0</td><td>0</td><td>0</td><td><strong>R$ 0,00</strong></td>
        <td style="display:flex;gap:6px">
          <button class="btn btn-success btn-sm" type="button" onclick="alert('Conecte a AWS para aprovar usuários reais.')">Aprovar</button>
          <button class="btn btn-danger btn-sm" type="button" onclick="alert('Conecte a AWS para recusar usuários reais.')">Recusar</button>
        </td>
      </tr>`;
    toast('Modo Demonstração ativo (conecte a AWS para salvar dados reais).');
  }

  // ---------- Navegação ----------
  function setupNavigation() {
    if (setupNavigation._done) return;
    setupNavigation._done = true;

    const sidebarBtns = Array.from(document.querySelectorAll('#sidebarNav .nav-btn'));
    const mobileNav = $('mobileNav');
    mobileNav.innerHTML = '';
    sidebarBtns.forEach((btn) => {
      if (btn.classList.contains('hidden')) return;
      const clone = btn.cloneNode(true);
      clone.removeAttribute('id');
      clone.addEventListener('click', () => switchView(btn.dataset.view));
      mobileNav.appendChild(clone);
    });

    sidebarBtns.forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
  }

  function switchView(view) {
    ['dashboard', 'builder', 'gateway', 'metrics', 'admin'].forEach((v) => {
      const sec = $('view-' + v);
      if (sec) sec.classList.toggle('hidden', v !== view);
    });
    document.querySelectorAll('.nav-btn[data-view]').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === view);
    });
  }

  window.irParaNovoSite = function () {
    switchView('builder');
    startNewSite();
  };

  // ---------- Sites ----------
  async function loadSites() {
    const res = await apiFetch('/api/my/sites');
    if (!res.ok) {
      toast('Erro ao carregar sites');
      return;
    }
    mySites = res.data?.sites || [];
    renderDashboardSites();
    populateSiteSelectors();

    if (mySites.length > 0) {
      const target = mySites.find((s) => s.id === currentSiteId) || mySites[0];
      loadSiteIntoEditor(target);
    } else {
      startNewSite();
    }
  }

  function renderDashboardSites() {
    $('dashSitesCount').textContent = `${mySites.length} site${mySites.length === 1 ? '' : 's'}`;
    const body = $('dashSitesBody');
    if (mySites.length === 0) {
      body.innerHTML = '<tr><td colspan="4" style="color:var(--muted);text-align:center;padding:20px">Nenhum site criado ainda. Clique em "+ Criar novo site" para começar.</td></tr>';
      return;
    }
    body.innerHTML = mySites.map((s) => {
      const url = `${window.location.origin}/${s.slug}`;
      const name = s.config?.displayName || s.slug;
      const pill = s.is_published
        ? '<span class="status-pill approved" style="margin:0;padding:3px 9px;font-size:11.5px">Publicado</span>'
        : '<span class="status-pill pending" style="margin:0;padding:3px 9px;font-size:11.5px">Rascunho</span>';
      return `<tr>
        <td><strong>${escapeHtml(name)}</strong></td>
        <td><a href="${url}" target="_blank" style="color:var(--accent-strong);font-weight:600">souprivacy.com/${escapeHtml(s.slug)}</a></td>
        <td>${pill}</td>
        <td style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn btn-secondary btn-sm" type="button" onclick="window.__copyLink('${url}')">Copiar link</button>
          <button class="btn btn-secondary btn-sm" type="button" onclick="window.__editSite('${s.id}')">Editar</button>
        </td>
      </tr>`;
    }).join('');
  }

  window.__copyLink = function (url) {
    navigator.clipboard?.writeText(url).then(() => toast('Link copiado!')).catch(() => toast(url));
  };

  window.__editSite = function (id) {
    const s = mySites.find((x) => x.id === id);
    if (!s) return;
    loadSiteIntoEditor(s);
    switchView('builder');
  };

  function populateSiteSelectors() {
    const sel = $('siteSelector');
    const mSel = $('metricsSiteFilter');
    sel.innerHTML = mySites.length
      ? mySites.map((s) => `<option value="${s.id}">${escapeHtml(s.config?.displayName || s.slug)} (/${escapeHtml(s.slug)})</option>`).join('')
      : '<option value="">Novo site</option>';
    if (currentSiteId) sel.value = currentSiteId;

    mSel.innerHTML = '<option value="all">Todos os sites</option>' +
      mySites.map((s) => `<option value="${s.id}">${escapeHtml(s.config?.displayName || s.slug)} (/${escapeHtml(s.slug)})</option>`).join('');
  }

  function startNewSite() {
    currentSiteId = null;
    loadConfigIntoForm('', true, defaultSiteConfig());
    $('siteSelector').value = '';
  }

  function loadSiteIntoEditor(site) {
    currentSiteId = site.id;
    $('siteSelector').value = site.id;
    loadConfigIntoForm(site.slug, site.is_published, site.config || defaultSiteConfig());
  }

  function loadConfigIntoForm(slug, isPublished, cfg) {
    const def = defaultSiteConfig();
    const c = Object.assign({}, def, cfg);
    c.stats = Object.assign({}, def.stats, cfg.stats || {});
    c.plans = Object.assign({}, def.plans, cfg.plans || {});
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
    $('edPlanMensalLabel').value = c.plans.mensal?.label || 'Plano Mensal';
    $('edPlanMensalPrice').value = c.plans.mensal?.price ?? 25;
    $('edPlanTrimestralLabel').value = c.plans.trimestral?.label || 'VIP + Chamada de Vídeo';
    $('edPlanTrimestralPrice').value = c.plans.trimestral?.price ?? 45;
    $('edPlanSemestralLabel').value = c.plans.semestral?.label || 'Meu WhatsApp Pessoal';
    $('edPlanSemestralPrice').value = c.plans.semestral?.price ?? 80;

    $('edTotalPosts').value = c.totalPosts ?? 268;
    editorPosts = Array.isArray(c.posts) && c.posts.length ? JSON.parse(JSON.stringify(c.posts)) : JSON.parse(JSON.stringify(def.posts));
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

  function stripEmojis(str) {
    return String(str || '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, '').replace(/\s{2,}/g, ' ').trim();
  }

  function updateLivePreview() {
    if (!$('livePhonePreview')) return;
    syncPostsFromDOM();

    const slug = ($('edSlug').value || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
    $('prevSlugHint').textContent = slug ? `souprivacy.com/${slug}` : 'souprivacy.com/...';

    const avatar = $('edAvatarUrl').value.trim() || '/exclusiivip/images/perfil.webp';
    const banner = $('edBannerUrl').value.trim() || '/exclusiivip/images/banner.webp';
    const name = $('edName').value.trim() || 'Gabizinha Costa';
    let handle = $('edHandle').value.trim() || ('@' + (slug || 'gabizinhacosta'));
    if (handle[0] !== '@') handle = '@' + handle;

    const keepBio = $('edKeepBioEmojis').checked;
    const bioRaw = $('edBio').value || '';
    const bio = keepBio ? bioRaw : stripEmojis(bioRaw);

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
    $('pmP1Name').textContent = (keepPE ? '🔞 ' : '') + ($('edPlanMensalLabel').value.trim() || 'Plano Mensal');
    $('pmP1Price').textContent = brl($('edPlanMensalPrice').value || 25);
    $('pmP2Name').textContent = (keepPE ? '📞 ' : '') + ($('edPlanTrimestralLabel').value.trim() || 'VIP + Chamada de Vídeo');
    $('pmP2Price').textContent = brl($('edPlanTrimestralPrice').value || 45);
    $('pmP3Name').textContent = (keepPE ? '💬 ' : '') + ($('edPlanSemestralLabel').value.trim() || 'Meu WhatsApp Pessoal');
    $('pmP3Price').textContent = brl($('edPlanSemestralPrice').value || 80);

    $('pmTabPosts').textContent = `${$('edTotalPosts').value || 0} Postagens`;
    $('pmTabMedia').textContent = `${$('edTotalMedia').value || 0} Mídias`;

    $('pmPostsWrap').innerHTML = editorPosts.slice(0, 3).map((p) => {
      const cap = keepBio ? (p.caption || '') : stripEmojis(p.caption || '');
      const blurCls = p.blurMedia !== false ? 'blurred' : '';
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
        </div>
        <div style="font-size:11px;color:#374151;line-height:1.35">${escapeHtml(cap)}</div>
        <div style="font-size:10px;color:#8f8f8f;margin-top:5px">♡ ${Number(p.likesCount || 0)}  ·  💬 ${Number(p.commentsCount || 0)}</div>
      </div>`;
    }).join('');
  }

  function renderPostsEditor() {
    const wrap = $('postsEditorList');
    wrap.innerHTML = editorPosts.map((p, idx) => `
      <div class="item-card" data-post-idx="${idx}">
        <div class="item-card-head">
          <span class="item-card-title">Postagem #${idx + 1}</span>
          <button class="btn btn-danger btn-sm" type="button" onclick="window.__removePost(${idx})">Remover</button>
        </div>
        <div class="form-grid">
          <div class="form-group full">
            <label class="form-label">Mídia da postagem (URL ou Upload S3)</label>
            <div class="upload-box">
              <img class="upload-preview ${p.blurMedia !== false ? 'blurred' : ''}" src="${escapeHtml(p.mediaUrl || '/exclusiivip/images/post-blur.jpg')}" alt="">
              <div style="flex:1;min-width:0">
                <input class="form-input" data-pf="mediaUrl" value="${escapeHtml(p.mediaUrl || '')}" placeholder="URL da imagem" style="margin-bottom:6px">
                <input type="file" accept="image/*" onchange="window.__uploadPostMedia(this, ${idx})" style="font-size:12px">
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
            <input class="form-input" data-pf="videoDuration" value="${escapeHtml(p.videoDuration || '0:42')}">
          </div>
          <div class="form-group">
            <label class="form-label">Data de publicação</label>
            <input class="form-input" data-pf="dateLabel" value="${escapeHtml(p.dateLabel || '29 de nov.')}">
          </div>
          <div class="form-group">
            <label class="form-label">Curtidas</label>
            <input class="form-input" type="number" min="0" data-pf="likesCount" value="${Number(p.likesCount || 0)}">
          </div>
          <div class="form-group">
            <label class="form-label">Comentários</label>
            <input class="form-input" type="number" min="0" data-pf="commentsCount" value="${Number(p.commentsCount || 0)}">
          </div>
          <div class="form-group full">
            <label class="form-label">Legenda da postagem</label>
            <textarea class="form-textarea" data-pf="caption">${escapeHtml(p.caption || '')}</textarea>
          </div>
        </div>
      </div>
    `).join('');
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

  window.__removePost = function (idx) {
    syncPostsFromDOM();
    editorPosts.splice(idx, 1);
    renderPostsEditor();
  };

  function renderMediaEditor() {
    const wrap = $('mediaEditorList');
    if (editorMedia.length === 0) {
      wrap.innerHTML = '<p style="color:var(--muted);font-size:13px">Nenhuma mídia personalizada adicionada. Clique em "+ Adicionar Mídia".</p>';
      return;
    }
    wrap.innerHTML = editorMedia.map((m, idx) => `
      <div class="item-card" data-media-idx="${idx}">
        <div class="item-card-head">
          <span class="item-card-title">Mídia #${idx + 1}</span>
          <button class="btn btn-danger btn-sm" type="button" onclick="window.__removeMedia(${idx})">Remover</button>
        </div>
        <div class="form-grid">
          <div class="form-group full">
            <label class="form-label">Imagem (URL ou Upload S3)</label>
            <div class="upload-box">
              <img class="upload-preview" src="${escapeHtml(m.mediaUrl || '/exclusiivip/images/post-blur.jpg')}" alt="">
              <div style="flex:1;min-width:0">
                <input class="form-input" data-mf="mediaUrl" value="${escapeHtml(m.mediaUrl || '')}" placeholder="URL da mídia" style="margin-bottom:6px">
                <input type="file" accept="image/*" onchange="window.__uploadGridMedia(this, ${idx})" style="font-size:12px">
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
            <input class="form-input" data-mf="videoDuration" value="${escapeHtml(m.videoDuration || '0:45')}">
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

  window.__removeMedia = function (idx) {
    syncMediaFromDOM();
    editorMedia.splice(idx, 1);
    renderMediaEditor();
  };

  async function uploadImageFile(file) {
    if (!file || !awsCfg) return null;
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const res = await apiFetch('/api/my/upload-url', {
      method: 'POST',
      body: { ext, contentType: file.type || 'image/jpeg' }
    });
    if (!res.ok || !res.data?.uploadUrl) {
      toast('Erro ao gerar URL S3: ' + (res.data?.error || ''));
      return null;
    }
    const put = await fetch(res.data.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type || 'image/jpeg' },
      body: file
    });
    if (!put.ok) {
      toast('Falha ao enviar arquivo para o S3.');
      return null;
    }
    return res.data.publicUrl;
  }

  window.__uploadPostMedia = async function (input, idx) {
    const file = input.files?.[0];
    if (!file) return;
    toast('Enviando imagem para S3...');
    const url = await uploadImageFile(file);
    if (url) {
      syncPostsFromDOM();
      editorPosts[idx].mediaUrl = url;
      renderPostsEditor();
      toast('Imagem enviada!');
    }
  };

  window.__uploadGridMedia = async function (input, idx) {
    const file = input.files?.[0];
    if (!file) return;
    toast('Enviando mídia para S3...');
    const url = await uploadImageFile(file);
    if (url) {
      syncMediaFromDOM();
      editorMedia[idx].mediaUrl = url;
      renderMediaEditor();
      toast('Mídia enviada!');
    }
  };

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
      });
    });

    $('siteSelector').addEventListener('change', () => {
      const s = mySites.find((x) => x.id === $('siteSelector').value);
      if (s) loadSiteIntoEditor(s);
    });

    $('btnNewSite').addEventListener('click', startNewSite);

    $('btnDuplicateSite').addEventListener('click', () => {
      currentSiteId = null;
      $('siteSelector').value = '';
      const curSlug = $('edSlug').value.trim();
      $('edSlug').value = curSlug ? `${curSlug}-2` : '';
      const openBtn = $('btnOpenLiveSite');
      if (openBtn) openBtn.classList.add('hidden');
      updateLivePreview();
      toast('Modelo duplicado! Escolha o novo link e clique em Salvar e Publicar.');
    });

    $('edUseDefaultMedia').addEventListener('change', (e) => {
      $('customMediaSection').classList.toggle('hidden', e.target.checked);
    });

    $('edCustomPostPay').addEventListener('change', (e) => {
      $('customPostPayFields').classList.toggle('hidden', !e.target.checked);
    });

    $('edAvatarUrl').addEventListener('input', (e) => { if (e.target.value) $('prevAvatar').src = e.target.value; });
    $('edBannerUrl').addEventListener('input', (e) => { if (e.target.value) $('prevBanner').src = e.target.value; });

    $('fileAvatar').addEventListener('change', async (e) => {
      const url = await uploadImageFile(e.target.files?.[0]);
      if (url) { $('edAvatarUrl').value = url; $('prevAvatar').src = url; updateLivePreview(); toast('Foto de perfil atualizada!'); }
    });

    $('fileBanner').addEventListener('change', async (e) => {
      const url = await uploadImageFile(e.target.files?.[0]);
      if (url) { $('edBannerUrl').value = url; $('prevBanner').src = url; updateLivePreview(); toast('Banner atualizado!'); }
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
    });

    $('view-builder').addEventListener('input', (e) => {
      if (e.target.matches('[data-pf="mediaUrl"]')) {
        const img = e.target.closest('.upload-box')?.querySelector('.upload-preview');
        if (img && e.target.value) img.src = e.target.value;
      }
      updateLivePreview();
    });

    $('view-builder').addEventListener('change', (e) => {
      if (e.target.matches('[data-pf="blurMedia"]')) {
        const img = e.target.closest('.item-card')?.querySelector('.upload-preview');
        if (img) img.classList.toggle('blurred', e.target.checked);
      }
      updateLivePreview();
    });

    $('btnSaveSite').addEventListener('click', saveSite);
  }

  async function saveSite() {
    if (!awsCfg) {
      toast('Modo demonstração: conecte a AWS para salvar.');
      return;
    }
    syncPostsFromDOM();
    syncMediaFromDOM();

    const slug = $('edSlug').value.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
    if (!slug) {
      toast('Informe o link do site (ex: seunome)');
      return;
    }

    const config = {
      slug,
      displayName: $('edName').value.trim() || 'Criadora VIP',
      handle: $('edHandle').value.trim() || '@' + slug,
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
        mensal: { label: $('edPlanMensalLabel').value.trim() || 'Plano Mensal', price: Number($('edPlanMensalPrice').value || 25), enabled: true },
        trimestral: { label: $('edPlanTrimestralLabel').value.trim() || 'VIP + Chamada de Vídeo', price: Number($('edPlanTrimestralPrice').value || 45), enabled: true },
        semestral: { label: $('edPlanSemestralLabel').value.trim() || 'Meu WhatsApp Pessoal', price: Number($('edPlanSemestralPrice').value || 80), enabled: true }
      },
      totalPosts: Number($('edTotalPosts').value || 0),
      posts: editorPosts,
      totalMedia: Number($('edTotalMedia').value || 0),
      useDefaultMediaGrid: $('edUseDefaultMedia').checked,
      mediaGrid: editorMedia,
      postPaymentMode: $('edCustomPostPay').checked ? 'custom' : 'default',
      postPayment: {
        title: $('edPpTitle').value.trim() || 'Pagamento confirmado!',
        subtitle: $('edPpSub').value.trim() || 'Escolha onde deseja receber os conteúdos:',
        buttonText: $('edPpBtn').value.trim() || 'Continuar',
        redirectUrl: $('edPpRedirect').value.trim() || 'https://www.souprivacy.com',
        enableExtraStep: $('edPpExtraStep').checked
      }
    };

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
    btn.textContent = 'Salvar e Publicar';

    if (!res.ok) {
      toast('Erro ao salvar: ' + (res.data?.error || ''));
      return;
    }

    currentSiteId = res.data.site.id;
    toast(`Site publicado em souprivacy.com/${slug}!`);
    await loadSites();
  }

  // ---------- Gateway (WiinPay) ----------
  async function loadGateway() {
    $('gwWebhookUrl').value = `${awsCfg?.apiBase || window.location.origin}/api/webhook`;
    const res = await apiFetch('/api/my/gateway');
    if (res.ok && res.data?.api_key) $('gwApiKey').value = res.data.api_key;
  }

  function setupGatewayEvents() {
    if (setupGatewayEvents._done) return;
    setupGatewayEvents._done = true;

    $('btnSaveGateway').addEventListener('click', async () => {
      if (!awsCfg) { toast('Modo demonstração: conecte a AWS para salvar.'); return; }
      const apiKey = $('gwApiKey').value.trim();
      if (!apiKey) { toast('Cole sua API Key da WiinPay.'); return; }
      const btn = $('btnSaveGateway');
      btn.disabled = true;
      const res = await apiFetch('/api/my/gateway', { method: 'POST', body: { api_key: apiKey } });
      btn.disabled = false;
      if (!res.ok) toast('Erro ao salvar gateway: ' + (res.data?.error || ''));
      else toast('Chave WiinPay salva com sucesso!');
    });
  }

  // ---------- Métricas ----------
  async function loadMetrics() {
    const res = await apiFetch('/api/my/metrics');
    if (res.ok) {
      myEvents = res.data?.events || [];
      renderMetrics();
    }
  }

  function renderMetrics() {
    const filterSite = $('metricsSiteFilter').value || 'all';
    const filtered = filterSite === 'all'
      ? myEvents
      : myEvents.filter((e) => (e.siteId || e.site_id) === filterSite);

    let clicks = 0, pixGen = 0, pixPaid = 0, revenue = 0;
    myEvents.forEach((e) => {
      if (e.event_type === 'click') clicks++;
      else if (e.event_type === 'pix_generated') pixGen++;
      else if (e.event_type === 'pix_paid') { pixPaid++; revenue += Number(e.amount || 0); }
    });

    $('kpiClicks').textContent = clicks;
    $('kpiPixGen').textContent = pixGen;
    $('kpiPixPaid').textContent = pixPaid;
    $('kpiRevenue').textContent = brl(revenue);
    const conv = pixGen > 0 ? ((pixPaid / pixGen) * 100).toFixed(1) : '0';
    $('kpiConversion').textContent = `Conversão PIX: ${conv}%`;

    let fViews = 0, fClicks = 0, fGen = 0, fPaid = 0;
    filtered.forEach((e) => {
      if (e.event_type === 'pageview') fViews++;
      else if (e.event_type === 'click') fClicks++;
      else if (e.event_type === 'pix_generated') fGen++;
      else if (e.event_type === 'pix_paid') fPaid++;
    });
    $('mViews').textContent = fViews;
    $('mClicks').textContent = fClicks;
    $('mPixGen').textContent = fGen;
    $('mPixPaid').textContent = fPaid;

    const labels = {
      pageview: 'Visualização',
      click: 'Clique no plano',
      pix_generated: 'PIX gerado',
      pix_paid: 'PIX confirmado'
    };

    const body = $('metricsEventsBody');
    if (filtered.length === 0) {
      body.innerHTML = '<tr><td colspan="5" style="color:var(--muted);text-align:center;padding:20px">Nenhum evento registrado ainda.</td></tr>';
      return;
    }

    body.innerHTML = filtered.slice(0, 50).map((e) => {
      const sid = e.siteId || e.site_id;
      const site = mySites.find((s) => s.id === sid);
      const time = new Date(e.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      return `<tr>
        <td>${time}</td>
        <td><strong>${labels[e.event_type] || e.event_type}</strong></td>
        <td>/${escapeHtml(site?.slug || '-')}</td>
        <td>${escapeHtml(e.plan_key || '-')}</td>
        <td>${e.amount ? brl(e.amount) : '-'}</td>
      </tr>`;
    }).join('');
  }

  function setupMetricsEvents() {
    if (setupMetricsEvents._done) return;
    setupMetricsEvents._done = true;
    $('metricsSiteFilter').addEventListener('change', renderMetrics);
    $('btnRefreshMetrics').addEventListener('click', loadMetrics);
    $('btnRefreshAdmin').addEventListener('click', loadAdminPanel);
  }

  // ---------- Administração (Super Admin) ----------
  async function loadAdminPanel() {
    if (profile?.role !== 'admin') return;
    const res = await apiFetch('/api/admin');
    if (!res.ok) return;
    const { users, metricsByUser } = res.data;

    const pending = users.filter((u) => u.status === 'pending').length;
    const approved = users.filter((u) => u.status === 'approved').length;

    $('admTotalUsers').textContent = users.length;
    $('admPendingUsers').textContent = pending;
    $('admApprovedUsers').textContent = approved;

    const badge = $('pendingCountBadge');
    if (pending > 0) {
      badge.textContent = pending;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }

    $('adminUsersBody').innerHTML = users.map((u) => {
      const m = metricsByUser[u.id] || {};
      const pillCls = u.status === 'approved' ? 'approved' : (u.status === 'rejected' ? 'rejected' : 'pending');
      const pillTxt = u.status === 'approved' ? 'Aprovado' : (u.status === 'rejected' ? 'Recusado' : 'Pendente');
      return `<tr>
        <td><strong>${escapeHtml(u.full_name || '-')}</strong></td>
        <td>${escapeHtml(u.email)}</td>
        <td><span class="status-pill ${pillCls}" style="margin:0;padding:3px 9px;font-size:11.5px">${pillTxt}</span></td>
        <td>${m.sites || 0}</td>
        <td>${m.clicks || 0}</td>
        <td>${m.pix_generated || 0}</td>
        <td>${m.pix_paid || 0}</td>
        <td><strong>${brl(m.revenue || 0)}</strong></td>
        <td style="display:flex;gap:6px">
          ${u.status !== 'approved' ? `<button class="btn btn-success btn-sm" type="button" onclick="window.__setUserStatus('${u.id}','approved')">Aprovar</button>` : ''}
          ${u.status !== 'rejected' && u.role !== 'admin' ? `<button class="btn btn-danger btn-sm" type="button" onclick="window.__setUserStatus('${u.id}','rejected')">Recusar</button>` : ''}
        </td>
      </tr>`;
    }).join('');
  }

  window.__setUserStatus = async function (userId, status) {
    const res = await apiFetch('/api/admin', {
      method: 'POST',
      body: { user_id: userId, status }
    });
    if (res.ok) {
      toast(status === 'approved' ? 'Usuário aprovado!' : 'Usuário recusado.');
      await loadAdminPanel();
    } else {
      toast('Erro ao atualizar usuário.');
    }
  };

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  init();
})();
