import { useMemo, useState } from 'react';
import type {
  BlastRadiusData,
  BlueprintDiagramData,
  DuelData,
  ExploitData,
  FilmstripFrame,
  StageSourceRef,
} from '@dr/shared';

const FLOW_LAYERS = ['client', 'api', 'logic', 'storage'] as const;
const LAYER_META: Record<'client' | 'api' | 'logic' | 'storage' | 'shared', { tag: string; color: string }> = {
  client: { tag: 'UI / CLIENT', color: '#38bdf8' },
  api: { tag: 'API / ROUTES', color: '#a78bfa' },
  logic: { tag: 'DOMAIN LOGIC', color: '#34d399' },
  storage: { tag: 'STORAGE / I/O', color: '#fbbf24' },
  shared: { tag: 'SHARED CONTRACT', color: '#f472b6' },
};

const STATUS_COLORS: Record<'new' | 'modified' | 'existing', { border: string; bg: string; pill: string; text: string }> = {
  new: { border: '#22c55e', bg: 'rgba(34, 197, 94, 0.12)', pill: 'rgba(34, 197, 94, 0.24)', text: '#86efac' },
  modified: { border: '#f59e0b', bg: 'rgba(245, 158, 11, 0.12)', pill: 'rgba(245, 158, 11, 0.24)', text: '#fde68a' },
  existing: { border: '#64748b', bg: 'rgba(51, 65, 85, 0.45)', pill: 'rgba(148, 163, 184, 0.2)', text: '#cbd5e1' },
};

