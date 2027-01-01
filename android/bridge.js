window.ledgerDesktop = { isDesktop: true };
(function () {
  // Shared update interface (matches desktop launcher)
  window.__ledgerOnUpdateStatus = function (status) {
    try {
      window.__ledgerUpdateStatus = status;
      window.dispatchEvent(new CustomEvent('ledgerUpdateStatus', { detail: status }));
    } catch (e) {}
  };
  if (typeof Android !== 'undefined' && typeof Android.updateNow === 'function') {
    window.ledgerDesktop.updateNow = function () { Android.updateNow(); };
  }
  // Printing
  window.print = function () { Android.print(); };
  // Links to other sites open in the phone's browser; Google sign-in cannot run inside the app.
  var nativeOpen = window.open.bind(window);
  window.open = function (url) {
    if (url) {
      var u = new URL(url, location.href);
      if (u.hostname === 'accounts.google.com' || u.hostname.endsWith('.firebaseapp.com')) {
        alert('Google sign-in is not available in the Android app. Please use email and password.');
        return null;
      }
      if (/^(https?|mailto|tel|whatsapp):$/.test(u.protocol) && u.origin !== location.origin) {
        Android.open(u.href);
        return { closed: false, focus: function () {}, close: function () {} };
      }
    }
    return nativeOpen.apply(window, arguments);
  };
  // Excel, CSV and receipt downloads
  function save(a) {
    if (!a.hasAttribute('download') || !/^(blob|data):/.test(a.href)) return false;
    var name = a.getAttribute('download') || 'UG Online Produce Store file';
    fetch(a.href).then(function (r) { return r.blob(); }).then(function (blob) {
      var reader = new FileReader();
      reader.onload = function () {
        Android.save(name, blob.type || 'application/octet-stream', String(reader.result).split(',')[1] || '');
      };
      reader.readAsDataURL(blob);
    }).catch(function () { alert('The file could not be saved.'); });
    return true;
  }
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (!save(this)) click.call(this); };
  var dispatch = HTMLAnchorElement.prototype.dispatchEvent;
  HTMLAnchorElement.prototype.dispatchEvent = function (e) {
    return e.type === 'click' && save(this) ? true : dispatch.call(this, e);
  };
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[download]');
    if (a && save(a)) e.preventDefault();
  }, true);
})();
