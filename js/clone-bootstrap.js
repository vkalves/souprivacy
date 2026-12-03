(function () {
  'use strict';

  var base = new URL('./', location.href);
  var destination = base.href;

  function isButtonLike(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag === 'A' || tag === 'BUTTON' || tag === 'SUMMARY') return true;
    if (tag === 'INPUT') {
      var type = (el.getAttribute('type') || '').toLowerCase();
      return type === 'submit' || type === 'button' || type === 'reset' || type === 'image';
    }
    var role = (el.getAttribute('role') || '').toLowerCase();
    if (role === 'button' || role === 'link' || role === 'menuitem' || role === 'tab') return true;
    var cls = (el.getAttribute('class') || '').toLowerCase();
    if (/(^|\s)(btn|button|swiper-button|show-more-button|load-posts-btn|action-item)(\s|$)/.test(cls)) return true;
    if (cls.indexOf('swiper-button') !== -1) return true;
    return false;
  }

  function findButton(path) {
    for (var i = 0; i < path.length; i++) {
      if (isButtonLike(path[i])) return path[i];
    }
    return null;
  }

  function goHome(event) {
    var path = event.composedPath ? event.composedPath() : [];
    var button = findButton(path);
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
    window.location.assign(destination);
  }

  function onSubmit(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
    window.location.assign(destination);
  }

  document.addEventListener('click', goHome, true);
  document.addEventListener('auxclick', goHome, true);
  document.addEventListener('pointerdown', goHome, true);
  document.addEventListener('submit', onSubmit, true);

  function unlockButtons(root) {
    root.querySelectorAll('button[disabled]').forEach(function (button) {
      button.removeAttribute('disabled');
    });
    root.querySelectorAll('[aria-disabled="true"]').forEach(function (element) {
      element.setAttribute('aria-disabled', 'false');
    });
  }

  function lockRoot(root) {
    if (!root || root.__cloneLocked) return;
    root.__cloneLocked = true;
    root.addEventListener('click', goHome, true);
    root.addEventListener('auxclick', goHome, true);
    root.addEventListener('pointerdown', goHome, true);
    root.addEventListener('submit', onSubmit, true);
  }

  var feed = document.getElementById('privacy-web-open-feed');
  var feedSkeleton = document.getElementById('wc-skeleton-open-feed');
  var feedContent = document.getElementById('wc-content-open-feed');
  var feedShown = false;

  function showFeed() {
    if (feedShown) return;
    feedShown = true;
    if (feedSkeleton) feedSkeleton.style.display = 'none';
    if (feedContent) feedContent.style.display = '';
  }

  function tick() {
    if (feed && feed.shadowRoot) {
      feed.setAttribute('ready', 'true');
      feed.ready = true;
      lockRoot(feed.shadowRoot);
      unlockButtons(feed.shadowRoot);
      if (feed.shadowRoot.childNodes.length > 0) showFeed();
    }
  }

  var timer = setInterval(tick, 120);
  setTimeout(function () {
    clearInterval(timer);
    tick();
  }, 8000);

  // If the component never mounts, leave the original skeleton visible.
  window.addEventListener('load', tick);
})();
