import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  defaultLayout,
  type CustomComment,
  type Decision,
  type LayoutBlock,
  type LayoutLink,
  type LinkEndpoint,
  type LinkKind,
  type Reel,
  type ReelIntro,
  type Segment,
  type StorySlide,
} from '@dr/shared';

export interface Draft {
  chosen: string[];
  comments: CustomComment[];
}

interface Props {
  reel: Reel;
  index: number;
  total: number;
  active: boolean;
  decision?: Decision;
  draft: Draft;
  onToggle: (suggestionId: string) => void;
  onAddComment: (c: CustomComment) => void;
  onRemoveComment: (id: string) => void;
  onDecide: (v: 'ok' | 'bad') => void;
  onUndo: () => void;
  onSkip: () => void;
  onUnsure: () => void;
  /** slajd intro: od razu do rolek z kodu */
  onSkipIntro?: () => void;
  /** stan każdej rolki w feedzie — pasek „stories” u góry karty */
  progress: ('ok' | 'bad' | 'todo')[];
  /** liczniki serii / odpowiedzi, pokazywane w nagłówku karty */
  hud?: React.ReactNode;
}

const KIND_LABEL: Record<Reel['kind'], string> = {
  intro: 'intro',
  hunk: 'fragment',
  cross: 'cross',
  context: 'with context',
  decision: 'decision',
};

/** Każdy rodzaj połączenia ma własny kolor, styl linii i groty. */
const LINK_STYLE: Record<LinkKind, { color: string; dash: string; border: string; name: string; both?: boolean; noArrow?: boolean; width: number }> = {
  calls: { color: 'var(--link-calls)', dash: '', border: 'solid', name: 'calls', width: 2 },
  data: { color: 'var(--link-data)', dash: '', border: 'solid', name: 'data flow', width: 2.5 },
  depends: { color: 'var(--link-depends)', dash: '7 4', border: 'dashed', name: 'depends on', width: 2 },
  conflict: { color: 'var(--link-conflict)', dash: '2 5', border: 'dotted', name: 'conflicts', both: true, width: 2.5 },
  relates: { color: 'var(--link-relates)', dash: '1 5', border: 'dotted', name: 'related', noArrow: true, width: 2 },
  tests: { color: 'var(--link-tests)', dash: '9 3 2 3', border: 'dashed', name: 'tested by', width: 2 },
};

interface Drawn {
  key: number;
  d: string;
  kind: LinkKind;
  label?: string;
  lx: number;
  ly: number;
}

const MIN_ZOOM = 0.5;
const MAX_CODE_ZOOM = 1.35;
const MAX_TEXT_ZOOM = 1.25;

