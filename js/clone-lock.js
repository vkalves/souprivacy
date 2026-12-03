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
    if (cls.indexOf('swiper-button') !== -1) return true;
    if (/(^|\s)(btn|button|show-more-button|load-posts-btn|action-item)(\s|$)/.test(cls)) return true;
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

  // Window capture runs before any listener the web components add on document.
  window.addEventListener('click', goHome, true);
  window.addEventListener('auxclick', goHome, true);
  window.addEventListener('pointerdown', goHome, true);
  window.addEventListener('submit', onSubmit, true);

  window.__cloneLock = { destination: destination, goHome: goHome, onSubmit: onSubmit };
})();
