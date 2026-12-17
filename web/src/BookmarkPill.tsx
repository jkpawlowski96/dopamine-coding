import { useEffect, useState } from 'react';
import type { BookmarkPriority, ReviewBookmark, SessionBookmarksResponse } from '@dr/shared';
import {
  deleteSessionBookmark,
  fetchSessionBookmarks,
  toggleSessionBookmark,
} from './api';

interface BookmarkPillProps {
  sessionId: string;
  onJumpToLine?: (file: string, line: number) => void;
}

const PRIORITY_COLORS: Record<BookmarkPriority, string> = {
  low: '#94a3b8',
  normal: '#38bdf8',
  high: '#f43f5e',
};

export function BookmarkPill({ sessionId, onJumpToLine }: BookmarkPillProps) {
  const [data, setData] = useState<SessionBookmarksResponse | null>(null);
  const [open, setOpen] = useState(false);
  const [onlyUnresolved, setOnlyUnresolved] = useState(false);

  const reload = async () => {
    const res = await fetchSessionBookmarks(sessionId, { onlyUnresolved });
    setData(res);
  };

  useEffect(() => {
    void reload();
  }, [sessionId, onlyUnresolved]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handleToggle = async (bm: ReviewBookmark) => {
    await toggleSessionBookmark(sessionId, bm.id);
    await reload();
  };

  const handleDelete = async (bm: ReviewBookmark) => {
    await deleteSessionBookmark(sessionId, bm.id);
    await reload();
  };

  const count = data?.summary.unresolved ?? 0;
  const highCount = data?.summary.highPriority ?? 0;

  return (
    <div style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '4px 10px',
          borderRadius: 999,
          border: '1px solid rgba(148, 163, 184, 0.35)',
          background: highCount > 0 ? 'rgba(244, 63, 94, 0.14)' : 'rgba(15, 23, 42, 0.6)',
          color: '#f8fafc',
          fontSize: 12,
          cursor: 'pointer',
        }}
      >
        <span>Bookmarks</span>
        <strong>{count}</strong>
        {highCount > 0 && (
          <span style={{ color: PRIORITY_COLORS.high, fontWeight: 700 }}>({highCount} high)</span>
        )}
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            right: 0,
            top: 'calc(100% + 8px)',
            width: 340,
            maxHeight: 380,
            overflowY: 'auto',
            borderRadius: 12,
            border: '1px solid rgba(148, 163, 184, 0.28)',
            background: '#0f172a',
            padding: 12,
            zIndex: 50,
            boxShadow: '0 14px 32px rgba(0, 0, 0, 0.45)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: '#e2e8f0' }}>
              Review Focus Bookmarks ({data?.summary.total ?? 0})
            </span>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#94a3b8' }}>
              <input
                type="checkbox"
                checked={onlyUnresolved}
                onChange={(e) => setOnlyUnresolved(e.target.checked)}
              />
              Open only
            </label>
          </div>

          {!data || data.items.length === 0 ? (
            <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>No bookmarks saved for this review session.</p>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {data.items.map((bm) => (
                <li
                  key={bm.id}
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(30, 41, 59, 0.75)',
                    borderLeft: `3px solid ${PRIORITY_COLORS[bm.priority]}`,
                    opacity: bm.resolved ? 0.55 : 1,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => onJumpToLine?.(bm.file, bm.line)}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        color: '#7dd3fc',
                        fontSize: 11,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      {bm.file}:{bm.line}
                    </button>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => void handleToggle(bm)}
                        style={{ fontSize: 11, cursor: 'pointer' }}
                      >
                        {bm.resolved ? 'Reopen' : 'Resolve'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(bm)}
                        style={{ fontSize: 11, cursor: 'pointer', color: '#fda4af' }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  <p style={{ margin: '6px 0 0', fontSize: 12, color: '#e2e8f0' }}>{bm.note}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
