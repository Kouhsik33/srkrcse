const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#$%&@';
const timers = new WeakMap<HTMLElement, { start?: ReturnType<typeof setTimeout>; tick?: ReturnType<typeof setInterval> }>();

/** Scrambles an element's text through random characters, then resolves it letter by letter. */
export function decodeText(el: HTMLElement, text: string, delayMs = 0) {
  const previous = timers.get(el);
  if (previous) {
    clearTimeout(previous.start);
    clearInterval(previous.tick);
  }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = text;
    return;
  }
  const scramble = (done: number) =>
    [...text].map((ch, i) => (i < done || ch === ' ' ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join('');
  el.textContent = scramble(0);
  const state: { start?: ReturnType<typeof setTimeout>; tick?: ReturnType<typeof setInterval> } = {};
  timers.set(el, state);
  state.start = setTimeout(() => {
    let frame = 0;
    state.tick = setInterval(() => {
      frame++;
      const done = Math.floor(frame / 2);
      el.textContent = scramble(done);
      if (done >= text.length) clearInterval(state.tick);
    }, 38);
  }, delayMs);
}

/** Stops any running decode and shows the final text at once. */
export function finishDecode(el: HTMLElement, text: string) {
  const previous = timers.get(el);
  if (previous) {
    clearTimeout(previous.start);
    clearInterval(previous.tick);
  }
  el.textContent = text;
}
