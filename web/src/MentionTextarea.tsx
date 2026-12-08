import { useEffect, useMemo, useRef, useState } from 'react';
import type { GitHubMentionUser, PrInfo } from '@dr/shared';
import { api } from './api';

const CLIENT_CACHE_TTL_MS = 5 * 60_000;
const clientMentionCache = new Map<string, { expiresAt: number; users: GitHubMentionUser[] }>();
const inflightRequests = new Map<string, Promise<GitHubMentionUser[]>>();

function loadMentionUsers(owner: string, repo: string, prNumber?: number, q?: string): Promise<GitHubMentionUser[]> {
  const cleanQ = q?.trim().toLowerCase() ?? '';
  const key = `${owner.toLowerCase()}/${repo.toLowerCase()}#${prNumber ?? 0}?q=${cleanQ}`;
  const cached = clientMentionCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.users);
  }
  const existing = inflightRequests.get(key);
  if (existing) return existing;

  const p = api
    .mentionUsers(owner, repo, prNumber, cleanQ || undefined)
    .then((res) => {
      clientMentionCache.set(key, { expiresAt: Date.now() + CLIENT_CACHE_TTL_MS, users: res.users });
      return res.users;
    })
    .catch(() => [])
    .finally(() => {
      inflightRequests.delete(key);
    });
  inflightRequests.set(key, p);
  return p;
}

