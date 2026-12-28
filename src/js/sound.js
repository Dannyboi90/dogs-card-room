// Thin switch in front of fx.js. The sound bank loads only when someone turns sound on.
let fx = null, ctx = null, loading = null, tries = 0, on = false, vol = 0.7;

// Must be called from a user gesture: the audio context is created and resumed synchronously.
export function enable(level) {
  on = true;
  if (level != null) vol = level;
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return Promise.reject(new Error('No Web Audio'));
  ctx ??= new AC();
  if (ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {});
  // A failed download may be tried again. The retry asks under a new address because a browser may remember that the first one failed.
  loading ??= import('./fx.js' + (tries++ ? '?retry=' + tries : '')).then(m => { m.attach(ctx); fx = m; }).catch(e => { loading = null; on = false; throw e; });
  return loading.then(() => { fx.setSound(on ? vol : 0); return true; });
}
export function disable() { on = false; if (fx) { fx.setSound(0); fx.stopEffects(); } }
export function level(v) { vol = v; if (on && fx) fx.setSound(v); }
export function cue(name, el, lv) { if (on && fx) fx.cue(name, el, lv); }
export function stop() { if (fx) fx.stopEffects(); }
export function duck(s) { if (fx) fx.duck(s); }
export const isOn = () => on;
export const status = () => fx ? fx.status() : { ready: false, state: ctx ? ctx.state : 'none', voices: 0, musicPlaying: false, seconds: 0 };
export const engine = () => fx;
