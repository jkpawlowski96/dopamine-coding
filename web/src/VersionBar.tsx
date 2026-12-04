import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppUpdateStatus, AppVersionInfo, UpdatePhase } from '@dr/shared';
import { api, IS_DEMO } from './api';
import { toast } from './fx';
import { useLang } from './i18n';
import { useVibe } from './theme';

const CHECK_INTERVAL_MS = 15 * 60_000;
const POLL_INTERVAL_MS = 900;
const MAX_RECONNECT_TICKS = 90; // ~80s max czekania na restart

const ACTIVE_PHASES = new Set<UpdatePhase>(['pulling', 'installing', 'building', 'restarting']);

export function VersionBar() {
  const { t } = useLang();
  const { isHacker } = useVibe();
  const [info, setInfo] = useState<AppVersionInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [phase, setPhase] = useState<UpdatePhase>('idle');
  const pollingRef = useRef<number | null>(null);
  const disconnectedTicksRef = useRef(0);
  const targetShaRef = useRef<string | undefined>(undefined);
  const initialShaRef = useRef<string | null>(null);

  const stopPolling = useCallback(() => {
    if (pollingRef.current !== null) {
      window.clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
    disconnectedTicksRef.current = 0;
  }, []);

  const fetchVersion = useCallback(
    async (refresh = false, announceUpToDate = false) => {
      setChecking(true);
      try {
        const v = await api.version(refresh);
        setInfo(v);
        if (!initialShaRef.current && v.currentSha) initialShaRef.current = v.currentSha;
        if (announceUpToDate && !v.updateAvailable) {
          toast(t.verUpToDateToast);
        }
      } catch {
        /* serwer chwilowo niedostępny — zostawiamy poprzedni stan */
      } finally {
        setChecking(false);
      }
    },
    [t.verUpToDateToast],
  );

  const finishReload = useCallback(
    (sha?: string) => {
      stopPolling();
      setPhase('done');
      const short = (sha ?? targetShaRef.current ?? '').slice(0, 7) || 'latest';
      toast(t.verUpdatedToast(short));
      window.setTimeout(() => window.location.reload(), 750);
    },
    [stopPolling, t],
  );

  const startPolling = useCallback(() => {
    stopPolling();
    pollingRef.current = window.setInterval(async () => {
      try {
        const st: AppUpdateStatus = await api.updateStatus();
        disconnectedTicksRef.current = 0;
        if (st.toSha) targetShaRef.current = st.toSha;

        if (st.state === 'done') {
          finishReload(st.toSha);
          return;
        }
        if (st.state === 'error') {
          stopPolling();
          setPhase('error');
          toast(t.verErrorToast(st.error || 'Unknown error'));
          void fetchVersion(true);
          return;
        }
        if (st.state === 'idle') {
          // Serwer się podniósł — sprawdź czy zmienił się HEAD
          const v = await api.version(false);
          setInfo(v);
          if (initialShaRef.current && v.currentSha && v.currentSha !== initialShaRef.current) {
            finishReload(v.currentSha);
          } else {
            stopPolling();
            setPhase('idle');
          }
          return;
        }
        setPhase(st.state);
      } catch {
        // Podczas restartu serwera (tsx watch / launchctl kickstart) połączenie chwilowo zrywa
        disconnectedTicksRef.current += 1;
        setPhase('restarting');
        if (disconnectedTicksRef.current >= MAX_RECONNECT_TICKS) {
          stopPolling();
          setPhase('error');
          toast(t.verErrorToast('Server did not come back in time'));
        }
      }
    }, POLL_INTERVAL_MS);
  }, [fetchVersion, finishReload, stopPolling, t]);

  useEffect(() => {
    void fetchVersion(false);
    if (IS_DEMO) return;

    // Jeśli odświeżono kartę w trakcie trwającej aktualizacji, podłącz się do pollingu
    void api
      .updateStatus()
      .then((st) => {
        if (ACTIVE_PHASES.has(st.state)) {
          setPhase(st.state);
          if (st.toSha) targetShaRef.current = st.toSha;
          startPolling();
        }
      })
      .catch(() => undefined);

    const timer = window.setInterval(() => void fetchVersion(false), CHECK_INTERVAL_MS);
    return () => {
      window.clearInterval(timer);
      stopPolling();
    };
  }, [fetchVersion, startPolling, stopPolling]);

  const onUpdate = async () => {
    if (!info || ACTIVE_PHASES.has(phase)) return;
    if (!info.canUpdate) {
      if (info.blockedReason === 'dirty') toast(t.verBlockedDirty);
      else if (info.blockedReason === 'diverged') toast(t.verBlockedDiverged);
      return;
    }
    try {
      setPhase('pulling');
      const st = await api.startUpdate();
      if (st.toSha) targetShaRef.current = st.toSha;
      if (st.state === 'done') {
        finishReload(st.toSha);
        return;
      }
      setPhase(st.state);
      startPolling();
    } catch (e) {
      setPhase('error');
      toast(t.verErrorToast(e instanceof Error ? e.message : String(e)));
    }
  };

  if (!info) return null;

  const isUpdating = ACTIVE_PHASES.has(phase);
  const phaseLabel =
    phase === 'pulling'
      ? t.verPulling
      : phase === 'installing'
        ? t.verInstalling
        : phase === 'building'
          ? t.verBuilding
          : phase === 'restarting'
            ? t.verRestarting
            : null;

  const versionTag = info.currentShortSha ? `v${info.version} · ${info.currentShortSha}` : `v${info.version}`;
  const versionTooltip = [
    `Dopamine Coding ${versionTag}`,
    info.branch ? `branch: ${info.branch}` : null,
    info.currentSubject ? info.currentSubject : null,
    info.updateAvailable
      ? t.verUpdateTitle(info.remoteShortSha ?? 'latest', info.remoteSubject ?? '')
      : info.checkError
        ? `Check error: ${info.checkError}`
        : t.verUpToDate,
  ]
    .filter(Boolean)
    .join('\n');

  const updateTooltip = !info.canUpdate
    ? info.blockedReason === 'dirty'
      ? t.verBlockedDirty
      : t.verBlockedDiverged
    : t.verUpdateTitle(info.remoteShortSha ?? 'latest', info.remoteSubject ?? '');

  return (
    <div
      className={`version-pill ${info.updateAvailable ? 'has-update' : ''} ${isUpdating ? 'is-updating' : ''}`}
      aria-live="polite"
    >
      <span className="version-tag" title={versionTooltip}>
        {isHacker ? `[${versionTag}]` : versionTag}
      </span>

      {!IS_DEMO && !isUpdating && (
        <button
          type="button"
          className={`version-refresh ${checking ? 'spinning' : ''}`}
          onClick={() => void fetchVersion(true, true)}
          disabled={checking}
          title={t.verCheckTitle}
          aria-label={t.verCheckTitle}
        >
          ↻
        </button>
      )}

      {!IS_DEMO && isUpdating && phaseLabel && (
        <span className="version-progress">
          <span className="version-spinner" aria-hidden />
          {phaseLabel}
        </span>
      )}

      {!IS_DEMO && !isUpdating && info.updateAvailable && (
        <button
          type="button"
          className={`version-update-btn ${info.canUpdate ? '' : 'blocked'}`}
          onClick={() => void onUpdate()}
          title={updateTooltip}
        >
          {info.canUpdate ? '↑ ' : '⚠ '}
          {t.verUpdateBtn(info.commitsBehind)}
        </button>
      )}
    </div>
  );
}
