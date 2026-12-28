// If the game's code fails to arrive (a dropped connection, a server hiccup), load the page once more.
// One retry per failure, never a loop: the marker is cleared only when the room has started (see app.js).
(function () {
  var KEY = 'dcr:retry', asked = false;
  function retryOnce() {
    if (asked || document.documentElement.classList.contains('ready')) return;
    asked = true;
    try {
      if (sessionStorage.getItem(KEY)) return; // the retry has already happened; leave the page as it is
      sessionStorage.setItem(KEY, '1');
    } catch (e) { return; } // without session storage a retry cannot be told from a loop, so do nothing
    setTimeout(function () { location.reload(); }, 1500);
  }
  addEventListener('error', function (e) {
    var t = e.target;
    if (t === window || (t && t.tagName === 'SCRIPT')) retryOnce();
  }, true);
  addEventListener('unhandledrejection', retryOnce);
})();
