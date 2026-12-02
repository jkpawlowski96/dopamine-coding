import type { Session } from '@dr/shared';
import { useLang } from './i18n';

/** Dwa osobne paski: 📖 opis PR (slajdy intro) i 💻 kod (pokrycie zmienionych linii). */
export function ProgressBar({ session }: { session: Session }) {
  const { t } = useLang();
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
        <div className="progress intro-progress" title={t.descTooltip(introRead, intro.length)}>
          <div className="bar">
            <div className="fill intro" style={{ width: `${introPct}%` }} />
          </div>
          <span>{session.introPending ? t.descLoading : session.introDone ? t.descDone : t.descProgress(introRead, intro.length)}</span>
        </div>
      )}
      <div
        className="progress"
        title={t.codeTooltip(c.totalLines, c.coveredLines, gen, c.reviewedLines, rev)}
      >
        <div className="bar">
          <div className="fill gen" style={{ width: `${gen}%` }} />
          <div className="fill rev" style={{ width: `${rev}%` }} />
        </div>
        <span>
          {rev >= 100 ? '🏆' : '💻'} {t.codeProgress(rev, codeDone, code.length, session.currentRound, session.generatingRound !== null)}
        </span>
      </div>
    </div>
  );
}