export function ReelCard({ reel, index, total, active, decision, draft, onToggle, onAddComment, onRemoveComment, onDecide, onUndo, onSkip, onUnsure, onSkipIntro, progress, hud }: Props) {
  const [editing, setEditing] = useState<{ file: string; line: number; side: 'L' | 'R' } | null>(null);
  const [text, setText] = useState('');
  const [forceDefault, setForceDefault] = useState(false);
  const [drawn, setDrawn] = useState<Drawn[]>([]);
  const [tick, setTick] = useState(0);
  const canvasRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLDivElement>(null);

  // stabilny obiekt układu — inaczej dopasowanie liczyłoby się od nowa przy każdym renderze (przycięcia)
  const layout = useMemo(
    () => (!forceDefault && reel.layout ? reel.layout : defaultLayout(reel.segments.length, reel.suggestions.length > 0)),
    [reel.layout, reel.segments.length, reel.suggestions.length, forceDefault],
  );

  // slajd intro też musi zmieścić się na jednym ekranie
  useLayoutEffect(() => {
    const inner = storyRef.current;
    const box = inner?.parentElement;
    if (!inner || !box) return;
    let z = 1;
    inner.style.zoom = '1';
    while (inner.getBoundingClientRect().height > box.clientHeight - 8 && z > MIN_ZOOM) {
      z = Math.round((z - 0.05) * 100) / 100;
      inner.style.zoom = String(z);
    }
  }, [reel.id, reel.story, tick]);

  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  // Każdy blok musi zmieścić się w swoim polu bez scrolla: zmniejszamy zoom treści.
  // Gdy kod nie wchodzi nawet przy MIN_ZOOM, przełączamy na układ domyślny. Potem rysujemy połączenia.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let codeOverflow = false;
    canvas.querySelectorAll<HTMLElement>('.blk').forEach((blk) => {
      const inner = blk.firstElementChild as HTMLElement | null;
      if (!inner) return;
      let z = 1;
      inner.style.zoom = '1';
      const fits = () => inner.getBoundingClientRect().height <= blk.clientHeight + 0.5;
      while (!fits() && z > MIN_ZOOM) {
        z = Math.round((z - 0.05) * 100) / 100;
        inner.style.zoom = String(z);
      }
      // czytelniej: powiększ, póki mieści się w polu (kod mocniej, tekst lekko)
      const grow = blk.classList.contains('blk-code') ? MAX_CODE_ZOOM : blk.classList.contains('blk-suggestions') ? 1 : MAX_TEXT_ZOOM;
      if (z === 1 && grow > 1) {
        while (z < grow) {
          inner.style.zoom = String(Math.round((z + 0.05) * 100) / 100);
          if (!fits()) {
            inner.style.zoom = String(z);
            break;
          }
          z = Math.round((z + 0.05) * 100) / 100;
        }
      }
      if (!fits() && blk.classList.contains('blk-code')) codeOverflow = true;
    });
    if (codeOverflow && !forceDefault && reel.layout) {
      setForceDefault(true);
      return;
    }
    setDrawn(computeLinks(canvas, layout.links));
  }, [reel.id, layout, draft.comments.length, draft.chosen.length, editing, tick, forceDefault]);

  const save = () => {
    if (!editing || !text.trim()) return;
    onAddComment({ id: crypto.randomUUID(), file: editing.file, line: editing.line, side: editing.side, body: text.trim() });
    setText('');
    setEditing(null);
  };

  if (reel.pending) {
    return (
      <article className="card pending">
        <StoriesBar progress={progress} index={index} />
        <div className="skeleton">
          <div className="sk-col">
            <div className="sk sk-title" />
            <div className="sk sk-code" />
          </div>
          <div className="sk-col narrow">
            <div className="sk sk-intro" />
            <div className="sk sk-sugg" />
          </div>
          <div className="cooking">
            {reel.title.startsWith('Explaining') ? (
              <>
                <span className="cook-emoji">🤔</span>
                <h2>Explaining it simpler…</h2>
                <p className="muted">Smaller steps and the code around it. Almost ready.</p>
              </>
            ) : (
              <>
                <span className="cook-emoji">🍳</span>
                <h2>Cooking a fresh take…</h2>
                <p className="muted">Same code, another angle. It lands right here in the queue.</p>
              </>
            )}
          </div>
        </div>
      </article>
    );
  }

  if (reel.story) {
    const st = reel.story;
    return (
      <article className={`card storycard ${active ? 'active' : ''} ${decision ? 'decided ok' : ''}`}>
        <StoriesBar progress={progress} index={index} />
        <div className="card-head">
          <div className="kicker">
            <span>
              {index + 1}/{total} · round {reel.round}
            </span>
            <span className="badge intro">intro</span>
            {active && hud && <span className="hud">{hud}</span>}
          </div>
        </div>
        <div className="card-body">
          <div className={`story-slide style-${st.style ?? 'statement'} tone-${index % 4}`}>
            <div className="story-in" ref={storyRef}>
              <StoryBody st={st} index={index} />
            </div>
          </div>
          <div className="rail">
            <button className="rail-btn ok" onClick={() => onDecide('ok')} title="Got it (swipe right, Enter, Space or →)">
              <span className="rb-icon">👍</span>
              <span className="rb-label">Got it</span>
              <kbd>↵</kbd>
            </button>
            {onSkipIntro && (
              <button className="rail-btn skip" onClick={onSkipIntro} title="Enough intro — go to the code reels (c). You can come back any time.">
                <span className="rb-icon">⏭</span>
                <span className="rb-label">To code</span>
                <kbd>c</kbd>
              </button>
            )}
            {decision && (
              <button className="rail-btn skip" onClick={onUndo} title="Undo">
                <span className="rb-icon">↩</span>
                <span className="rb-label">Undo</span>
              </button>
            )}
          </div>
        </div>
        <div className="actions">
          <span className="muted hint">
            📖 From the PR description · swipe → got it · ← back · <kbd>c</kbd> skip to code
          </span>
        </div>
      </article>
    );
  }

  const renderBlock = (b: LayoutBlock) => {
    switch (b.type) {
      case 'intro':
        return <IntroView intro={reel.intro} />;
      case 'code': {
        const seg = reel.segments[b.seg ?? -1];
        if (!seg) return null;
        return (
          <SegmentView
            seg={seg}
            comments={draft.comments}
            editing={editing}
            text={text}
            onText={setText}
            onOpen={(line, side) => (setEditing({ file: seg.file, line, side }), setText(''))}
            onSave={save}
            onCancel={() => setEditing(null)}
            onRemove={onRemoveComment}
          />
        );
      }
      case 'note':
        return (
          <div className="note">
            {b.title && <div className="note-title">{b.title}</div>}
            {(b.body ?? '').split('\n').map((line, i) => (
              <div key={i}>
                <Inline text={line} />
              </div>
            ))}
          </div>
        );
      case 'suggestions':
        return (
          <div className="suggestions">
            <h3>
              What may be wrong? <span className="muted">1–{reel.suggestions.length}</span>
            </h3>
            {reel.suggestions.map((s, i) => (
              <label key={s.id} className={`sug sev-${s.severity} ${draft.chosen.includes(s.id) ? 'on' : ''}`}>
                <input type="checkbox" checked={draft.chosen.includes(s.id)} onChange={() => onToggle(s.id)} />
                <kbd>{i + 1}</kbd>
                <span>
                  <b>{s.title}</b> <i className="sev">{s.severity}</i> <span className="muted">{s.detail}</span>
                </span>
              </label>
            ))}
          </div>
        );
    }
  };

  const kindsUsed = [...new Set(layout.links.map((l) => l.kind))];

  return (
    <article className={`card ${active ? 'active' : ''} ${decision ? `decided ${decision.verdict}` : ''}`}>
      <StoriesBar progress={progress} index={index} />
      <div className="card-head">
        <div className="kicker">
          <span>
            {index + 1}/{total} · round {reel.round}
          </span>
          <span className={`badge ${reel.kind}`}>{KIND_LABEL[reel.kind]}</span>
          {reel.fallback && <span className="badge warn">no AI description</span>}
          {decision && <span className={`badge verdict ${decision.verdict}`}>{decision.verdict === 'ok' ? 'OK' : 'Bad'}</span>}
          {active && hud && <span className="hud">{hud}</span>}
        </div>
        <h2>{reel.title}</h2>
      </div>

      <div className="card-body">
      <div className="canvas" ref={canvasRef}>
        {layout.blocks.map((b) => (
          <div
            key={b.id}
            data-block={b.id}
            className={`blk blk-${b.type}${b.type === 'note' ? ` tone-${b.tone ?? 'info'}` : ''}`}
            style={{ gridColumn: `${b.col} / span ${b.w}`, gridRow: `${b.row} / span ${b.h}` }}
          >
            <div className="blk-in">{renderBlock(b)}</div>
          </div>
        ))}
        <svg className="links">
          <defs>
            {kindsUsed.map((k) => (
              <marker
                key={k}
                id={`ah-${reel.id}-${k}`}
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M0,0 L10,5 L0,10 z" style={{ fill: LINK_STYLE[k].color }} />
              </marker>
            ))}
          </defs>
          {drawn.map((l) => {
            const st = LINK_STYLE[l.kind];
            const marker = st.noArrow ? undefined : `url(#ah-${reel.id}-${l.kind})`;
            return (
              <g key={l.key}>
                <path
                  d={l.d}
                  fill="none"
                  style={{ stroke: st.color }}
                  strokeWidth={st.width}
                  strokeDasharray={st.dash || undefined}
                  strokeLinecap="round"
                  markerEnd={marker}
                  markerStart={st.both ? marker : undefined}
                  opacity={0.95}
                />
                {l.label && (
                  <g transform={`translate(${l.lx},${l.ly})`}>
                    <rect x={-(l.label.length * 3.3 + 6)} y={-9} width={l.label.length * 6.6 + 12} height={18} rx={9} style={{ fill: 'var(--bg)', stroke: st.color }} />
                    <text textAnchor="middle" dy="4" fontSize="11" fontWeight={500} style={{ fill: st.color }}>
                      {l.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="rail">
        <button className="rail-btn ok" onClick={() => onDecide('ok')} title="Looks good (o)">
          <span className="rb-icon">✓</span>
          <span className="rb-label">OK</span>
          <kbd>o</kbd>
        </button>
        <button className="rail-btn bad" onClick={() => onDecide('bad')} title="Something is wrong (x)">
          <span className="rb-icon">✗</span>
          <span className="rb-label">Bad</span>
          <kbd>x</kbd>
        </button>
        {!decision && (
          <button className="rail-btn unsure" onClick={onUnsure} title="Not sure: this code comes back a few reels later, explained simpler (n)">
            <span className="rb-icon">🤷</span>
            <span className="rb-label">Not sure</span>
            <kbd>n</kbd>
          </button>
        )}
        {!decision ? (
          <button className="rail-btn skip" onClick={onSkip} title="Skip: a fresh AI take of this code lands in the same spot (s)">
            <span className="rb-icon">↷</span>
            <span className="rb-label">Skip</span>
            <kbd>s</kbd>
          </button>
        ) : (
          <button className="rail-btn skip" onClick={onUndo} title="Undo the answer">
            <span className="rb-icon">↩</span>
            <span className="rb-label">Undo</span>
          </button>
        )}
        <div className="rail-stat" title="Your comments on this reel">
          <span className="rb-icon">💬</span>
          <span className="rb-label">{draft.comments.length}</span>
        </div>
      </div>
      </div>

      <div className="actions">
        {kindsUsed.length > 0 && (
          <span className="legend">
            {kindsUsed.map((k) => (
              <span key={k} style={{ color: LINK_STYLE[k].color }}>
                <i style={{ borderTop: `2px ${LINK_STYLE[k].border} ${LINK_STYLE[k].color}` }} />
                {LINK_STYLE[k].name}
              </span>
            ))}
          </span>
        )}
        <span className="muted hint">
          swipe → OK · ← bad · <kbd>1</kbd>–<kbd>3</kbd> pick · <kbd>k</kbd> back · click a line number to comment
        </span>
      </div>
    </article>
  );
}

/** Segmenty jak w Instagram Stories: jeden na rolkę, kolor = odpowiedź, mieniący się = tu jesteś. */
function StoriesBar({ progress, index }: { progress: ('ok' | 'bad' | 'todo')[]; index: number }) {
  return (
    <div className="stories-bar" aria-hidden>
      {progress.map((p, i) => (
        <span key={i} className={`sb ${p} ${i === index ? 'here' : ''}`} />
      ))}
    </div>
  );
}

/** Pozycja kotwicy: linia kodu (jeśli podana i widoczna) albo cały blok. */
function anchor(canvas: HTMLElement, ep: LinkEndpoint) {
  const blockEl = canvas.querySelector<HTMLElement>(`[data-block="${CSS.escape(ep.block)}"]`);
  if (!blockEl) return null;
  let lineEl: HTMLElement | null = null;
  if (ep.line !== undefined) {
    for (const side of ep.side ? [ep.side] : ['R', 'L']) {
      lineEl = blockEl.querySelector<HTMLElement>(`[data-line="${side}${ep.line}"]`);
      if (lineEl) break;
    }
  }
  const text = lineEl?.querySelector('pre > span');
  return {
    block: blockEl.getBoundingClientRect(),
    row: lineEl ? lineEl.getBoundingClientRect() : null,
    textRight: text ? text.getBoundingClientRect().right : null,
  };
}

/** Krzywe Béziera między blokami: poziomo, gdy bloki są obok siebie, pionowo, gdy jeden nad drugim. */
function computeLinks(canvas: HTMLElement, links: LayoutLink[]): Drawn[] {
  const base = canvas.getBoundingClientRect();
  const out: Drawn[] = [];
  links.forEach((l, key) => {
    const a = anchor(canvas, l.from);
    const b = anchor(canvas, l.to);
    if (!a || !b) return;
    const dx = b.block.left + b.block.width / 2 - (a.block.left + a.block.width / 2);
    const dy = b.block.top + b.block.height / 2 - (a.block.top + a.block.height / 2);
    let x1: number, y1: number, x2: number, y2: number, c1x: number, c1y: number, c2x: number, c2y: number;
    if (Math.abs(dx) >= Math.abs(dy)) {
      // obok siebie: z krawędzi bocznej, na wysokości wskazanej linii
      const right = dx > 0;
      // z linii kodu wychodzimy od końca jej tekstu (przez wolne miejsce), nie z krawędzi bloku
      const exitA = right && a.textRight !== null ? Math.min(a.textRight + 8, a.block.right) : right ? a.block.right : a.block.left;
      const exitB = !right && b.textRight !== null ? Math.min(b.textRight + 8, b.block.right) : right ? b.block.left : b.block.right;
      x1 = exitA - base.left;
      x2 = exitB - base.left;
      y1 = (a.row ? a.row.top + a.row.height / 2 : a.block.top + a.block.height / 2) - base.top;
      y2 = (b.row ? b.row.top + b.row.height / 2 : b.block.top + b.block.height / 2) - base.top;
      const k = Math.max(28, Math.abs(x2 - x1) * 0.5) * (right ? 1 : -1);
      [c1x, c1y, c2x, c2y] = [x1 + k, y1, x2 - k, y2];
      const yB = y2 + base.top;
      if (!a.row && (yB < a.block.top || yB > a.block.bottom)) {
        // cel leży wyżej/niżej niż blok źródłowy: wyjdź z górnej/dolnej krawędzi i wejdź łukiem poziomo w linię
        const up = yB < a.block.top;
        x1 = (right ? a.block.right - 32 : a.block.left + 32) - base.left;
        y1 = (up ? a.block.top : a.block.bottom) - base.top;
        [c1x, c1y, c2x, c2y] = [x1, y2, x1 + (x2 - x1) * 0.35, y2];
      }
    } else {
      // jeden nad drugim: z krawędzi górnej/dolnej
      const down = dy > 0;
      y1 = (down ? a.block.bottom : a.block.top) - base.top;
      y2 = (down ? b.block.top : b.block.bottom) - base.top;
      x1 = a.block.left + a.block.width / 2 - base.left;
      x2 = b.block.left + b.block.width / 2 - base.left;
      const k = Math.max(24, Math.abs(y2 - y1) * 0.5) * (down ? 1 : -1);
      [c1x, c1y, c2x, c2y] = [x1, y1 + k, x2, y2 - k];
    }
    // środek krzywej Béziera (t = 0.5) na etykietę
    const lx = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
    const ly = 0.125 * y1 + 0.375 * c1y + 0.375 * c2y + 0.125 * y2;
    out.push({ key, d: `M${x1},${y1} C${c1x},${c1y} ${c2x},${c2y} ${x2},${y2}`, kind: l.kind, label: l.label, lx, ly });
  });
  return out;
}

function SegmentView(props: {
  seg: Segment;
  comments: CustomComment[];
  editing: { file: string; line: number; side: 'L' | 'R' } | null;
  text: string;
  onText: (v: string) => void;
  onOpen: (line: number, side: 'L' | 'R') => void;
  onSave: () => void;
  onCancel: () => void;
  onRemove: (id: string) => void;
}) {
  const { seg, comments, editing } = props;
  return (
    <div className={`segment ${seg.changed ? '' : 'unchanged'}`}>
      <div className="seg-head" title={seg.file}>
        <code>{seg.file.split('/').slice(-2).join('/')}</code>
        <span className="muted">
          {seg.startLine}–{seg.endLine}
        </span>
        {seg.label && <span className="badge">{seg.label}</span>}
        {!seg.changed && <span className="badge ctx">unchanged</span>}
      </div>
      <table>
        <tbody>
          {seg.lines.map((l, i) => {
            const side: 'L' | 'R' = l.kind === 'del' ? 'L' : 'R';
            const here = comments.filter((c) => c.file === seg.file && c.line === l.no && c.side === side);
            const isEditing = editing && editing.file === seg.file && editing.line === l.no && editing.side === side;
            return (
              <Fragment key={i}>
                <tr className={l.kind} data-line={`${side}${l.no}`}>
                  <td className="no" onClick={() => props.onOpen(l.no, side)} title="Add a comment">
                    {l.no}
                  </td>
                  <td className="sign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ''}</td>
                  <td className="code">
                    <pre>
                      <span>{l.text || ' '}</span>
                    </pre>
                  </td>
                </tr>
                {here.map((c) => (
                  <tr key={c.id} className="comment-row">
                    <td colSpan={3}>
                      💬 {c.body}{' '}
                      <button className="link" onClick={() => props.onRemove(c.id)}>
                        remove
                      </button>
                    </td>
                  </tr>
                ))}
                {isEditing && (
                  <tr className="comment-row">
                    <td colSpan={3}>
                      <textarea
                        autoFocus
                        rows={2}
                        placeholder="Your comment (Ctrl/Cmd+Enter saves, Esc cancels)"
                        value={props.text}
                        onChange={(e) => props.onText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) props.onSave();
                          if (e.key === 'Escape') props.onCancel();
                        }}
                      />
                      <button onClick={props.onSave}>Add</button>{' '}
                      <button className="ghost" onClick={props.onCancel}>
                        Cancel
                      </button>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Liczba „nabija się" od zera (tylko gdy wartość zaczyna się od liczby, np. "54" albo "30 days"). */
function CountUp({ value }: { value: string }) {
  const m = value.match(/^(\d[\d,]*)(.*)$/);
  const target = m ? Number(m[1].replace(/,/g, '')) : NaN;
  const [n, setN] = useState(Number.isFinite(target) ? 0 : target);
  useEffect(() => {
    if (!Number.isFinite(target)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setN(target);
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 800);
      setN(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  if (!m) return <>{value}</>;
  return (
    <>
      {n.toLocaleString('en-US')}
      {m[2]}
    </>
  );
}

/** Treść slajdu intro — każdy styl ma inny układ: hasło, cytat, lista, liczby, przed/po, diagram, pytanie. */
function StoryBody({ st, index }: { st: StorySlide; index: number }) {
  const style = st.style ?? 'statement';
  const head = (
    <>
      <div className="story-emoji">{st.emoji}</div>
      <h2 className="story-headline">{st.headline}</h2>
    </>
  );
  switch (style) {
    case 'quote':
      return (
        <div className="sb-quote">
          <span className="quote-mark">“</span>
          <blockquote className="story-text big">
            <Highlighted text={st.body} mark={st.highlight} />
          </blockquote>
          <div className="quote-cite">
            {st.emoji} {st.headline} <span className="muted">— from the PR description</span>
          </div>
        </div>
      );
    case 'list':
      return (
        <>
          {head}
          <ol className="sb-list">
            {(st.points ?? []).map((p, i) => (
              <li key={i} style={{ animationDelay: `${0.08 * i}s` }}>
                <span className="sb-num">{i + 1}</span>
                <span>{p}</span>
              </li>
            ))}
          </ol>
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'stat':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          <div className="sb-stats">
            {(st.stats ?? []).map((s, i) => (
              <div key={i} className="sb-stat" style={{ animationDelay: `${0.1 * i}s` }}>
                <div className="sb-stat-value">
                  <CountUp value={s.value} />
                </div>
                <div className="sb-stat-label">{s.label}</div>
              </div>
            ))}
          </div>
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'compare':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          <div className="sb-compare">
            <div className="sb-side before">
              <div className="sb-side-label">Before</div>
              <p>{st.before}</p>
            </div>
            <div className="sb-arrow" aria-hidden>
              <svg viewBox="0 0 60 24">
                <path d="M2 12 H52 M42 3 L54 12 L42 21" />
              </svg>
            </div>
            <div className="sb-side after">
              <div className="sb-side-label">After</div>
              <p>{st.after}</p>
            </div>
          </div>
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'flow':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          <div className="sb-flow">
            {(st.steps ?? []).map((s, i, all) => (
              <Fragment key={i}>
                <div className="sb-node" style={{ animationDelay: `${0.12 * i}s` }}>
                  <div className="sb-node-icon">{s.emoji ?? i + 1}</div>
                  <div className="sb-node-label">{s.label}</div>
                </div>
                {i < all.length - 1 && (
                  <svg className="sb-flow-arrow" viewBox="0 0 48 20" aria-hidden style={{ animationDelay: `${0.12 * i + 0.06}s` }}>
                    <path d="M2 10 H40 M32 3 L42 10 L32 17" />
                  </svg>
                )}
              </Fragment>
            ))}
          </div>
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'question':
      return (
        <div className="sb-question">
          <div className="sb-qmark">?</div>
          <div>
            <h2 className="story-headline">{st.headline}</h2>
            <p className="story-text">
              <Highlighted text={st.body} mark={st.highlight} />
            </p>
          </div>
        </div>
      );
    case 'glance':
    case 'statement':
    default:
      return (
        <div className={`sb-statement ${style === 'statement' && index % 2 ? 'centered' : ''}`}>
          {head}
          <p className="story-text">
            <Highlighted text={st.body} mark={st.highlight} />
          </p>
          {st.facts && st.facts.length > 0 && (
            <div className="story-facts">
              {st.facts.map((f) => (
                <span key={f} className="story-fact">
                  {f}
                </span>
              ))}
            </div>
          )}
        </div>
      );
  }
}

/** Tekst slajdu z wyróżnioną frazą (pierwsze wystąpienie, bez względu na wielkość liter). */
function Highlighted({ text, mark }: { text: string; mark?: string }) {
  const i = mark ? text.toLowerCase().indexOf(mark.toLowerCase()) : -1;
  if (!mark || i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="story-mark">{text.slice(i, i + mark.length)}</mark>
      {text.slice(i + mark.length)}
    </>
  );
}

/** `kod` w odwrotnych apostrofach renderujemy jako <code>. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/g).map((part, i) =>
        part.startsWith('`') && part.endsWith('`') && part.length > 2 ? <code key={i}>{part.slice(1, -1)}</code> : <span key={i}>{part}</span>,
      )}
    </>
  );
}

function IntroView({ intro }: { intro: ReelIntro }) {
  const rows: [string, string | undefined][] = [
    ['What', intro.what],
    ['Why', intro.why],
    ['Check', intro.watch],
  ];
  return (
    <dl className="intro">
      {rows.map(([k, v]) =>
        v ? (
          <div key={k} className={`row-${k.toLowerCase()}`}>
            <dt>{k}</dt>
            <dd>
              <Inline text={v} />
            </dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}
