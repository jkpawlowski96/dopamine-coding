import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { compareSemver, newerEntriesThan, type AppUpdateStatus, type AppVersionInfo, type UpdatePhase } from '@dr/shared';
import { api, IS_DEMO } from './api';
import { ChangelogModal, type ChangelogModalTab } from './ChangelogModal';
import { toast } from './fx';
import { useLang } from './i18n';
import { useVibe } from './theme';

const CHECK_INTERVAL_MS = 15 * 60_000;
const POLL_INTERVAL_MS = 900;
const MAX_RECONNECT_TICKS = 90; // ~80s max czekania na restart

const ACTIVE_PHASES = new Set<UpdatePhase>(['pulling', 'installing', 'building', 'restarting']);

export function VersionBar() {
  const { lang, t } = useLang();
  const { isHacker } = useVibe();
  const [info, setInfo] = useState<AppVersionInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [phase, setPhase] = useState<UpdatePhase>('idle');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<ChangelogModalTab>('changelog');
  const [bannerDismissed, setBannerDismissed] = useState(false);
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

  const openModal = (tab: ChangelogModalTab) => {
    setModalTab(tab);
    setModalOpen(true);
  };

  const onUpdate = async () => {
    if (!info || ACTIVE_PHASES.has(phase)) return;
    if (!info.canUpdate) {
      openModal('update');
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
    'Click to view changelog & update options',
  ]
    .filter(Boolean)
    .join('\n');

  const newerEntries = newerEntriesThan(info.remoteChangelog ?? [], info.version);
  const newestEntry = newerEntries[0];
  const remoteVer = info.remoteVersion ?? info.version;
  const hasNewerSemver = compareSemver(remoteVer, info.version) > 0;

  const showUpdateBanner = !IS_DEMO && info.updateAvailable && !bannerDismissed && !isUpdating;
  const bannerHeadline =
    lang === 'pl'
      ? hasNewerSemver
        ? `Dostępna nowa wersja: v${info.version} → v${remoteVer}`
        : `Dostępna aktualizacja (${info.commitsBehind} nowych commitów)`
      : lang === 'es'
        ? hasNewerSemver
          ? `Nueva versión disponible: v${info.version} → v${remoteVer}`
          : `Actualización disponible (${info.commitsBehind} commits nuevos)`
        : hasNewerSemver
          ? `New version available: v${info.version} → v${remoteVer}`
          : `Update available (${info.commitsBehind} new commit${info.commitsBehind === 1 ? '' : 's'})`;
  const bannerTeaser = newestEntry ? newestEntry.title[lang] || newestEntry.title.en : info.remoteSubject ?? '';
  const bannerCta =
    lang === 'pl' ? '🚀 Aktualizuj (AI / Skrypt / Ręcznie)' : lang === 'es' ? '🚀 Cómo actualizar' : '🚀 Update Options →';
  const bannerChangelogBtn = lang === 'pl' ? '📜 Co nowego' : lang === 'es' ? '📜 Novedades' : "📜 What's new";

  return (
    <>
      {/* Widoczny baner aktualizacji, gdy lokalna apka jest z tyłu względem GitHuba */}
      {showUpdateBanner &&
        createPortal(
          <div className="update-banner-float" role="status" aria-live="polite">
            <div className="ub-copy">
              <span className="ub-dot" aria-hidden />
              <strong>{bannerHeadline}</strong>
              {bannerTeaser && <span className="ub-teaser">— {bannerTeaser}</span>}
            </div>
            <div className="ub-actions">
              <button type="button" className="ghost ub-btn-sec" onClick={() => openModal('changelog')}>
                {bannerChangelogBtn}
              </button>
              <button type="button" className="cta ub-btn-pri" onClick={() => openModal('update')}>
                {bannerCta}
              </button>
              <button
                type="button"
                className="ghost ub-close"
                onClick={() => setBannerDismissed(true)}
                aria-label="Dismiss update banner"
              >
                ✕
              </button>
            </div>
          </div>,
          document.body,
        )}

      {/* Informacja o wersji w prawym dolnym rogu paska — kliknięcie otwiera historię changelogu */}
      <div
        className={`version-pill ${info.updateAvailable ? 'has-update' : ''} ${isUpdating ? 'is-updating' : ''}`}
        aria-live="polite"
      >
        <button
          type="button"
          className="version-tag-btn"
          onClick={() => openModal('changelog')}
          title={versionTooltip}
        >
          <span className="version-tag">{isHacker ? `[${versionTag}]` : versionTag}</span>
        </button>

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
            onClick={() => openModal('update')}
            title={bannerHeadline}
          >
            ↑ {hasNewerSemver ? `v${remoteVer}` : t.verUpdateBtn(info.commitsBehind)}
          </button>
        )}
      </div>

      <ChangelogModal
        open={modalOpen}
        initialTab={modalTab}
        info={info}
        phase={phase}
        checking={checking}
        onClose={() => setModalOpen(false)}
        onRefresh={() => void fetchVersion(true, true)}
        onRunAutoUpdate={() => void onUpdate()}
      />
    </>
  );
}
