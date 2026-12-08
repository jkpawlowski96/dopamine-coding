import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CustomComment, Reel, Session } from '@dr/shared';
import { api } from './api';
import {
  BAD_EMOJI,
  CONFETTI,
  OK_EMOJI,
  SARCASTIC_BAD_EMOJI,
  SARCASTIC_CONFETTI,
  SARCASTIC_OK_EMOJI,
  SARCASTIC_SKIP_EMOJI,
  SARCASTIC_UNSURE_EMOJI,
  SKIP_EMOJI,
  UNSURE_EMOJI,
  burst,
  centerOf,
  confetti,
  toast,
} from './fx';
import { useLang } from './i18n';
import { ReelCard, type Draft } from './ReelCard';

interface Props {
  session: Session;
  onSession: (s: Session) => void;
  onSummary: () => void;
}

type Track = 'intro' | 'code';
type Dir = 'up' | 'down' | 'left' | 'right';
type Item = { kind: 'reel'; reel: Reel } | { kind: 'end' } | { kind: 'introEnd' } | { kind: 'summon' };

const EMPTY: Draft = { chosen: [], comments: [] };
const END = '__end__';
const LEAVE_MS = 340;

/**
 * Feed jako scena z jedną kartą (płynnie: animujemy tylko transform/opacity, bez przewijania listy).
 * Dwa tory: 📖 intro (czytanka z opisu PR) i 💻 kod. Swipe jak w Tinderze: → OK / Got it, ← Bad / wstecz.
 */
