(function () {
  'use strict';

  var base = new URL('./', location.href);
  var basePath = base.pathname.replace(/\/$/, '');
  var modulesBase = location.origin + basePath;

  // Rewrite the web-component settings so the clone resolves its styles locally.
  function patchSettings(id) {
    var el = document.getElementById(id);
    if (!el) return;
    var raw = el.getAttribute('app-settings');
    if (!raw) return;
    try {
      var json = JSON.parse(atob(raw));
      json.PRIVACY_MODULES = modulesBase;
      el.setAttribute('app-settings', btoa(JSON.stringify(json)));
    } catch (e) {}
  }
  patchSettings('privacy-web-open-feed');

  // privacy.components.css is imported from inside the shadow root.
  var styleLink = document.createElement('link');
  styleLink.rel = 'stylesheet';
  styleLink.href = base.href + 'styles/privacy.components.css';
  document.head.appendChild(styleLink);

  if (window.axios && window.axios.defaults) {
    // Never let the clone talk to the real auth/profile services.
    function blockAuth(cfg) {
      var fullUrl = (cfg.baseURL || '') + (typeof cfg.url === 'string' ? cfg.url : '');
      if (/service\.privacy\.com\.br\/(auth|profile|refer|apilegacy)/i.test(fullUrl)) {
        cfg.adapter = function () {
          return Promise.resolve({
            data: { error: 'clone' },
            status: 401,
            statusText: 'Unauthorized',
            headers: {},
            config: cfg,
            request: {}
          });
        };
      }
      return cfg;
    }

    // Cover direct use of the global axios instance.
    window.axios.interceptors.request.use(blockAuth);

    // The open-feed component asks the live timeline API for creator posts.
    // Serve the captured snapshot instead so the clone stays self-contained.
    var feedServed = false;
    var create = window.axios.create.bind(window.axios);
    window.axios.create = function (config) {
      var instance = create(config);
      instance.interceptors.request.use(function (cfg) {
        blockAuth(cfg);
        var url = typeof cfg.url === 'string' ? cfg.url : '';
        if (url.indexOf('/publicProfile/privacy/') !== -1) {
          if (feedServed) {
            cfg.adapter = function () {
              return Promise.resolve({
                data: [],
                status: 200,
                statusText: 'OK',
                headers: {},
                config: cfg,
                request: {}
              });
            };
          } else {
            feedServed = true;
            cfg.url = base.href + 'feed.json';
          }
        }
        return cfg;
      });
      return instance;
    };
  }

  // Belt and braces: block plain fetch calls to the live auth/profile services.
  var originalFetch = window.fetch ? window.fetch.bind(window) : null;
  if (originalFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (/service\.privacy\.com\.br\/(auth|profile|refer|apilegacy)/i.test(url)) {
        return Promise.resolve(new Response(JSON.stringify({ error: 'clone' }), {
          status: 401,
          headers: { 'content-type': 'application/json' }
        }));
      }
      return originalFetch(input, init);
    };
  }
})();
