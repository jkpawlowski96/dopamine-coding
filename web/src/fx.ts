// Efekty „dopaminowe": wybuchy emoji, konfetti i toasty. Czysty DOM — bez stanu Reacta.

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const OK_EMOJI = ['✅', '💚', '✨', '🎉', '👍', '💯'];
export const BAD_EMOJI = ['🐛', '💥', '👀', '❗', '🔧', '🧐'];
export const SKIP_EMOJI = ['↷', '🎲', '🔄', '✨'];
export const UNSURE_EMOJI = ['🤷', '❓', '🤔', '📚'];
export const CONFETTI = ['🎉', '🏆', '✨', '💜', '🔥', '⭐', '🚀', '🎊', '💚'];

export const SARCASTIC_OK_EMOJI = ['💅', '🍷', '🙏', '👑', '✨', '💸'];
export const SARCASTIC_BAD_EMOJI = ['🔥', '💀', '🤡', '🧨', '🌶️', '💣', '😈'];
export const SARCASTIC_SKIP_EMOJI = ['🙄', '💨', '🎪', '🃏'];
export const SARCASTIC_UNSURE_EMOJI = ['🫠', '🤯', '🖍️', '😵‍💫'];
export const SARCASTIC_CONFETTI = ['🔥', '💀', '🌶️', '💅', '👑', '🧨', '😈', '🍷', '🎪'];

/** Wybuch emoji lub tokenów (np. terminalowych w trybie Hacker) z punktu (x, y) w pikselach okna. */
export function burst(
  x: number,
  y: number,
  emojis: string[],
  count = 14,
  spread = 140,
  extraClass?: string,
): void {
  if (reduced()) return;
  const isTerminal = Boolean(extraClass?.includes('hacker-burst'));
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    el.className = extraClass ? `fx-burst ${extraClass}` : 'fx-burst';
    el.textContent = emojis[i % emojis.length];
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
    const dist = spread * (0.55 + Math.random() * 0.6);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    el.style.setProperty('--dy', `${Math.sin(angle) * dist - (isTerminal ? 12 : 40)}px`);
    el.style.setProperty('--rot', isTerminal ? '0deg' : `${(Math.random() - 0.5) * 120}deg`);
    el.style.fontSize = isTerminal ? `${10 + Math.random() * 4}px` : `${16 + Math.random() * 16}px`;
    el.style.animationDelay = `${Math.random() * (isTerminal ? 40 : 60)}ms`;
    el.addEventListener('animationend', () => el.remove());
    document.body.appendChild(el);
  }
}

/** Deszcz konfetti z góry ekranu. */
export function confetti(count = 46, pool: string[] = CONFETTI): void {
  if (reduced()) return;
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    el.className = 'fx-confetti';
    el.textContent = pool[i % pool.length];
    el.style.left = `${Math.random() * 100}vw`;
    el.style.fontSize = `${14 + Math.random() * 22}px`;
    el.style.animationDuration = `${1.8 + Math.random() * 1.6}s`;
    el.style.animationDelay = `${Math.random() * 0.5}s`;
    el.style.setProperty('--sway', `${(Math.random() - 0.5) * 160}px`);
    el.addEventListener('animationend', () => el.remove());
    document.body.appendChild(el);
  }
}

/** Krótki toast u góry ekranu. */
export function toast(text: string, tone: 'hype' | 'ok' | 'info' | 'warn' = 'hype'): void {
  let host = document.querySelector<HTMLElement>('.fx-toasts');
  if (!host) {
    host = document.createElement('div');
    host.className = 'fx-toasts';
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = `fx-toast ${tone}`;
  el.textContent = text;
  host.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2200);
  setTimeout(() => el.remove(), 2600);
}

/** Błysk + drgnięcie elementu (klasa CSS zdejmowana po animacji). */
export function flash(el: Element | null | undefined, cls: string, ms = 700): void {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth; // restart animacji
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), ms);
}

export function centerOf(el: Element | null | undefined): { x: number; y: number } | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
