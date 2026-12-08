import type { Reel, StorySlide, StoryStyle } from '@dr/shared';
import type { IntroSlide } from './engine/schemas.js';

/** Rozsądne limity slajdów intro (AI samo dobiera liczbę w ramach przedziału). */
export const INTRO_CAPS = {
  /** Początkowe slajdy z opisu PR (poza okładką glance): lekki start 2–6 slajdów */
  INITIAL_MIN: 2,
  INITIAL_MAX: 6,
  /** Explain better dla konkretnego trudniejszego slajdu: 1–3 slajdy pogłębiające */
  EXPLAIN_BETTER_MIN: 1,
  EXPLAIN_BETTER_MAX: 3,
  /** Explain more na końcu intro: 2–4 kolejne slajdy z nowymi obszarami */
  EXPLAIN_MORE_MIN: 2,
  EXPLAIN_MORE_MAX: 4,
  /** Twardy, rozsądny sufit łącznej liczby slajdów intro w całej sesji */
  MAX_TOTAL: 18,
} as const;

const clip = (s: string | undefined, n: number) => (s && s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s ?? '');

/**
 * Slajd intro od AI → slajd do wyświetlenia (10 wariantów).
 * Styl, który nie ma swoich danych (np. "flow" bez kroków, "risks" bez ryzyk),
 * spada bezpiecznie do "statement", żeby nigdy nie pokazać pustego komponentu.
 */
export function normalizeSlide(sl: IntroSlide): StorySlide {
  const points = (sl.points ?? []).map((p) => clip(p.trim(), 90)).filter(Boolean).slice(0, 5);
  const stats = (sl.stats ?? [])
    .filter((s) => s.value?.trim())
    .slice(0, 3)
    .map((s) => ({ value: clip(s.value.trim(), 16), label: clip(s.label?.trim(), 44) }));
  const steps = (sl.steps ?? [])
    .filter((s) => s.label?.trim())
    .slice(0, 6)
    .map((s) => ({ emoji: s.emoji, label: clip(s.label.trim(), 40) }));
  const risks = (sl.risks ?? [])
    .filter((r) => r.label?.trim())
    .slice(0, 4)
    .map((r) => ({
      level: r.level,
      label: clip(r.label.trim(), 64),
      ...(r.detail?.trim() ? { detail: clip(r.detail.trim(), 110) } : {}),
    }));
  const inScope = (sl.inScope ?? []).map((x) => clip(x.trim(), 70)).filter(Boolean).slice(0, 4);
  const outOfScope = (sl.outOfScope ?? []).map((x) => clip(x.trim(), 70)).filter(Boolean).slice(0, 4);
  const milestones = (sl.milestones ?? [])
    .filter((m) => m.label?.trim())
    .slice(0, 4)
    .map((m, i) => ({
      tag: clip(m.tag?.trim() || `#${i + 1}`, 16),
      label: clip(m.label.trim(), 64),
      ...(m.detail?.trim() ? { detail: clip(m.detail.trim(), 110) } : {}),
    }));

  const has: Record<string, boolean> = {
    statement: !!sl.body?.trim(),
    quote: !!sl.body?.trim(),
    question: !!sl.headline?.trim(),
    list: points.length >= 2,
    stat: stats.length >= 1,
    compare: !!sl.before?.trim() && !!sl.after?.trim(),
    flow: steps.length >= 2,
    risks: risks.length >= 1,
    scope: inScope.length >= 1 && outOfScope.length >= 1,
    timeline: milestones.length >= 2,
  };
  const style: StoryStyle = has[sl.style] ? sl.style : 'statement';
  const body = clip(
    sl.body?.trim() || points.join('. ') || risks.map((r) => r.label).join('. ') || milestones.map((m) => m.label).join(' → ') || sl.headline,
    420,
  );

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
    ...(style === 'risks' ? { risks } : {}),
    ...(style === 'scope' ? { inScope, outOfScope } : {}),
    ...(style === 'timeline' ? { milestones } : {}),
  };
}

export function introReel(sl: IntroSlide, id: string, opts: { parentIntroId?: string } = {}): Reel {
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
    ...(opts.parentIntroId ? { parentIntroId: opts.parentIntroId } : {}),
  };
}
