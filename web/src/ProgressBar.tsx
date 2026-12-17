import type { Session } from '@dr/shared';
import { useLang } from './i18n';

/** 4-aktowy pasek postępu: 🎬 Pitch → 🗺️ Blueprint → 🕵️ Sabotage → 🔬 Code. */
export function ProgressBar({ session }: { session: Session }) {
  const { t } = useLang();
  const c = session.coverage;
  const gen = Math.round(c.generated * 100);
  const rev = Math.round(c.reviewed * 100);

  const pitch = session.reels.filter((r) => r.kind === 'intro');
  const pitchDone = pitch.filter((r) => !!session.decisions[r.id]).length;
  const pitchPct = pitch.length ? Math.round((pitchDone / pitch.length) * 100) : 0;

  const blueprint = session.reels.filter((r) => r.kind === 'stage' && r.stage === 'blueprint');
  const bpDone = blueprint.filter((r) => !!session.decisions[r.id]).length;
  const bpBad = blueprint.filter((r) => session.decisions[r.id]?.verdict === 'bad').length;
  const bpPct = blueprint.length ? Math.round((bpDone / blueprint.length) * 100) : 0;

  const sabotage = session.reels.filter((r) => r.kind === 'stage' && r.stage === 'sabotage');
  const sabDone = sabotage.filter((r) => !!session.decisions[r.id]).length;
  const sabBad = sabotage.filter((r) => session.decisions[r.id]?.verdict === 'bad').length;
  const sabPct = sabotage.length ? Math.round((sabDone / sabotage.length) * 100) : 0;

  const code = session.reels.filter((r) => r.kind !== 'intro' && r.kind !== 'stage');
  const codeDone = code.filter((r) => !!session.decisions[r.id]).length;

  return (
    <div className="progress-pair layered-progress">
      {(pitch.length > 0 || session.introPending) && (
        <div
          className={`progress act-progress act-pitch ${pitchPct >= 100 && !session.introPending ? 'done' : ''}`}
          title={t.descTooltip(pitchDone, pitch.length)}
        >
          <div className="bar">
            <div className="fill intro" style={{ width: `${pitchPct}%` }} />
          </div>
          <span>
            {session.introPending
              ? '🎬 Pitch…'
              : `🎬 Pitch ${pitchDone}/${pitch.length}${session.introDone ? ' ✓' : ''}`}
          </span>
        </div>
      )}

      {(blueprint.length > 0 || session.stagesPending) && (
        <div
          className={`progress act-progress act-blueprint ${bpPct >= 100 && !session.stagesPending ? 'done' : ''} ${bpBad > 0 ? 'flagged' : ''}`}
          title={`System Design & Architecture: ${bpDone}/${blueprint.length}${bpBad > 0 ? ` (${bpBad} veto)` : ''}`}
        >
          <div className="bar">
            <div className="fill bp" style={{ width: `${bpPct}%` }} />
          </div>
          <span>
            {session.stagesPending && !blueprint.length
              ? '🏗️ Design…'
              : `🏗️ Design ${bpDone}/${blueprint.length}${bpBad > 0 ? ` 💣${bpBad}` : bpDone === blueprint.length && blueprint.length > 0 ? ' ✓' : ''}`}
          </span>
        </div>
      )}

      {(sabotage.length > 0 || session.stagesPending) && (
        <div
          className={`progress act-progress act-sabotage ${sabPct >= 100 && !session.stagesPending ? 'done' : ''} ${sabBad > 0 ? 'flagged' : ''}`}
          title={`Sabotage (Red Team): ${sabDone}/${sabotage.length}${sabBad > 0 ? ` (${sabBad} blockers)` : ''}`}
        >
          <div className="bar">
            <div className="fill sab" style={{ width: `${sabPct}%` }} />
          </div>
          <span>
            {session.stagesPending && !sabotage.length
              ? '🕵️ Sabotage…'
              : `🕵️ Sabotage ${sabDone}/${sabotage.length}${sabBad > 0 ? ` 🔥${sabBad}` : sabDone === sabotage.length && sabotage.length > 0 ? ' ✓' : ''}`}
          </span>
        </div>
      )}

      <div
        className={`progress act-progress act-code ${rev >= 100 ? 'done' : ''}`}
        title={t.codeTooltip(c.totalLines, c.coveredLines, gen, c.reviewedLines, rev)}
      >
        <div className="bar">
          <div className="fill gen" style={{ width: `${gen}%` }} />
          <div className="fill rev" style={{ width: `${rev}%` }} />
        </div>
        <span>
          {rev >= 100 ? '🏆' : '🔬'} {rev}% · {codeDone}/{code.length}
          {session.generatingRound !== null ? ' · ✨' : ''}
        </span>
      </div>
    </div>
  );
}
