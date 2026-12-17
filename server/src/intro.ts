import type { FileDiff, Reel, StorySlide, StoryStyle } from '@dr/shared';
import type { IntroSlide, RawStageReel } from './engine/schemas.js';
import { snippetAt } from './publish.js';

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

  const blueprint =
    sl.blueprint && sl.blueprint.nodes.length >= 2
      ? {
          nodes: sl.blueprint.nodes.slice(0, 7).map((n) => ({
            id: clip(n.id.trim(), 24),
            label: clip(n.label.trim(), 34),
            layer: n.layer,
            status: n.status,
            role: clip(n.role.trim(), 110),
          })),
          edges: sl.blueprint.edges.slice(0, 8).map((e) => ({
            from: clip(e.from.trim(), 24),
            to: clip(e.to.trim(), 24),
            ...(e.label?.trim() ? { label: clip(e.label.trim(), 28) } : {}),
          })),
        }
      : undefined;

  const duel =
    sl.duel && sl.duel.chosen?.title?.trim() && sl.duel.alternative?.title?.trim()
      ? {
          chosen: {
            title: clip(sl.duel.chosen.title.trim(), 48),
            pros: (sl.duel.chosen.pros ?? []).map((p) => clip(p.trim(), 80)).filter(Boolean).slice(0, 3),
            cons: (sl.duel.chosen.cons ?? []).map((c) => clip(c.trim(), 80)).filter(Boolean).slice(0, 3),
          },
          alternative: {
            title: clip(sl.duel.alternative.title.trim(), 48),
            pros: (sl.duel.alternative.pros ?? []).map((p) => clip(p.trim(), 80)).filter(Boolean).slice(0, 3),
            cons: (sl.duel.alternative.cons ?? []).map((c) => clip(c.trim(), 80)).filter(Boolean).slice(0, 3),
          },
          ...(sl.duel.verdict?.trim() ? { verdict: clip(sl.duel.verdict.trim(), 140) } : {}),
        }
      : undefined;

  const exploit =
    sl.exploit && sl.exploit.attack?.trim() && sl.exploit.impact?.trim()
      ? {
          attack: clip(sl.exploit.attack.trim(), 130),
          target: clip(sl.exploit.target?.trim() || 'Target handler', 64),
          impact: clip(sl.exploit.impact.trim(), 140),
          severity: sl.exploit.severity,
          ...(sl.exploit.mitigation?.trim() ? { mitigation: clip(sl.exploit.mitigation.trim(), 140) } : {}),
        }
      : undefined;

  const filmstrip =
    sl.filmstrip && sl.filmstrip.frames.length >= 2
      ? {
          frames: sl.filmstrip.frames.slice(0, 5).map((f, i) => ({
            step: clip(f.step?.trim() || `${i + 1}`, 12),
            actor: clip(f.actor.trim(), 28),
            action: clip(f.action.trim(), 70),
            status: f.status,
            ...(f.detail?.trim() ? { detail: clip(f.detail.trim(), 110) } : {}),
          })),
        }
      : undefined;

  const blastRadius =
    sl.blastRadius && sl.blastRadius.center?.trim()
      ? {
          center: clip(sl.blastRadius.center.trim(), 48),
          direct: (sl.blastRadius.direct ?? [])
            .slice(0, 4)
            .map((d) => ({ name: clip(d.name.trim(), 36), note: clip(d.note.trim(), 80) })),
          ripple: (sl.blastRadius.ripple ?? [])
            .slice(0, 4)
            .map((r) => ({ name: clip(r.name.trim(), 36), note: clip(r.note.trim(), 80) })),
        }
      : undefined;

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
    blueprint: !!blueprint,
    duel: !!duel,
    exploit: !!exploit,
    filmstrip: !!filmstrip,
    blast_radius: !!blastRadius,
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
    ...(style === 'blueprint' && blueprint ? { blueprint } : {}),
    ...(style === 'duel' && duel ? { duel } : {}),
    ...(style === 'exploit' && exploit ? { exploit } : {}),
    ...(style === 'filmstrip' && filmstrip ? { filmstrip } : {}),
    ...(style === 'blast_radius' && blastRadius ? { blastRadius } : {}),
  };
}

export function introReel(sl: IntroSlide, id: string, opts: { parentIntroId?: string } = {}): Reel {
  const story = normalizeSlide(sl);
  return {
    id,
    round: 1,
    kind: 'intro',
    stage: 'pitch',
    title: `${story.emoji} ${story.headline}`,
    intro: { what: story.body },
    segments: [],
    suggestions: [],
    coversLineIds: [],
    story,
    ...(opts.parentIntroId ? { parentIntroId: opts.parentIntroId } : {}),
  };
}

/** Buduje kartę warstwową (Blueprint lub Sabotaż) z ukrytymi kotwicami w diffie (Flip-for-Proof + Early Exit). */
export function stageReel(raw: RawStageReel, id: string, files: FileDiff[]): Reel {
  const story = normalizeSlide(raw.slide);
  const sourceRefs = (raw.sourceRefs ?? []).slice(0, 4).map((ref) => ({
    file: ref.file,
    line: ref.line,
    side: ref.side ?? 'R',
    ...(ref.reason ? { reason: clip(ref.reason, 120) } : {}),
    snippet: snippetAt(files, ref.file, ref.line, ref.side ?? 'R'),
  }));
  const suggestions = (raw.suggestions ?? []).slice(0, 3).map((s, idx) => ({
    id: `${id}-s${idx}`,
    title: clip(s.title, 90),
    detail: clip(s.detail, 220),
    severity: s.severity,
    anchor:
      s.anchor ??
      (sourceRefs[0] ? { file: sourceRefs[0].file, line: sourceRefs[0].line, side: sourceRefs[0].side } : undefined),
  }));

  return {
    id,
    round: 1,
    kind: 'stage',
    stage: raw.stage,
    ...(raw.componentLabel ? { componentLabel: clip(raw.componentLabel, 48) } : {}),
    title: `${story.emoji} ${story.headline}`,
    intro: { what: story.body },
    segments: [],
    suggestions,
    coversLineIds: [],
    story,
    sourceRefs,
  };
}
