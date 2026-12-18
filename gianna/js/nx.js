(function cliente() {
  'use strict';

  var src = '';
  try {
    var cs = document.currentScript;
    if (cs && cs.src) src = cs.src;
    if (!src) {
      var tags = document.getElementsByTagName('script');
      for (var i = tags.length - 1; i >= 0; i--) {
        if (tags[i].src && String(tags[i].src).indexOf('/nx.js') >= 0) { src = tags[i].src; break; }
      }
    }
  } catch (e) { return; }
  if (!src) return;

  var url;
  try { url = new URL(src, location.href); } catch (e) { return; }
  var K = url.searchParams.get('k') || '';
  var API = url.origin;
  if (!K) return;
  if (navigator.webdriver) return;
  if (/bot|crawler|spider|headless|phantom|prerender/i.test(navigator.userAgent || '')) return;

  var enviados = {};
  function jaFoi(tipo, tx) {
    var k = tipo + '::' + (tx || '');
    if (enviados[k]) return true;
    enviados[k] = 1;
    try {
      if (sessionStorage.getItem('nx:' + k)) return true;
      sessionStorage.setItem('nx:' + k, '1');
    } catch (e) {}
    return false;
  }

  function enviar(tipo, dados) {
    try {
      dados.tipo = tipo;
      dados.chave = K;
      var b = JSON.stringify(dados);
      if (navigator.sendBeacon) {
        try {
          if (navigator.sendBeacon(API + '/api/track', new Blob([b], { type: 'text/plain' }))) return;
        } catch (e) {}
      }
      var p = fetch(API + '/api/track', {
        method: 'POST',
        headers: { 'content-type': 'text/plain', 'x-chave': K },
        body: b,
        keepalive: true
      });
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  function guardarValor(tx, centavos) {
    try { if (tx && centavos > 0) localStorage.setItem('nxv:' + tx, String(centavos)); } catch (e) {}
  }
  function lerValor(tx) {
    try {
      var v = localStorage.getItem('nxv:' + tx);
      return v ? (Number(v) || null) : null;
    } catch (e) { return null; }
  }

  var RE_PAGO = /^(paid|pago|aprovado|approved|completed|concluido|concluido|sucesso|success)$/i;

  function pareceJson(ct, alvo) {
    if (ct && ct.indexOf('json') >= 0) return true;
    if (/\.php(\?|$)/i.test(alvo)) return true;
    if (/\/api\//i.test(alvo)) return true;
    return false;
  }

  function processar(alvo, corpoReq, txt) {
    if (!txt || txt.length > 300000) return;
    var dados = null;
    try { dados = JSON.parse(txt); } catch (e) { return; }
    if (!dados || typeof dados !== 'object') return;

    var tx = dados.transaction_id || dados.tx_id || dados.tx || dados.txid || dados.idTransaction || dados.id_transaction || null;
    if (!tx) {
      var m = String(alvo || '').match(/[?&](?:id|tx|txid|transaction_id)=([^&#]+)/);
      if (m) { try { tx = decodeURIComponent(m[1]); } catch (e) { tx = m[1]; } }
    }
    if (!tx) return;
    tx = String(tx).slice(0, 200);

    var temPix = !!(dados.pix_copia_cola || dados.qr_code_base64 || dados.qr_code || dados.pixCode || dados.pix_code);
    var st = dados.status != null ? String(dados.status) : (dados.payment_status != null ? String(dados.payment_status) : '');
    var pago = RE_PAGO.test(st) || dados.pago === true || dados.paid === true || dados.aprovado === true;

    if (temPix) {
      var cents = null;
      try {
        var j = JSON.parse(corpoReq || '{}');
        var v = j.amount || j.valor || j.value || j.total;
        if (v) cents = Math.round(Number(v) * 100);
      } catch (e) {}
      if (!cents) {
        var v2 = dados.valor || dados.amount || dados.value;
        if (v2) cents = Math.round(Number(v2) * 100);
      }
      if (cents && cents > 0) guardarValor(tx, cents);
      if (!jaFoi('pix_gerado', tx)) enviar('pix_gerado', { tx_id: tx, valor_centavos: cents || null });
      return;
    }

    if (pago) {
      var centsPago = lerValor(tx);
      if (!centsPago) {
        // veio de uma consulta de status (sem o create na mesma sessão): usa o valor da resposta
        var vp = dados.valor || dados.amount || dados.value;
        if (vp) centsPago = Math.round(Number(vp) * 100);
        if (centsPago > 0) guardarValor(tx, centsPago);
      }
      if (!jaFoi('pix_pago', tx)) enviar('pix_pago', { tx_id: tx, valor_centavos: centsPago || null });
    }
  }

  // ---------- deixa a chave no domínio do funil: o pix.php e o webhook.php leem daqui
  // Só grava depois que o painel confirma que a chave existe. Assim, um script
  // antigo (chave cancelada) que fique esquecido na página não sobrescreve a chave boa.
  function gravarCookie() {
    try {
      var pasta = location.pathname.replace(/[^/]*$/, '') || '/';
      document.cookie = 'nxk=' + K + '; path=' + pasta + '; max-age=2592000; SameSite=Lax';
    } catch (e) {}
  }
  (function confirmarChave() {
    try {
      var r = fetch(API + '/api/ping?k=' + encodeURIComponent(K), { cache: 'no-store' });
      if (!r || !r.then) { gravarCookie(); return; }
      r.then(function (resp) {
        if (resp && resp.ok) { gravarCookie(); return; }
        if (resp && resp.status === 404) {
          // chave cancelada: não mede nada e não contamina o cookie do funil
          try { console.warn('[NX] chave cancelada, medição desligada'); } catch (e) {}
        }
      }, function () { gravarCookie(); });
    } catch (e) { gravarCookie(); }
  })();

  // ---------- visita (imediata)
  try {
    enviar('pageview', { pagina: (location.pathname || '/') + String(location.search || '').slice(0, 120) });
  } catch (e) {}

  // ---------- fetch do próprio site
  try {
    var fetchOriginal = window.fetch;
    if (typeof fetchOriginal === 'function') {
      window.fetch = function (entrada, init) {
        var alvo = '';
        var corpoReq = '';
        try { alvo = typeof entrada === 'string' ? entrada : (entrada && entrada.url) || ''; } catch (e) {}
        try { if (init && typeof init.body === 'string') corpoReq = init.body; } catch (e) {}
        var promessa = fetchOriginal.apply(this, arguments);
        try {
          promessa.then(function (r) {
            try {
              if (!r || r.type === 'opaque') return;
              var ct = '';
              try { ct = r.headers.get('content-type') || ''; } catch (e) {}
              if (!pareceJson(ct, alvo)) return;
              r.clone().text().then(function (t) {
                try { processar(alvo, corpoReq, t); } catch (e) {}
              }, function () {});
            } catch (e) {}
          }, function () {});
        } catch (e) {}
        return promessa;
      };
    }
  } catch (e) {}

  // ---------- XMLHttpRequest (funis mais antigos)
  try {
    var XHR = window.XMLHttpRequest;
    if (XHR && XHR.prototype) {
      var abrirOriginal = XHR.prototype.open;
      var enviarOriginal = XHR.prototype.send;
      XHR.prototype.open = function (metodo, alvo) {
        try { this.__nxAlvo = alvo; } catch (e) {}
        return abrirOriginal.apply(this, arguments);
      };
      XHR.prototype.send = function (corpo) {
        var self = this;
        try {
          self.addEventListener('load', function () {
            try {
              var alvo = String(self.__nxAlvo || '');
              var ct = '';
              try { ct = self.getResponseHeader('content-type') || ''; } catch (e) {}
              if (!pareceJson(ct, alvo)) return;
              var tipo = self.responseType;
              var txt = tipo === '' || tipo === 'text' ? self.responseText : '';
              if (txt) processar(alvo, typeof corpo === 'string' ? corpo : '', txt);
            } catch (e) {}
          });
        } catch (e) {}
        return enviarOriginal.apply(this, arguments);
      };
    }
  } catch (e) {}
})();