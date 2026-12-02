import type { Reel, StorySlide, StoryStyle } from '@dr/shared';
import type { IntroSlide } from './engine/schemas.js';

const clip = (s: string | undefined, n: number) => (s && s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s ?? '');

/**
 * Slajd intro od AI → slajd do wyświetlenia. Styl, który nie ma swoich danych (np. "flow" bez kroków),
 * spada do "statement", żeby nigdy nie pokazać pustego diagramu.
 */
export function normalizeSlide(sl: IntroSlide): StorySlide {
  const points = (sl.points ?? []).map((p) => clip(p.trim(), 90)).filter(Boolean).slice(0, 5);
  const stats = (sl.stats ?? []).filter((s) => s.value?.trim()).slice(0, 3).map((s) => ({ value: clip(s.value.trim(), 14), label: clip(s.label?.trim(), 40) }));
  const steps = (sl.steps ?? []).filter((s) => s.label?.trim()).slice(0, 6).map((s) => ({ emoji: s.emoji, label: clip(s.label.trim(), 40) }));
  const has: Record<string, boolean> = {
    statement: !!sl.body?.trim(),
    quote: !!sl.body?.trim(),
    question: !!sl.headline?.trim(),
    list: points.length >= 2,
    stat: stats.length >= 1,
    compare: !!sl.before?.trim() && !!sl.after?.trim(),
    flow: steps.length >= 2,
  };
  const style: StoryStyle = has[sl.style] ? sl.style : 'statement';
  const body = clip(sl.body?.trim() || points.join('. ') || sl.headline, 420);
  return {
    style,
    emoji: sl.emoji || '✨',
    headline: clip(sl.headline, 90),
    body,
    highlight: sl.highlight,
    ...(style === 'list' ? { points } : {}),
    ...(style === 'stat' ? { stats } : {}),
    ...(style === 'compare' ? { before: clip(sl.before, 220), after: clip(sl.after, 220) } : {}),
    ...(style === 'flow' ? { steps } : {}),
  };
}

export function introReel(sl: IntroSlide, id: string): Reel {
  const story = normalizeSlide(sl);
  return {
    id,
    round: 1,
    kind: 'intro',
    title: `${story.emoji} ${story.headline}`,
    intro: { what: story.body },
    segments: [],
    suggestions: [],
    coversLineIds: [],
    story,
  };
}