/** Wykrywa aktywny token `@login` bezpośrednio przed pozycją kursora. */
function detectMention(value: string, caret: number): { start: number; end: number; query: string } | null {
  const before = value.slice(0, caret);
  const m = before.match(/(^|[\s([{\-])@([a-zA-Z0-9_-]{0,39})$/);
  if (!m) return null;
  const query = m[2];
  const start = caret - query.length - 1; // indeks znaku '@'
  return { start, end: caret, query };
}

function initialsOf(u: GitHubMentionUser): string {
  const src = (u.name || u.login).trim();
  const parts = src.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export interface MentionTextareaProps {
  value: string;
  onChange: (next: string) => void;
  pr: Pick<PrInfo, 'owner' | 'repo' | 'number'>;
  placeholder?: string;
  rows?: number;
  className?: string;
  autoFocus?: boolean;
  onSubmit?: () => void;
  onCancel?: () => void;
  textareaRef?: React.RefObject<HTMLTextAreaElement>;
}

/**
 * Pole tekstowe komentarza z autouzupełnianiem wzmianek GitHub (`@login`).
 * Wspiera nawigację strzałkami, Enter/Tab, kliknięcie myszą oraz Cmd/Ctrl+Enter do zapisu.
 */
export function MentionTextarea({
  value,
  onChange,
  pr,
  placeholder,
  rows = 3,
  className,
  autoFocus,
  onSubmit,
  onCancel,
  textareaRef: externalRef,
}: MentionTextareaProps) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const taRef = externalRef ?? internalRef;
  const [users, setUsers] = useState<GitHubMentionUser[]>([]);
  const [extraUsers, setExtraUsers] = useState<GitHubMentionUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [caret, setCaret] = useState(value.length);
  const [focused, setFocused] = useState(Boolean(autoFocus));
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  // Prefetch bazowej listy użytkowników z PR / repo
  useEffect(() => {
    let alive = true;
    setLoading(true);
    loadMentionUsers(pr.owner, pr.repo, pr.number)
      .then((list) => {
        if (alive) setUsers(list);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [pr.owner, pr.repo, pr.number]);

  const activeMention = useMemo(() => detectMention(value, caret), [value, caret]);
  const mentionOpen = focused && activeMention !== null && dismissedAt !== activeMention.start;

  // Dynamiczne dopytanie GitHuba dla dużych repozytoriów, gdy lokalna lista ma mało trafień
  useEffect(() => {
    if (!mentionOpen || !activeMention || activeMention.query.length < 2) {
      setExtraUsers([]);
      return;
    }
    const q = activeMention.query.toLowerCase();
    const localCount = users.filter(
      (u) => u.login.toLowerCase().includes(q) || (u.name?.toLowerCase().includes(q) ?? false),
    ).length;
    if (localCount >= 5) return;

    let alive = true;
    const timer = setTimeout(() => {
      loadMentionUsers(pr.owner, pr.repo, pr.number, activeMention.query).then((list) => {
        if (alive) setExtraUsers(list);
      });
    }, 180);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [mentionOpen, activeMention?.query, users, pr.owner, pr.repo, pr.number]);

  const suggestions = useMemo(() => {
    if (!mentionOpen || !activeMention) return [];
    const q = activeMention.query.toLowerCase();
    const merged = new Map<string, GitHubMentionUser>();
    for (const u of users) merged.set(u.login.toLowerCase(), u);
    for (const u of extraUsers) {
      if (!merged.has(u.login.toLowerCase())) merged.set(u.login.toLowerCase(), u);
    }
    const list = [...merged.values()].filter(
      (u) => !q || u.login.toLowerCase().includes(q) || (u.name?.toLowerCase().includes(q) ?? false),
    );
    if (q) {
      list.sort((a, b) => {
        const ap = a.login.toLowerCase().startsWith(q) ? 0 : 1;
        const bp = b.login.toLowerCase().startsWith(q) ? 0 : 1;
        if (ap !== bp) return ap - bp;
        return a.login.toLowerCase().localeCompare(b.login.toLowerCase());
      });
    }
    return list.slice(0, 8);
  }, [mentionOpen, activeMention, users, extraUsers]);

  useEffect(() => {
    setActiveIdx(0);
  }, [activeMention?.query, activeMention?.start]);

  const insertMention = (user: GitHubMentionUser) => {
    if (!activeMention) return;
    const insertion = `@${user.login} `;
    const next = value.slice(0, activeMention.start) + insertion + value.slice(activeMention.end);
    const nextCaret = activeMention.start + insertion.length;
    onChange(next);
    setCaret(nextCaret);
    setDismissedAt(null);
    requestAnimationFrame(() => {
      const el = taRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const syncCaret = () => {
    const el = taRef.current;
    if (el) setCaret(el.selectionStart ?? value.length);
  };

  return (
    <div className="mention-field">
      <textarea
        ref={taRef}
        autoFocus={autoFocus}
        rows={rows}
        className={className}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setCaret(e.target.selectionStart ?? e.target.value.length);
          setDismissedAt(null);
        }}
        onFocus={() => {
          setFocused(true);
          syncCaret();
        }}
        onClick={syncCaret}
        onKeyUp={syncCaret}
        onSelect={syncCaret}
        onBlur={() => {
          setFocused(false);
          if (activeMention) setDismissedAt(activeMention.start);
        }}
        onKeyDown={(e) => {
          if (mentionOpen && suggestions.length > 0) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              e.stopPropagation();
              setActiveIdx((i) => (i + 1) % suggestions.length);
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              e.stopPropagation();
              setActiveIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
              return;
            }
            if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
              e.preventDefault();
              e.stopPropagation();
              insertMention(suggestions[activeIdx] ?? suggestions[0]);
              return;
            }
            if (e.key === 'Tab') {
              e.preventDefault();
              e.stopPropagation();
              insertMention(suggestions[activeIdx] ?? suggestions[0]);
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setDismissedAt(activeMention!.start);
              return;
            }
          }
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            e.stopPropagation();
            onSubmit?.();
            return;
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onCancel?.();
          }
        }}
      />

      {mentionOpen && (suggestions.length > 0 || loading) && (
        <div className="mention-popover" role="listbox" aria-label="GitHub mentions">
          {suggestions.length === 0 ? (
            <div className="mention-empty">Loading GitHub users…</div>
          ) : (
            suggestions.map((u, idx) => (
              <button
                key={u.login}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                className={`mention-item ${idx === activeIdx ? 'on' : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertMention(u);
                }}
              >
                {u.avatarUrl ? (
                  <img className="mention-avatar" src={u.avatarUrl} alt="" />
                ) : (
                  <span className="mention-avatar fallback" aria-hidden>
                    {initialsOf(u)}
                  </span>
                )}
                <span className="mention-meta">
                  <strong className="mention-login">@{u.login}</strong>
                  {u.name && <span className="mention-name">{u.name}</span>}
                </span>
                {u.role && u.role !== 'collaborator' && <span className={`mention-role role-${u.role}`}>{u.role}</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
