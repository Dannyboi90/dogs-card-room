// If the game's code fails to arrive (a dropped connection, a server hiccup), load the page once more.
// One automatic retry per failure, never a loop: the marker is cleared only when the room has started
// (see app.js). If the retry fails too, the page shows its own "New deal" link, which loads it again.
(function () {
  var KEY = 'dcr:retry', handled = false;
  function started() { return document.documentElement.classList.contains('ready'); }
  function offerReload() {
    var p = document.getElementById('reload');
    if (p) { if (!started()) p.hidden = false; }
    else document.addEventListener('DOMContentLoaded', offerReload);
  }
  function recover() {
    if (handled || started()) return;
    handled = true;
    var retry = false;
    try {
      retry = !sessionStorage.getItem(KEY);
      if (retry) sessionStorage.setItem(KEY, '1');
    } catch (e) { retry = false; } // without session storage a retry cannot be told from a loop
    if (retry) setTimeout(function () { location.reload(); }, 1500);
    else offerReload();
  }
  addEventListener('error', function (e) {
    var t = e.target;
    if (t === window || (t && t.tagName === 'SCRIPT')) recover();
  }, true);
  addEventListener('unhandledrejection', recover);
})();
