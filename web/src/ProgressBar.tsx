import type { Session } from '@dr/shared';

/** Dwa osobne paski: 📖 opis PR (slajdy intro) i 💻 kod (pokrycie zmienionych linii). */
export function ProgressBar({ session }: { session: Session }) {
  const c = session.coverage;
  const gen = Math.round(c.generated * 100);
  const rev = Math.round(c.reviewed * 100);
  const intro = session.reels.filter((r) => r.kind === 'intro');
  const introRead = intro.filter((r) => session.decisions[r.id]).length;
  const code = session.reels.filter((r) => r.kind !== 'intro');
  const codeDone = code.filter((r) => session.decisions[r.id]).length;
  const introPct = intro.length ? Math.round((introRead / intro.length) * 100) : 0;
  return (
    <div className="progress-pair">
      {(intro.length > 0 || session.introPending) && (
        <div className="progress intro-progress" title={`PR description: ${introRead} of ${intro.length} slides read`}>
          <div className="bar">
            <div className="fill intro" style={{ width: `${introPct}%` }} />
          </div>
          <span>{session.introPending ? '📖 Description loading…' : session.introDone ? '📖 Description ✓' : `📖 Description ${introRead}/${intro.length}`}</span>
        </div>
      )}
      <div
        className="progress"
        title={`Changed lines: ${c.totalLines}\nOn reels: ${c.coveredLines} (${gen}%)\nReviewed: ${c.reviewedLines} (${rev}%)`}
      >
        <div className="bar">
          <div className="fill gen" style={{ width: `${gen}%` }} />
          <div className="fill rev" style={{ width: `${rev}%` }} />
        </div>
        <span>
          {rev >= 100 ? '🏆' : '💻'} {rev}% code reviewed · {codeDone}/{code.length} reels · round {session.currentRound}
          {session.generatingRound !== null ? ' · ✨ AI working…' : ''}
        </span>
      </div>
    </div>
  );
}
