/**
 * Development only: browser extensions (crypto wallets, password managers …) inject scripts into every page.
 * On a plain-http LAN address some of them crash (e.g. "SubtleCrypto not available!") and the Next.js dev
 * overlay shows that as if it were the site's error. This tiny inline script swallows errors whose stack
 * starts in an extension, so the overlay only shows real errors. Customers never see the overlay;
 * the errors still show in the browser console.
 */
export const ignoreExtensionErrors = `(function () {
  var ext = /^(chrome|moz|safari(-web)?)-extension:\\/\\//;
  function fromExtension(file, err) {
    if (file && ext.test(file)) return true;
    var first = err && typeof err.stack === "string" && err.stack.match(/[a-z-]+:\\/\\/[^\\s)]+/);
    return !!first && ext.test(first[0]);
  }
  window.addEventListener("error", function (e) { if (fromExtension(e.filename, e.error)) e.stopImmediatePropagation(); }, true);
  window.addEventListener("unhandledrejection", function (e) { if (fromExtension("", e.reason)) e.stopImmediatePropagation(); }, true);
})();`;