function shortText(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

export function BlueprintDiagram({
  data,
  onCommentElement,
}: {
  data: BlueprintDiagramData;
  onCommentElement?: (label: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(data.nodes[0]?.id ?? null);

  const layout = useMemo(() => {
    const NODE_W = 208;
    const NODE_H = 86;
    const COL_GAP = 128; // wide empty channel for adjacent horizontal arrows + labels
    const GAP_Y = 58;    // generous vertical channel for same-column arrows + labels
    const PAD_X = 40;
    const LANE_H = 38;

    const flowCols = FLOW_LAYERS.map((layer) => ({
      layer,
      nodes: data.nodes.filter((n) => n.layer === layer),
    })).filter((c) => c.nodes.length > 0);

    const sharedNodes = data.nodes.filter((n) => n.layer === 'shared');
    const colIndexOf = new Map<string, number>();
    const rowIndexOf = new Map<string, number>();
    flowCols.forEach((col, ci) => {
      col.nodes.forEach((n, ri) => {
        colIndexOf.set(n.id, ci);
        rowIndexOf.set(n.id, ri);
      });
    });

    // Count skip-column edges (|colA - colB| >= 2) so we reserve dedicated overhead bus lanes ABOVE all boxes!
    const skipEdgeIndices: number[] = [];
    const sharedEdgeIndices: number[] = [];
    data.edges.forEach((e, i) => {
      const ca = colIndexOf.get(e.from);
      const cb = colIndexOf.get(e.to);
      if (ca === undefined || cb === undefined) {
        sharedEdgeIndices.push(i);
      } else if (Math.abs(ca - cb) >= 2) {
        skipEdgeIndices.push(i);
      }
    });

    const PAD_TOP = 32 + skipEdgeIndices.length * LANE_H;
    const colCount = Math.max(1, flowCols.length);
    const W = Math.max(840, PAD_X * 2 + colCount * NODE_W + Math.max(0, colCount - 1) * COL_GAP);

    const positioned = new Map<
      string,
      { node: BlueprintDiagramData['nodes'][number]; x: number; y: number; w: number; h: number; col: number; row: number }
    >();

    const maxRows = Math.max(1, ...flowCols.map((c) => c.nodes.length));
    const flowAreaH = maxRows * NODE_H + Math.max(0, maxRows - 1) * GAP_Y;
    const totalFlowW = colCount * NODE_W + Math.max(0, colCount - 1) * COL_GAP;
    const startFlowX = (W - totalFlowW) / 2;

    let maxFlowBottom = PAD_TOP + flowAreaH;
    flowCols.forEach((col, ci) => {
      const x = startFlowX + ci * (NODE_W + COL_GAP);
      const colH = col.nodes.length * NODE_H + Math.max(0, col.nodes.length - 1) * GAP_Y;
      const startY = PAD_TOP + (flowAreaH - colH) / 2;
      col.nodes.forEach((node, ni) => {
        const y = startY + ni * (NODE_H + GAP_Y);
        positioned.set(node.id, { node, x, y, w: NODE_W, h: NODE_H, col: ci, row: ni });
        maxFlowBottom = Math.max(maxFlowBottom, y + NODE_H);
      });
    });

    const sharedBandGap = 64 + Math.max(0, sharedEdgeIndices.length - 1) * 26;
    if (sharedNodes.length > 0) {
      const sharedY = maxFlowBottom + sharedBandGap;
      const sw = Math.min(250, (W - PAD_X * 2 - Math.max(0, sharedNodes.length - 1) * 32) / sharedNodes.length);
      const totalSw = sharedNodes.length * sw + Math.max(0, sharedNodes.length - 1) * 32;
      const startX = (W - totalSw) / 2;
      sharedNodes.forEach((node, si) => {
        positioned.set(node.id, {
          node,
          x: startX + si * (sw + 32),
          y: sharedY,
          w: sw,
          h: 74,
          col: -1,
          row: si,
        });
      });
      maxFlowBottom = sharedY + 74;
    }

    // Precompute collision-free routed paths for every edge
    const gapCounters = new Map<string, number>();
    const routedEdges = data.edges.map((edge, idx) => {
      const from = positioned.get(edge.from);
      const to = positioned.get(edge.to);
      if (!from || !to) return null;

      const isShared = from.col === -1 || to.col === -1;
      const skipLane = skipEdgeIndices.indexOf(idx);

      let pathD = '';
      let labelX = 0;
      let labelY = 0;

      if (skipLane !== -1) {
        // Overhead bus lane strictly ABOVE all boxes — zero chance of crossing any node!
        const busY = 24 + skipLane * LANE_H;
        const x1 = from.x + from.w / 2;
        const y1 = from.y - 2;
        const x2 = to.x + to.w / 2;
        const y2 = to.y - 7;
        const r = 14;
        const dir = x2 >= x1 ? 1 : -1;
        pathD = [
          `M ${x1} ${y1}`,
          `L ${x1} ${busY + r}`,
          `Q ${x1} ${busY} ${x1 + dir * r} ${busY}`,
          `L ${x2 - dir * r} ${busY}`,
          `Q ${x2} ${busY} ${x2} ${busY + r}`,
          `L ${x2} ${y2}`,
        ].join(' ');
        labelX = (x1 + x2) / 2;
        labelY = busY;
      } else if (isShared) {
        // Clean bottom-lane routing between flow nodes and bottom Shared layer
        const sLane = sharedEdgeIndices.indexOf(idx);
        const upper = from.col !== -1 ? from : to;
        const lower = from.col === -1 ? from : to;
        const goDown = from === upper;
        const busY = upper.y + upper.h + 26 + sLane * 24;
        const x1 = upper.x + upper.w / 2;
        const x2 = lower.x + lower.w / 2;
        if (goDown) {
          pathD = `M ${x1} ${upper.y + upper.h + 2} L ${x1} ${busY} L ${x2} ${busY} L ${x2} ${lower.y - 7}`;
        } else {
          pathD = `M ${x2} ${lower.y - 2} L ${x2} ${busY} L ${x1} ${busY} L ${x1} ${upper.y + upper.h + 7}`;
        }
        labelX = (x1 + x2) / 2;
        labelY = busY;
      } else if (from.col === to.col) {
        // Same-column vertical edge: runs cleanly in the 58px vertical gap between stacked boxes
        const goDown = to.y > from.y;
        const x = from.x + from.w / 2;
        const y1 = goDown ? from.y + from.h + 2 : from.y - 2;
        const y2 = goDown ? to.y - 7 : to.y + to.h + 7;
        pathD = `M ${x} ${y1} L ${x} ${y2}`;
        labelX = x;
        labelY = (y1 + y2) / 2;
      } else {
        // Adjacent-column horizontal edge: runs strictly inside the 128px empty channel between columns!
        const goRight = to.col > from.col;
        const gapKey = `${Math.min(from.col, to.col)}-${Math.max(from.col, to.col)}`;
        const count = gapCounters.get(gapKey) ?? 0;
        gapCounters.set(gapKey, count + 1);

        const x1 = goRight ? from.x + from.w + 2 : from.x - 2;
        const x2 = goRight ? to.x - 7 : to.x + to.w + 7;
        const y1 = from.y + from.h / 2;
        const y2 = to.y + to.h / 2;
        const mx = (x1 + x2) / 2;
        pathD = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
        labelX = mx;
        labelY = (y1 + y2) / 2 + (count % 2 === 0 ? -12 : 14);
      }

      return { idx, edge, pathD, labelX, labelY, isShared };
    });

    return { width: W, height: Math.max(280, maxFlowBottom + 36), positioned, routedEdges };
  }, [data.nodes, data.edges]);

  const activeEdges = useMemo(() => {
    const s = new Set<number>();
    if (!selectedId) return s;
    data.edges.forEach((e, i) => {
      if (e.from === selectedId || e.to === selectedId) s.add(i);
    });
    return s;
  }, [data.edges, selectedId]);

  const connectedNodes = useMemo(() => {
    const s = new Set<string>();
    if (!selectedId) return s;
    s.add(selectedId);
    for (const e of data.edges) {
      if (e.from === selectedId) s.add(e.to);
      if (e.to === selectedId) s.add(e.from);
    }
    return s;
  }, [data.edges, selectedId]);

  const selected = data.nodes.find((n) => n.id === selectedId) ?? data.nodes[0];

  return (
    <div className="vs-diagram-wrap">
      <div className="vs-diagram-legend">
        <span><i className="dot new" /> New module</span>
        <span><i className="dot modified" /> Modified</span>
        <span><i className="dot existing" /> Existing</span>
        <span className="vs-diagram-tip">Click any box to trace connections</span>
      </div>

      <div className="vs-svg-canvas">
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="vs-arch-svg"
          role="img"
          aria-label="System design architecture diagram"
        >
          <defs>
            <pattern id="vs-grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" fill="rgba(148, 163, 184, 0.16)" />
            </pattern>
            <marker id="vs-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="rgba(148, 163, 184, 0.7)" />
            </marker>
            <marker id="vs-arrow-lit" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#38bdf8" />
            </marker>
          </defs>

          <rect x="0" y="0" width={layout.width} height={layout.height} fill="url(#vs-grid)" rx="14" />

          {/* Routed edges behind nodes (guaranteed outside node bounding boxes) */}
          {layout.routedEdges.map((item) => {
            if (!item) return null;
            const { idx, edge, pathD, labelX, labelY, isShared } = item;
            const lit = activeEdges.has(idx);
            const labelText = edge.label ? shortText(edge.label, 18) : '';
            const pillW = labelText ? Math.min(116, labelText.length * 5.9 + 16) : 0;

            return (
              <g key={idx} className={`vs-svg-edge ${lit ? 'lit' : selectedId ? 'dim' : ''}`}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={lit ? '#38bdf8' : 'rgba(148, 163, 184, 0.5)'}
                  strokeWidth={lit ? 2.5 : 1.75}
                  strokeDasharray={isShared ? '5 4' : undefined}
                  markerEnd={lit ? 'url(#vs-arrow-lit)' : 'url(#vs-arrow)'}
                />
                {labelText && (
                  <g transform={`translate(${labelX}, ${labelY})`}>
                    <rect
                      x={-pillW / 2}
                      y={-10}
                      width={pillW}
                      height={19}
                      rx={9.5}
                      fill={lit ? '#0c4a6e' : '#0b1324'}
                      stroke={lit ? '#38bdf8' : 'rgba(148, 163, 184, 0.38)'}
                      strokeWidth={1}
                    />
                    <text
                      textAnchor="middle"
                      y={3}
                      fontSize="9.8"
                      fontWeight="600"
                      fill={lit ? '#e0f2fe' : '#cbd5e1'}
                    >
                      {labelText}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Interactive Node Boxes */}
          {[...layout.positioned.values()].map(({ node, x, y, w, h }) => {
            const st = STATUS_COLORS[node.status];
            const lm = LAYER_META[node.layer];
            const isSel = node.id === selectedId;
            const isDim = !!selectedId && !connectedNodes.has(node.id);

            return (
              <g
                key={node.id}
                transform={`translate(${x}, ${y})`}
                className={`vs-svg-node ${isSel ? 'selected' : ''} ${isDim ? 'dim' : ''}`}
                onClick={() => setSelectedId(node.id)}
                style={{ cursor: 'pointer' }}
              >
                <rect
                  width={w}
                  height={h}
                  rx={12}
                  fill={isSel ? 'rgba(15, 23, 42, 0.98)' : 'rgba(15, 23, 42, 0.92)'}
                  stroke={isSel ? '#38bdf8' : st.border}
                  strokeWidth={isSel ? 2.5 : 1.6}
                />
                <rect x={0} y={10} width={4} height={h - 20} rx={2} fill={st.border} />
                <text x={14} y={22} fontSize="9" fontWeight="700" fill={lm.color} letterSpacing="0.05em">
                  {lm.tag}
                </text>
                <rect x={w - 64} y={10} width={54} height={16} rx={8} fill={st.pill} />
                <text x={w - 37} y={21} textAnchor="middle" fontSize="8.5" fontWeight="700" fill={st.text}>
                  {node.status.toUpperCase()}
                </text>
                <text x={14} y={46} fontSize="13.2" fontWeight="700" fill="#f8fafc">
                  {shortText(node.label, 21)}
                </text>
                <text x={14} y={65} fontSize="10.2" fill="#94a3b8">
                  {shortText(node.role, 29)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {selected && (
        <div className="vs-bp-inspector">
          <span className={`vs-bp-pill ${selected.status}`}>{selected.status}</span>
          <strong>{selected.label}</strong>
          <span className="muted">({LAYER_META[selected.layer].tag})</span>
          <span>— {selected.role}</span>
          {onCommentElement && (
            <button
              type="button"
              className="vs-comment-chip"
              onClick={() => onCommentElement(selected.label)}
              title={`Add a comment about ${selected.label}`}
            >
              💬 Comment
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function DuelCard({
  data,
  onCommentElement,
}: {
  data: DuelData;
  onCommentElement?: (label: string) => void;
}) {
  return (
    <div className="vs-duel">
      <div className="vs-duel-grid">
        <div className="vs-duel-side chosen">
          <div className="vs-duel-tag-row">
            <span className="vs-duel-tag">✅ Chosen in PR</span>
            {onCommentElement && (
              <button type="button" className="vs-comment-chip" onClick={() => onCommentElement(data.chosen.title)}>
                💬 Comment
              </button>
            )}
          </div>
          <h3>{data.chosen.title}</h3>
          <ul className="vs-duel-list">
            {data.chosen.pros.map((p, i) => (
              <li key={`p-${i}`} className="pro">
                <span>+</span> {p}
              </li>
            ))}
            {data.chosen.cons.map((c, i) => (
              <li key={`c-${i}`} className="con">
                <span>−</span> {c}
              </li>
            ))}
          </ul>
        </div>
        <div className="vs-duel-vs" aria-hidden>
          VS
        </div>
        <div className="vs-duel-side alt">
          <div className="vs-duel-tag-row">
            <span className="vs-duel-tag">🧭 Alternative</span>
            {onCommentElement && (
              <button type="button" className="vs-comment-chip" onClick={() => onCommentElement(data.alternative.title)}>
                💬 Comment
              </button>
            )}
          </div>
          <h3>{data.alternative.title}</h3>
          <ul className="vs-duel-list">
            {data.alternative.pros.map((p, i) => (
              <li key={`p-${i}`} className="pro">
                <span>+</span> {p}
              </li>
            ))}
            {data.alternative.cons.map((c, i) => (
              <li key={`c-${i}`} className="con">
                <span>−</span> {c}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {data.verdict && (
        <div className="vs-duel-verdict">
          <span>⚖️</span> <span>{data.verdict}</span>
        </div>
      )}
    </div>
  );
}

export function ExploitCard({
  data,
  sourceRefs,
  onCommentElement,
}: {
  data: ExploitData;
  sourceRefs?: StageSourceRef[];
  onCommentElement?: (label: string) => void;
}) {
  const [showProof, setShowProof] = useState(false);
  const proofs = (sourceRefs ?? []).filter((r) => r.snippet && r.snippet.length > 0);

  return (
    <div className={`vs-exploit sev-${data.severity}`}>
      <div className="vs-exploit-chain">
        <div className="vs-exploit-step attack">
          <span className="vs-exploit-kicker">🧨 Attack / Trigger</span>
          <code className="vs-exploit-val">{data.attack}</code>
        </div>
        <span className="vs-exploit-arrow" aria-hidden>
          →
        </span>
        <div className="vs-exploit-step target">
          <span className="vs-exploit-kicker">🎯 Target</span>
          <span className="vs-exploit-val">{data.target}</span>
        </div>
        <span className="vs-exploit-arrow" aria-hidden>
          →
        </span>
        <div className="vs-exploit-step impact">
          <span className="vs-exploit-kicker">💥 Impact ({data.severity})</span>
          <span className="vs-exploit-val">{data.impact}</span>
        </div>
      </div>

      {data.mitigation && (
        <div className="vs-exploit-fix">
          <strong>🛡️ Fix:</strong> {data.mitigation}
        </div>
      )}

      {(proofs.length > 0 || onCommentElement) && (
        <div className="vs-proof-wrap">
          <div className="vs-proof-actions">
            {proofs.length > 0 && (
              <button
                type="button"
                className={`vs-proof-btn ${showProof ? 'open' : ''}`}
                onClick={() => setShowProof((v) => !v)}
              >
                {showProof ? '🙈 Hide code proof' : `🔍 Flip for code proof (${proofs[0].file.split('/').pop()}:${proofs[0].line})`}
              </button>
            )}
            {onCommentElement && (
              <button
                type="button"
                className="vs-comment-chip"
                onClick={() => onCommentElement(data.target)}
              >
                💬 Comment on {data.target}
              </button>
            )}
          </div>
          {showProof && proofs.length > 0 && (
            <div className="vs-proof-drawer">
              {proofs.map((ref, idx) => (
                <div key={idx} className="vs-proof-block">
                  <div className="vs-proof-file">
                    <span>
                      {ref.file}:{ref.line}
                    </span>
                    {ref.reason && <span className="muted">{ref.reason}</span>}
                  </div>
                  <pre className="vs-proof-code">
                    {(ref.snippet ?? []).map((l, i) => (
                      <div key={i} className={`vs-proof-line kind-${l.kind}`}>
                        <span className="vs-proof-no">{l.no}</span>
                        <span className="vs-proof-sign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' '}</span>
                        <span>{l.text}</span>
                      </div>
                    ))}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function FilmstripCard({
  frames,
  sourceRefs,
  onCommentElement,
}: {
  frames: FilmstripFrame[];
  sourceRefs?: StageSourceRef[];
  onCommentElement?: (label: string) => void;
}) {
  const [showProof, setShowProof] = useState(false);
  const proofs = (sourceRefs ?? []).filter((r) => r.snippet && r.snippet.length > 0);

  return (
    <div className="vs-filmstrip-wrap">
      <div className="vs-filmstrip">
        {frames.map((f, i) => (
          <div key={i} className="vs-frame-slot">
            <div
              className={`vs-frame status-${f.status} ${onCommentElement ? 'clickable' : ''}`}
              onClick={() => onCommentElement?.(`Step ${f.step} · ${f.actor}`)}
              title={onCommentElement ? `Click to comment on Step ${f.step} (${f.actor})` : undefined}
            >
              <div className="vs-frame-top">
                <span className="vs-frame-step">#{f.step}</span>
                <span className="vs-frame-actor">{f.actor}</span>
                <span className="vs-frame-icon">{f.status === 'boom' ? '💥' : f.status === 'warn' ? '⚠️' : '✅'}</span>
              </div>
              <div className="vs-frame-action">{f.action}</div>
              {f.detail && <div className="vs-frame-detail">{f.detail}</div>}
              {onCommentElement && <span className="vs-frame-comment-hint">💬 Comment</span>}
            </div>
            {i < frames.length - 1 && (
              <span className="vs-frame-arrow" aria-hidden>
                →
              </span>
            )}
          </div>
        ))}
      </div>
      {(proofs.length > 0 || onCommentElement) && (
        <div className="vs-proof-wrap">
          <div className="vs-proof-actions">
            {proofs.length > 0 && (
              <button
                type="button"
                className={`vs-proof-btn ${showProof ? 'open' : ''}`}
                onClick={() => setShowProof((v) => !v)}
              >
                {showProof ? '🙈 Hide code proof' : `🔍 Flip for code proof (${proofs[0].file.split('/').pop()}:${proofs[0].line})`}
              </button>
            )}
            {onCommentElement && (
              <button
                type="button"
                className="vs-comment-chip"
                onClick={() => onCommentElement('Scenario flow')}
              >
                💬 Comment on flow
              </button>
            )}
          </div>
          {showProof && proofs.length > 0 && (
            <div className="vs-proof-drawer">
              {proofs.map((ref, idx) => (
                <div key={idx} className="vs-proof-block">
                  <div className="vs-proof-file">
                    <span>
                      {ref.file}:{ref.line}
                    </span>
                    {ref.reason && <span className="muted">{ref.reason}</span>}
                  </div>
                  <pre className="vs-proof-code">
                    {(ref.snippet ?? []).map((l, i) => (
                      <div key={i} className={`vs-proof-line kind-${l.kind}`}>
                        <span className="vs-proof-no">{l.no}</span>
                        <span className="vs-proof-sign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' '}</span>
                        <span>{l.text}</span>
                      </div>
                    ))}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function BlastRadiusCard({
  data,
  onCommentElement,
}: {
  data: BlastRadiusData;
  onCommentElement?: (label: string) => void;
}) {
  return (
    <div className="vs-blast">
      <div className="vs-blast-core">
        <span className="vs-blast-kicker">🎯 Core Change</span>
        <strong>{data.center}</strong>
        {onCommentElement && (
          <button type="button" className="vs-comment-chip" onClick={() => onCommentElement(data.center)}>
            💬 Comment
          </button>
        )}
      </div>
      <div className="vs-blast-rings">
        <div className="vs-blast-ring direct">
          <div className="vs-blast-ring-head">⚡ Direct Impact</div>
          {data.direct.map((d, i) => (
            <div
              key={i}
              className={`vs-blast-item ${onCommentElement ? 'clickable' : ''}`}
              onClick={() => onCommentElement?.(d.name)}
              title={onCommentElement ? `Click to comment on ${d.name}` : undefined}
            >
              <strong>{d.name}</strong>
              <span>{d.note}</span>
            </div>
          ))}
        </div>
        <div className="vs-blast-ring ripple">
          <div className="vs-blast-ring-head">🌊 Ripple Risk</div>
          {data.ripple.map((r, i) => (
            <div
              key={i}
              className={`vs-blast-item ${onCommentElement ? 'clickable' : ''}`}
              onClick={() => onCommentElement?.(r.name)}
              title={onCommentElement ? `Click to comment on ${r.name}` : undefined}
            >
              <strong>{r.name}</strong>
              <span>{r.note}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