export function ReelFeed({ session, onSession, onSummary }: Props) {
  const { isSarcastic, t } = useLang();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [track, setTrack] = useState<Track>(session.options.intro ? 'intro' : 'code');
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<{ item: Item; dir: Dir; key: number } | null>(null);
  const [enter, setEnter] = useState<string>('fade');
  const [localDone, setLocalDone] = useState<Set<string>>(() => new Set());
  const [err, setErr] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [streak, setStreak] = useState(0);
  const curRef = useRef<HTMLDivElement>(null);
  const lastIdx = useRef<Record<Track, number>>({ intro: 0, code: 0 });
  const prevReviewed = useRef<number | null>(null);
  const celebratedRound = useRef<number | null>(null);
  const introWasDone = useRef<boolean | null>(null);

  const reels = session.reels;
  const decided = useCallback((id: string) => !!session.decisions[id] || localDone.has(id), [session.decisions, localDone]);
  const introReels = useMemo(() => reels.filter((r) => r.kind === 'intro'), [reels]);
  const codeReels = useMemo(() => reels.filter((r) => r.kind !== 'intro'), [reels]);
  const list = track === 'intro' ? introReels : codeReels;

  // brak zaglądania w przód: dalej niż pierwsza rolka bez odpowiedzi nie da się przejść
  const frontier = list.findIndex((r) => !decided(r.id));
  const maxPos = frontier === -1 ? list.length : frontier;
  let pos: number;
  if (currentId === null) pos = maxPos;
  else if (currentId === END) pos = list.length;
  else {
    const i = list.findIndex((r) => r.id === currentId);
    pos = i >= 0 ? i : lastIdx.current[track];
  }
  pos = Math.max(0, Math.min(pos, maxPos));
  lastIdx.current[track] = pos;

  const introAllDone = introReels.length > 0 && introReels.every((r) => decided(r.id));
  const codeAllDone = codeReels.length > 0 && codeReels.every((r) => decided(r.id));

  // tor intro pokazujemy dopiero, gdy wczytały się WSZYSTKIE slajdy — do tego czasu ekran „poczekaj chwilę"
  const introLoading = track === 'intro' && (!!session.introPending || (introReels.length === 0 && session.status === 'preparing'));
  const itemAt = (p: number): Item => {
    if (introLoading) return { kind: 'summon' };
    if (p < list.length) return { kind: 'reel', reel: list[p] };
    if (track === 'intro') return list.length === 0 && session.status === 'preparing' ? { kind: 'summon' } : { kind: 'introEnd' };
    return list.length === 0 ? { kind: 'summon' } : { kind: 'end' };
  };
  const current = itemAt(pos);

  const draftOf = useCallback(
    (r: Reel): Draft => {
      if (drafts[r.id]) return drafts[r.id];
      const d = session.decisions[r.id];
      return d ? { chosen: d.chosenSuggestionIds, comments: d.customComments } : EMPTY;
    },
    [drafts, session.decisions],
  );
  const setDraft = (id: string, fn: (d: Draft) => Draft) =>
    setDrafts((all) => {
      const d = session.decisions[id];
      const base = all[id] ?? (d ? { chosen: d.chosenSuggestionIds, comments: d.customComments } : EMPTY);
      return { ...all, [id]: fn(base) };
    });

  // ---- nawigacja z animacją: stara karta wylatuje, nowa wjeżdża z przeciwnej strony ----
  const go = (to: number, dir: Dir, animateLeave = true) => {
    if (animateLeave) setLeaving({ item: current, dir, key: Date.now() });
    setEnter(dir === 'up' ? 'from-bottom' : dir === 'down' ? 'from-top' : animateLeave ? 'from-back' : 'fade');
    setCurrentId(to < list.length ? list[to].id : END);
  };
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(null), LEAVE_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  const next = () => pos < maxPos && go(pos + 1, 'up');
  const prev = () => pos > 0 && go(pos - 1, 'down');

  const switchTrack = (t: Track) => {
    if (t === track) return;
    setLeaving({ item: current, dir: t === 'code' ? 'left' : 'right', key: Date.now() });
    setEnter('from-back');
    setTrack(t);
    setCurrentId(null);
  };

  // ---- kamienie milowe, konfetti, automatyczne przejście z intro do kodu ----
  useEffect(() => {
    const now = session.coverage.reviewed;
    const before = prevReviewed.current;
    prevReviewed.current = now;
    if (before === null || now <= before) return;
    if (now >= 1 && before < 1) {
      confetti(50, isSarcastic ? SARCASTIC_CONFETTI : CONFETTI);
      toast(t.toastAllReviewed, 'ok');
      return;
    }
    const reached = t.milestones.filter(([th]) => before < th && now >= th);
    if (reached.length) toast(reached[reached.length - 1][1]);
  }, [session.coverage.reviewed, t]);

  useEffect(() => {
    if (!codeAllDone || session.generatingRound !== null || track !== 'code') return;
    if (celebratedRound.current === session.currentRound) return;
    const firstLook = celebratedRound.current === null && prevReviewed.current === session.coverage.reviewed && session.coverage.reviewed >= 1;
    celebratedRound.current = session.currentRound;
    if (!firstLook) setTimeout(() => confetti(60, isSarcastic ? SARCASTIC_CONFETTI : CONFETTI), 250);
  }, [codeAllDone, session.currentRound, session.generatingRound, session.coverage.reviewed, track]);

  useEffect(() => {
    const was = introWasDone.current;
    introWasDone.current = introAllDone;
    // Zamiast automatycznie przeskakiwać do kodu, zostajemy na ekranie końcowym intro,
    // gdzie reviewer może wybrać „✨ Explain more” albo „💻 On to the code →”.
    if (was === false && introAllDone && !session.introPending && !session.introExpanding && track === 'intro') {
      toast(t.toastIntroRead, 'ok');
    }
  });

  // intro wyłączone albo nie przyszło nic: od razu do kodu
  useEffect(() => {
    if (track === 'intro' && !introReels.length && !session.introPending && session.status !== 'preparing') setTrack('code');
  }, [track, introReels.length, session.introPending, session.status]);

  // ---- akcje ----
  const fxAt = (sel: string, emojis: string[], n = 16) => {
    const p = centerOf(curRef.current?.querySelector(sel) ?? curRef.current);
    if (p) burst(p.x, p.y, emojis, n);
  };

  const decide = (r: Reel, verdict: 'ok' | 'bad', opts: { swiped?: boolean } = {}) => {
    const d = draftOf(r);
    const first = Object.keys(session.decisions).length === 0;
    const okSet = isSarcastic ? SARCASTIC_OK_EMOJI : OK_EMOJI;
    const badSet = isSarcastic ? SARCASTIC_BAD_EMOJI : BAD_EMOJI;
    fxAt(`.rail-btn.${verdict}`, verdict === 'ok' ? okSet : badSet);
    setLocalDone((s) => new Set(s).add(r.id));
    const idx = list.findIndex((x) => x.id === r.id);
    go(idx + 1, verdict === 'ok' ? 'right' : 'left', !opts.swiped);
    api
      .decide(session.id, r.id, verdict, verdict === 'bad' ? d.chosen : [], d.comments)
      .then((s) => {
        onSession(s);
        setErr('');
        if (r.kind === 'intro') return;
        setStreak((n) => {
          const k = n + 1;
          if (t.streakToasts[k]) toast(t.streakToasts[k]);
          else if (first) toast(t.toastFirstReel);
          return k;
        });
      })
      .catch((e) => {
        setLocalDone((s) => {
          const n = new Set(s);
          n.delete(r.id);
          return n;
        });
        setCurrentId(r.id);
        setErr(e instanceof Error ? e.message : String(e));
      });
  };

  const skip = async (r: Reel) => {
    fxAt('.rail-btn.skip', isSarcastic ? SARCASTIC_SKIP_EMOJI : SKIP_EMOJI, 9);
    try {
      onSession(await api.skip(session.id, r.id));
      setStreak(0);
      setEnter('fade');
      setCurrentId(null);
      setErr('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  // „Not sure": bez kary dla serii — szczerość się opłaca
  const unsure = async (r: Reel) => {
    fxAt('.rail-btn.unsure', isSarcastic ? SARCASTIC_UNSURE_EMOJI : UNSURE_EMOJI, 9);
    setLeaving({ item: current, dir: 'down', key: Date.now() });
    setEnter('from-bottom');
    try {
      onSession(await api.unsure(session.id, r.id));
      setCurrentId(null);
      toast(t.toastUnsure, 'info');
      setErr('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const undo = async (r: Reel) => {
    setLocalDone((s) => {
      const n = new Set(s);
      n.delete(r.id);
      return n;
    });
    try {
      onSession(await api.undo(session.id, r.id));
      setStreak(0);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const introMaxSlides = session.introMaxSlides ?? 18;
  const solidIntroCount = introReels.filter((r) => !r.pending).length;
  const canExpandIntro = solidIntroCount < introMaxSlides && !session.introPending && !session.introExpanding;

  const explainBetter = async (r: Reel) => {
    if (r.expanded || !canExpandIntro) return;
    fxAt('.rail-btn.explain', ['🔍', '💡', '✨', '🧠'], 12);
    setLocalDone((s) => new Set(s).add(r.id));
    setLeaving({ item: current, dir: 'up', key: Date.now() });
    setEnter('from-bottom');
    try {
      const updated = await api.explainIntroBetter(session.id, r.id);
      onSession(updated);
      setCurrentId(null); // przejdź od razu do wstawionego placeholdera / pogłębienia
      toast(t.toastExplainBetter, 'info');
      setErr('');
    } catch (e) {
      setLocalDone((s) => {
        const n = new Set(s);
        n.delete(r.id);
        return n;
      });
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const explainMore = async (e: React.MouseEvent) => {
    if (!canExpandIntro) return;
    const p = centerOf(e.currentTarget);
    if (p) burst(p.x, p.y, ['✨', '📖', '🔍', '💡'], 14);
    setLeaving({ item: current, dir: 'up', key: Date.now() });
    setEnter('from-bottom');
    try {
      const updated = await api.explainIntroMore(session.id);
      onSession(updated);
      setCurrentId(null); // przejdź od razu do nowego placeholdera / slajdów
      toast(t.toastExplainMore, 'info');
      setErr('');
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  };

  const goFaster = async (e: React.MouseEvent) => {
    const p = centerOf(e.currentTarget);
    if (p) burst(p.x, p.y, ['⚡', '🚀', '💨', '✨'], 14);
    try {
      onSession(await api.faster(session.id));
      toast(t.toastFaster, 'hype');
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  };

  const unlock = async (e: React.MouseEvent) => {
    const p = centerOf(e.currentTarget);
    if (p) burst(p.x, p.y, ['🔓', '✨', '🚀', '💜'], 14);
    setUnlocking(true);
    try {
      onSession(await api.nextRound(session.id));
      setCurrentId(null);
      setErr('');
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setUnlocking(false);
    }
  };

  // ---- swipe: przeciąganie (mysz / dotyk) i dwa palce na touchpadzie ----
  const reel = current.kind === 'reel' ? current.reel : null; // null także gdy intro jeszcze się wczytuje
  const swipeable = !!reel && !reel.pending;
  const onSwipe = (dir: 'left' | 'right') => {
    if (!reel) return;
    if (reel.story) {
      if (dir === 'right') decide(reel, 'ok', { swiped: true });
      else {
        springBack();
        prev();
      }
    } else decide(reel, dir === 'right' ? 'ok' : 'bad', { swiped: true });
  };
  const drag = useRef<{ id: number; x0: number; y0: number; dx: number; active: boolean } | null>(null);
  const setSwipe = (dx: number) => {
    const el = curRef.current;
    if (!el) return;
    el.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 26}deg)` : '';
    el.style.setProperty('--sw', String(Math.max(-1, Math.min(1, dx / 140))));
  };
  const springBack = () => {
    const el = curRef.current;
    if (!el) return;
    el.style.transition = 'transform 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.25)';
    setSwipe(0);
    setTimeout(() => el && (el.style.transition = ''), 320);
  };
  const flyOut = (dir: 'left' | 'right') => {
    const el = curRef.current;
    if (!el) return;
    if (reel?.story && dir === 'left') return onSwipe(dir); // „wstecz" bez wylotu
    el.style.transition = 'transform 0.24s ease-in, opacity 0.24s ease-in';
    el.style.transform = `translateX(${dir === 'right' ? '' : '-'}120%) rotate(${dir === 'right' ? 16 : -16}deg)`;
    el.style.opacity = '0';
    el.style.setProperty('--sw', dir === 'right' ? '1' : '-1');
    setTimeout(() => onSwipe(dir), 200);
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (!swipeable) return;
    const t = e.target as HTMLElement;
    if (t.closest('button, input, textarea, select, label, a, td.no, .comment-row')) return;
    if (e.pointerType === 'mouse' && t.closest('td.code')) return; // myszą zaznacza się kod
    drag.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, active: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    if (!d.active) {
      if (Math.abs(dx) < 10) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        drag.current = null;
        return;
      }
      d.active = true;
      curRef.current?.setPointerCapture(e.pointerId);
      curRef.current?.classList.add('dragging');
    }
    d.dx = dx;
    setSwipe(dx);
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.active) return;
    curRef.current?.classList.remove('dragging');
    const threshold = Math.min(150, (curRef.current?.clientWidth ?? 800) * 0.18);
    if (Math.abs(d.dx) > threshold) flyOut(d.dx > 0 ? 'right' : 'left');
    else springBack();
  };
  const wheel = useRef({ x: 0, y: 0, t: 0, lock: 0 });
  const onWheel = (e: React.WheelEvent) => {
    const w = wheel.current;
    const now = Date.now();
    if (now < w.lock) return;
    if (now - w.t > 220) {
      w.x = 0;
      w.y = 0;
    }
    w.t = now;
    w.x += e.deltaX;
    w.y += e.deltaY;
    if (swipeable && Math.abs(w.x) > 130 && Math.abs(w.x) > Math.abs(w.y) * 1.5) {
      w.lock = now + 800;
      flyOut(w.x > 0 ? 'left' : 'right'); // naturalne przewijanie: palce w lewo → deltaX > 0
    } else if (Math.abs(w.y) > 70 && Math.abs(w.y) > Math.abs(w.x)) {
      w.lock = now + 550;
      if (w.y > 0) next();
      else prev();
    }
  };

  // ---- klawiatura ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'j' || e.key === 'ArrowDown') return (e.preventDefault(), void next());
      if (e.key === 'k' || e.key === 'ArrowUp') return (e.preventDefault(), void prev());
      if (e.key === 'c' && track === 'intro') return switchTrack('code');
      if (e.key === 'i' && track === 'code' && introReels.length) return switchTrack('intro');
      if (!reel || reel.pending) return;
      if (reel.story) {
        if (e.key === 'o' || e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') (e.preventDefault(), decide(reel, 'ok'));
        else if (e.key === 'e' && !reel.expanded && canExpandIntro) (e.preventDefault(), void explainBetter(reel));
        else if (e.key === 'ArrowLeft') (e.preventDefault(), prev());
        return;
      }
      if (e.key === 'o' || e.key === 'ArrowRight') decide(reel, 'ok');
      else if (e.key === 'x' || e.key === 'ArrowLeft') decide(reel, 'bad');
      else if (e.key === 's' && !session.decisions[reel.id]) void skip(reel);
      else if (e.key === 'n' && !session.decisions[reel.id]) void unsure(reel);
      else if (/^[1-9]$/.test(e.key)) {
        const s = reel.suggestions[Number(e.key) - 1];
        if (s) setDraft(reel.id, (d) => ({ ...d, chosen: d.chosen.includes(s.id) ? d.chosen.filter((x) => x !== s.id) : [...d.chosen, s.id] }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---- render ----
  const decisions = Object.values(session.decisions);
  const codeDecisions = decisions.filter((d) => codeReels.some((r) => r.id === d.reelId));
  const okCount = codeDecisions.filter((d) => d.verdict === 'ok').length;
  const badCount = codeDecisions.length - okCount;
  const introRead = introReels.filter((r) => decided(r.id)).length;
  const codeDone = codeReels.filter((r) => decided(r.id)).length;
  const progress = list.map((r) => (decided(r.id) ? (session.decisions[r.id]?.verdict ?? 'ok') : 'todo'));

  const trackSwitch = (
    <span className="track-switch">
      {(introReels.length > 0 || session.introPending) && (
        <button className={`tsw ${track === 'intro' ? 'on' : ''}`} onClick={() => switchTrack('intro')} title={t.trackIntroTitle}>
          {session.introPending ? t.trackIntroPending : t.trackIntroCount(introRead, introReels.length, !!session.introDone)}
        </button>
      )}
      <button className={`tsw ${track === 'code' ? 'on' : ''}`} onClick={() => switchTrack('code')} title={t.trackCodeTitle}>
        {t.trackCodeCount(codeDone, codeReels.length)}
      </button>
    </span>
  );
  const hud = (
    <>
      {trackSwitch}
      {track === 'code' &&
        session.generatingRound === 1 &&
        (session.fast ? (
          <span className="hud-pill fast">{t.fastPill}</span>
        ) : (
          <button className="hud-pill hud-faster" onClick={goFaster} title={t.fasterTitle}>
            {t.fasterBtn}
          </button>
        ))}
      {track === 'code' && streak >= 2 && (
        <span className="hud-pill streak" key={streak}>
          🔥 {streak}
        </span>
      )}
      {track === 'code' && (
        <span className="hud-pill">
          ✓ {okCount} <span className="muted">·</span> ✗ {badCount}
        </span>
      )}
    </>
  );

  const renderItem = (it: Item, live: boolean) => {
    if (it.kind === 'reel') {
      const r = it.reel;
      return (
        <ReelCard
          reel={r}
          index={list.indexOf(r) === -1 ? pos : list.indexOf(r)}
          total={list.length}
          active={live}
          decision={session.decisions[r.id]}
          draft={draftOf(r)}
          progress={progress}
          hud={live ? hud : undefined}
          onToggle={(sid) => setDraft(r.id, (d) => ({ ...d, chosen: d.chosen.includes(sid) ? d.chosen.filter((x) => x !== sid) : [...d.chosen, sid] }))}
          onAddComment={(cm: CustomComment) => setDraft(r.id, (d) => ({ ...d, comments: [...d.comments, cm] }))}
          onRemoveComment={(cid) => setDraft(r.id, (d) => ({ ...d, comments: d.comments.filter((x) => x.id !== cid) }))}
          onDecide={(v) => decide(r, v)}
          onUndo={() => void undo(r)}
          onSkip={() => void skip(r)}
          onUnsure={() => void unsure(r)}
          onSkipIntro={() => switchTrack('code')}
          onExplainBetter={r.story ? () => void explainBetter(r) : undefined}
          canExplainBetter={canExpandIntro}
        />
      );
    }
    if (it.kind === 'summon') {
      return (
        <div className="stage-center">
          <div className="summoning">
            <div className="summon-stack">
              <span />
              <span />
              <span />
            </div>
            <h2>
              {track === 'intro' ? t.waitMoment : t.summoningYourReels} <span className="dots" />
            </h2>
            <p className="muted">{track === 'intro' ? t.readingDesc : (session.statusDetail ?? t.aiReadingPr)}</p>
            {track === 'code' && <FasterButton session={session} onClick={goFaster} />}
            <div className="stage-switch">{trackSwitch}</div>
          </div>
        </div>
      );
    }
    if (it.kind === 'introEnd') {
      const fb = session.introFeedback ?? [];
      const clearCount = fb.filter((f) => f.status === 'clear').length;
      const complicatedCount = fb.filter((f) => f.status === 'complicated').length;
      return (
        <div className="stage-center">
          <div className="endcard">
            <div className="end-emoji">{session.introPending || session.introExpanding ? '📖' : '✅'}</div>
            <h2 className="end-title">{session.introPending || session.introExpanding ? t.moreSlidesComing : t.prDescRead}</h2>
            <p className="muted">{t.codeReelsReady(codeReels.length, session.generatingRound === 1)}</p>
            <div className="end-stats">
              <span className="es">{t.introSlideCounter(solidIntroCount, introMaxSlides)}</span>
              {clearCount > 0 && <span className="es ok">{t.introFeedbackClear(clearCount)}</span>}
              {complicatedCount > 0 && <span className="es complicated">{t.introFeedbackComplicated(complicatedCount)}</span>}
            </div>
            <div className="endcard-actions">
              {canExpandIntro ? (
                <button className="explain-more-btn" onClick={explainMore} title={t.explainMoreTitle}>
                  {t.explainMoreBtn}
                </button>
              ) : (
                solidIntroCount >= introMaxSlides && <span className="muted intro-cap-note">{t.introLimitReached}</span>
              )}
              <button className="cta" onClick={() => switchTrack('code')}>
                {t.onToCode}
              </button>
              {introReels.length > 0 && (
                <button className="ghost" onClick={() => go(0, 'down')}>
                  {t.readIntroAgain}
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="stage-center">
        <div className="endcard">
          {session.generatingRound !== null ? (
            <>
              <div className="end-emoji cooking-emoji">🍳</div>
              {session.generatingRound === 1 ? (
                <>
                  <h2 className="end-title">{t.moreCodeCooking}</h2>
                  <p className="muted">{session.statusDetail ?? t.aiGoingThroughDiff}</p>
                  <FasterButton session={session} onClick={goFaster} />
                </>
              ) : (
                <>
                  <h2 className="end-title">{t.cookingRound(session.generatingRound)}</h2>
                  <p className="muted">{t.cookingRoundSub}</p>
                </>
              )}
            </>
          ) : (
            <>
              <div className="end-emoji">🏆</div>
              <h2 className="end-title">{t.roundComplete(session.currentRound)}</h2>
              <p>{t.linesReviewedLine(session.coverage.reviewedLines, session.coverage.totalLines, Math.round(session.coverage.reviewed * 100))}</p>
              <div className="end-stats">
                <span className="es ok">{t.statOk(okCount)}</span>
                <span className="es bad">{t.statBad(badCount)}</span>
                <span className="es">{t.statSkipped(session.skipped.filter((x) => !x.unsure).length)}</span>
                <span className="es">{t.statUnsure(session.skipped.filter((x) => x.unsure).length)}</span>
                <span className="es">📖 {session.introDone ? t.statIntroDone : t.statIntroPartial(introRead, introReels.length)}</span>
              </div>
              {session.canUnlockNext && (
                <>
                  <p className="muted">{t.wantMore}</p>
                  <button className="cta" onClick={unlock} disabled={unlocking}>
                    {t.unlockRound(session.currentRound + 1)}
                  </button>
                </>
              )}
              {session.statusDetail && <p className="muted">{session.statusDetail}</p>}
            </>
          )}
          <button onClick={onSummary}>{t.summaryAndPublish}</button>
          <div className="stage-switch">{trackSwitch}</div>
        </div>
      </div>
    );
  };

  const stampLabels = reel?.story ? [t.stampGotIt, t.stampBack] : [t.stampOk, t.stampBad];
  const itemKey = current.kind === 'reel' ? current.reel.id : `${track}-${current.kind}`;

  return (
    <div className="feed stage" onWheel={onWheel}>
      {err && <div className="banner error floating">{err}</div>}
      {leaving && (
        <div key={`leave-${leaving.key}`} className={`stage-item leave-${leaving.dir}`} aria-hidden>
          {renderItem(leaving.item, false)}
        </div>
      )}
      <div
        key={itemKey}
        ref={curRef}
        className={`stage-item enter-${enter} ${swipeable ? 'swipeable' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {swipeable && (
          <>
            <span className="stamp ok">{stampLabels[0]}</span>
            <span className="stamp bad">{stampLabels[1]}</span>
          </>
        )}
        {renderItem(current, true)}
      </div>
    </div>
  );
}

/** ⚡ Faster: 3 szybkie rolki teraz, uproszczone AI dla reszty. Po włączeniu — znaczek trybu. */
function FasterButton({ session, onClick }: { session: Session; onClick: (e: React.MouseEvent) => void }) {
  const { t } = useLang();
  if (session.generatingRound !== 1) return null;
  if (session.fast) return <span className="fast-pill">{t.fastModePill}</span>;
  return (
    <div className="faster-box">
      <button className="cta faster" onClick={onClick}>
        {t.fasterBtn}
      </button>
      <span className="muted">{t.fasterHint}</span>
    </div>
  );
}
