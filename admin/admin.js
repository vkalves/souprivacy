(function () {
  'use strict';

  let sb = null;
  let session = null;
  let profile = null;
  let mySites = [];
  let myEvents = [];
  let currentSiteId = null;
  let editorPosts = [];
  let editorMedia = [];
  let realtimeChannel = null;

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

  let authMode = 'login'; // 'login' | 'signup'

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
    $('btnAuthSubmit').textContent = mode === 'signup' ? 'Criar conta e enviar link' : 'Entrar';
    setAuthFeedback('');
  }

  // ---------- Inicialização ----------
  async function init() {
    $('tabLoginMode').addEventListener('click', () => setAuthMode('login'));
    $('tabSignupMode').addEventListener('click', () => setAuthMode('signup'));
    $('authForm').addEventListener('submit', handleEmailAuthSubmit);
    $('btnMagicLink').addEventListener('click', sendMagicLink);
    $('btnLogout').addEventListener('click', logout);
    $('btnPendingLogout').addEventListener('click', logout);
    $('btnMobileLogout').addEventListener('click', logout);
    if ($('btnDemoMode')) {
      $('btnDemoMode').addEventListener('click', bootDemoMode);
    }

    try {
      const cfgRes = await fetch('/api/config');
      const cfg = await cfgRes.json();
      if (!cfg.configured || !cfg.supabaseUrl || !cfg.supabaseAnonKey) {
        $('setupWarning').classList.remove('hidden');
        $('btnAuthSubmit').disabled = true;
        $('btnMagicLink').disabled = true;
        return;
      }
      sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    } catch (e) {
      $('setupWarning').classList.remove('hidden');
      return;
    }

    const { data } = await sb.auth.getSession();
    session = data?.session || null;

    sb.auth.onAuthStateChange((_event, newSession) => {
      session = newSession;
      if (session) loadProfileAndBoot();
      else showAuthScreen();
    });

    if (session) {
      await loadProfileAndBoot();
    } else {
      showAuthScreen();
    }
  }

  async function handleEmailAuthSubmit(e) {
    e.preventDefault();
    if (!sb) return;
    setAuthFeedback('');

    const email = $('authEmail').value.trim();
    const password = $('authPassword').value;
    const fullName = $('authName').value.trim();
    const btn = $('btnAuthSubmit');
    btn.disabled = true;

    try {
      if (authMode === 'signup') {
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin + '/admin/',
            data: { full_name: fullName || email.split('@')[0] }
          }
        });
        if (error) {
          setAuthFeedback('Erro ao cadastrar: ' + error.message, true);
        } else if (data?.session) {
          setAuthFeedback('Conta criada e confirmada!', false);
        } else {
          setAuthFeedback(`Link de verificação enviado para ${email}! Abra seu e-mail e clique no link para confirmar.`, false);
        }
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) {
          const msg = error.message.includes('Email not confirmed')
            ? 'Seu e-mail ainda não foi confirmado. Clique no link enviado para sua caixa de entrada.'
            : 'E-mail ou senha inválidos.';
          setAuthFeedback(msg, true);
        }
      }
    } finally {
      btn.disabled = false;
      btn.textContent = authMode === 'signup' ? 'Criar conta e enviar link' : 'Entrar';
    }
  }

  async function sendMagicLink() {
    if (!sb) return;
    const email = $('authEmail').value.trim();
    if (!email) {
      setAuthFeedback('Digite seu e-mail acima para receber o link de acesso.', true);
      $('authEmail').focus();
      return;
    }
    setAuthFeedback('Enviando link de verificação...', false);
    const { error } = await sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin + '/admin/' }
    });
    if (error) {
      setAuthFeedback('Erro ao enviar link: ' + error.message, true);
    } else {
      setAuthFeedback(`Link de acesso enviado para ${email}! Verifique sua caixa de entrada.`, false);
    }
  }

  function bootDemoMode() {
    profile = {
      id: 'demo-admin',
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
      { id: 1, site_id: 'demo-site-1', event_type: 'pageview', created_at: new Date().toISOString() },
      { id: 2, site_id: 'demo-site-1', event_type: 'click', plan_key: 'mensal', created_at: new Date().toISOString() },
      { id: 3, site_id: 'demo-site-1', event_type: 'pix_generated', plan_key: 'mensal', amount: 25, created_at: new Date().toISOString() },
      { id: 4, site_id: 'demo-site-1', event_type: 'pix_paid', plan_key: 'mensal', amount: 25, created_at: new Date().toISOString() }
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
          <button class="btn btn-success btn-sm" type="button" onclick="alert('Conecte o Supabase para aprovar usuários reais.')">Aprovar</button>
          <button class="btn btn-danger btn-sm" type="button" onclick="alert('Conecte o Supabase para recusar usuários reais.')">Recusar</button>
        </td>
      </tr>`;
    toast('Modo Demonstração ativo (conecte o Supabase para salvar dados reais).');
  }

  async function logout() {
    if (sb) await sb.auth.signOut();
    session = null;
    profile = null;
    showAuthScreen();
  }

  function showAuthScreen() {
    $('authScreen').classList.remove('hidden');
    $('pendingScreen').classList.add('hidden');
    $('appShell').classList.add('hidden');
  }

  async function loadProfileAndBoot() {
    const user = session.user;
    const { data, error } = await sb
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (error || !data) {
      $('authScreen').classList.add('hidden');
      $('pendingScreen').classList.remove('hidden');
      $('pendingEmail').textContent = user.email || '';
      return;
    }

    profile = data;

    if (profile.status !== 'approved') {
      $('authScreen').classList.add('hidden');
      $('appShell').classList.add('hidden');
      $('pendingScreen').classList.remove('hidden');
      $('pendingEmail').textContent = profile.email || user.email || '';
      if (profile.status === 'rejected') {
        $('pendingBadge').className = 'status-pill rejected';
        $('pendingBadge').textContent = 'Acesso recusado';
        $('pendingTitle').textContent = 'Acesso não autorizado';
        $('pendingDesc').textContent = 'Seu cadastro não foi aprovado pelo administrador.';
      }
      return;
    }

    // Usuário aprovado!
    $('authScreen').classList.add('hidden');
    $('pendingScreen').classList.add('hidden');
    $('appShell').classList.remove('hidden');

    $('userName').textContent = profile.full_name || 'Usuário';
    $('userEmail').textContent = profile.email || '';
    if (profile.avatar_url) $('userAvatar').src = profile.avatar_url;

    if (profile.role === 'admin') {
      $('navAdminBtn').classList.remove('hidden');
    } else {
      $('navAdminBtn').classList.add('hidden');
    }

    setupNavigation();
    setupBuilderEvents();
    setupGatewayEvents();
    setupMetricsEvents();

    await Promise.all([loadSites(), loadGateway(), loadMetrics()]);
    if (profile.role === 'admin') await loadAdminPanel();
    subscribeRealtime();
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

  // ---------- Sites (CRUD + Editor Completo) ----------
  async function loadSites() {
    const { data, error } = await sb
      .from('sites')
      .select('*')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false });

    if (error) {
      toast('Erro ao carregar sites');
      return;
    }
    mySites = data || [];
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
    const def = defaultSiteConfig();
    loadConfigIntoForm('', true, def);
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
            <label class="form-label">Mídia da postagem (URL ou Upload)</label>
            <div class="upload-box">
              <img class="upload-preview" src="${escapeHtml(p.mediaUrl || '/exclusiivip/images/post-blur.jpg')}" alt="">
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
            <label class="form-label">Imagem (URL ou Upload)</label>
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

  async function uploadImageFile(file, folder) {
    if (!file || !sb) return null;
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `${profile.id}/${folder}_${Date.now()}.${ext}`;
    const { error } = await sb.storage.from('site-media').upload(path, file, { upsert: true });
    if (error) {
      toast('Erro no upload: ' + error.message);
      return null;
    }
    const { data } = sb.storage.from('site-media').getPublicUrl(path);
    return data?.publicUrl || null;
  }

  window.__uploadPostMedia = async function (input, idx) {
    const file = input.files?.[0];
    if (!file) return;
    toast('Enviando imagem...');
    const url = await uploadImageFile(file, 'post');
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
    toast('Enviando mídia...');
    const url = await uploadImageFile(file, 'media');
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

    $('edUseDefaultMedia').addEventListener('change', (e) => {
      $('customMediaSection').classList.toggle('hidden', e.target.checked);
    });

    $('edCustomPostPay').addEventListener('change', (e) => {
      $('customPostPayFields').classList.toggle('hidden', !e.target.checked);
    });

    $('edAvatarUrl').addEventListener('input', (e) => { if (e.target.value) $('prevAvatar').src = e.target.value; });
    $('edBannerUrl').addEventListener('input', (e) => { if (e.target.value) $('prevBanner').src = e.target.value; });

    $('fileAvatar').addEventListener('change', async (e) => {
      const url = await uploadImageFile(e.target.files?.[0], 'avatar');
      if (url) { $('edAvatarUrl').value = url; $('prevAvatar').src = url; toast('Foto de perfil atualizada!'); }
    });

    $('fileBanner').addEventListener('change', async (e) => {
      const url = await uploadImageFile(e.target.files?.[0], 'banner');
      if (url) { $('edBannerUrl').value = url; $('prevBanner').src = url; toast('Banner atualizado!'); }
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

    $('btnSaveSite').addEventListener('click', saveSite);
  }

  async function saveSite() {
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

    const row = {
      user_id: profile.id,
      slug,
      config,
      is_published: $('edPublished').value === 'true',
      updated_at: new Date().toISOString()
    };

    let res;
    if (currentSiteId) {
      res = await sb.from('sites').update(row).eq('id', currentSiteId).select().single();
    } else {
      res = await sb.from('sites').insert(row).select().single();
    }

    btn.disabled = false;
    btn.textContent = 'Salvar e Publicar';

    if (res.error) {
      toast('Erro ao salvar: ' + res.error.message);
      return;
    }

    currentSiteId = res.data.id;
    toast(`Site publicado em souprivacy.com/${slug}!`);
    await loadSites();
  }

  // ---------- Gateway (WiinPay) ----------
  async function loadGateway() {
    $('gwWebhookUrl').value = `${window.location.origin}/api/webhook`;
    const { data } = await sb
      .from('gateways')
      .select('api_key')
      .eq('user_id', profile.id)
      .eq('provider', 'wiinpay')
      .maybeSingle();
    if (data?.api_key) $('gwApiKey').value = data.api_key;
  }

  function setupGatewayEvents() {
    if (setupGatewayEvents._done) return;
    setupGatewayEvents._done = true;

    $('btnSaveGateway').addEventListener('click', async () => {
      const apiKey = $('gwApiKey').value.trim();
      if (!apiKey) {
        toast('Cole sua API Key da WiinPay.');
        return;
      }
      const btn = $('btnSaveGateway');
      btn.disabled = true;
      const { error } = await sb.from('gateways').upsert({
        user_id: profile.id,
        provider: 'wiinpay',
        api_key: apiKey,
        is_active: true,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id,provider' });
      btn.disabled = false;
      if (error) toast('Erro ao salvar gateway: ' + error.message);
      else toast('Chave WiinPay salva com sucesso!');
    });
  }

  // ---------- Métricas em Tempo Real ----------
  async function loadMetrics() {
    const { data } = await sb
      .from('analytics_events')
      .select('*')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(500);
    myEvents = data || [];
    renderMetrics();
  }

  function renderMetrics() {
    const filterSite = $('metricsSiteFilter').value || 'all';
    const filtered = filterSite === 'all'
      ? myEvents
      : myEvents.filter((e) => e.site_id === filterSite);

    let views = 0, clicks = 0, pixGen = 0, pixPaid = 0, revenue = 0;
    myEvents.forEach((e) => {
      if (e.event_type === 'click') clicks++;
      else if (e.event_type === 'pix_generated') pixGen++;
      else if (e.event_type === 'pix_paid') { pixPaid++; revenue += Number(e.amount || 0); }
    });

    // Dashboard global KPIs
    $('kpiClicks').textContent = clicks;
    $('kpiPixGen').textContent = pixGen;
    $('kpiPixPaid').textContent = pixPaid;
    $('kpiRevenue').textContent = brl(revenue);
    const conv = pixGen > 0 ? ((pixPaid / pixGen) * 100).toFixed(1) : '0';
    $('kpiConversion').textContent = `Conversão PIX: ${conv}%`;

    // Métricas filtradas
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
      const site = mySites.find((s) => s.id === e.site_id);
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

  function subscribeRealtime() {
    if (realtimeChannel || !sb) return;
    realtimeChannel = sb
      .channel('analytics-live')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'analytics_events',
        filter: `user_id=eq.${profile.id}`
      }, (payload) => {
        if (payload?.new) {
          myEvents.unshift(payload.new);
          renderMetrics();
        }
      })
      .subscribe();
  }

  // ---------- Administração (Super Admin) ----------
  async function loadAdminPanel() {
    if (profile?.role !== 'admin') return;
    try {
      const r = await fetch('/api/admin', {
        headers: { Authorization: `Bearer ${session.access_token}` }
      });
      if (!r.ok) return;
      const { users, metricsByUser } = await r.json();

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
    } catch (e) {}
  }

  window.__setUserStatus = async function (userId, status) {
    const r = await fetch('/api/admin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`
      },
      body: JSON.stringify({ user_id: userId, status })
    });
    if (r.ok) {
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
