import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  compareSemver,
  entriesFromCurrentVersion,
  newerEntriesThan,
  type AppVersionInfo,
  type ChangelogEntry,
  type UiLang,
  type UpdatePhase,
} from '@dr/shared';
import { IS_DEMO } from './api';
import { toast } from './fx';
import { useLang } from './i18n';

export type ChangelogModalTab = 'changelog' | 'update';

interface Props {
  open: boolean;
  initialTab: ChangelogModalTab;
  info: AppVersionInfo;
  phase: UpdatePhase;
  checking: boolean;
  onClose: () => void;
  onRefresh: () => void;
  onRunAutoUpdate: () => void;
}

const UI_COPY: Record<
  UiLang,
  {
    modalTitle: string;
    tabChangelog: string;
    tabUpdate: string;
    installedLabel: string;
    githubLatestLabel: string;
    upToDateBadge: string;
    updateAvailBadge: string;
    checkNow: string;
    checking: string;
    newOnGithubHeading: string;
    installedHistoryHeading: string;
    badgeNew: string;
    badgeCurrent: string;
    openUpdateTabBtn: string;
    emptyChangelog: string;
    updateIntro: string;
    optScriptTitle: string;
    optScriptBadge: string;
    optScriptDesc: string;
    optScriptSteps: string[];
    optScriptRunBtn: string;
    optScriptDemoNote: string;
    optScriptBlockedDirty: string;
    optScriptBlockedDiverged: string;
    optScriptBlockedNoUpstream: string;
    optScriptUpToDate: string;
    optAiTitle: string;
    optAiBadge: string;
    optAiDesc: string;
    optAiSteps: string[];
    optAiCopyPrompt: string;
    optAiCopyCli: string;
    optManualTitle: string;
    optManualBadge: string;
    optManualDesc: string;
    optManualSteps: string[];
    optManualCopy: string;
    copied: string;
    close: string;
  }
> = {
  en: {
    modalTitle: 'Version History & Updates',
    tabChangelog: '📜 Changelog',
    tabUpdate: '🚀 How to Update',
    installedLabel: 'Installed',
    githubLatestLabel: 'GitHub main',
    upToDateBadge: '✓ Up to date',
    updateAvailBadge: '↑ Update available',
    checkNow: '↻ Check GitHub',
    checking: 'Checking…',
    newOnGithubHeading: '✨ New on GitHub (not installed yet)',
    installedHistoryHeading: '📜 Changelog history (from your current version)',
    badgeNew: 'New',
    badgeCurrent: 'Current',
    openUpdateTabBtn: '🚀 Choose how to update →',
    emptyChangelog: 'No changelog entries found yet.',
    updateIntro: 'Pick whichever update method fits your setup best — automatic 1-click script, AI coding agent, or manual terminal commands.',
    optScriptTitle: '1. Built-in 1-Click Script Update',
    optScriptBadge: 'Fastest',
    optScriptDesc: 'Dopamine Coding runs a safe detached updater worker on your machine — zero typing required.',
    optScriptSteps: [
      'Pulls the latest commits fast-forward only (git pull --ff-only) — never overwrites uncommitted work.',
      'Installs updated npm dependencies automatically if package.json changed.',
      'Rebuilds the frontend bundle (npm run build).',
      'Restarts your macOS LaunchAgent automatically (on Linux, tsx watch reloads server files or restart systemd --user).',
    ],
    optScriptRunBtn: '⚡ Run Automatic Update Now',
    optScriptDemoNote: 'You are viewing the hosted GitHub Pages demo. Install Dopamine Coding locally to use 1-click updates.',
    optScriptBlockedDirty: 'Blocked: you have uncommitted local git changes. Commit or stash them, or use the AI / Manual option below.',
    optScriptBlockedDiverged: 'Blocked: your local branch has unpushed commits ahead of origin. Use AI or Manual update below.',
    optScriptBlockedNoUpstream: 'Blocked: no git upstream branch configured. Use Manual or AI update below.',
    optScriptUpToDate: 'You are already on the latest version!',
    optAiTitle: '2. Update with AI (Claude Code / Antigravity / Codex)',
    optAiBadge: 'Smartest for custom setups',
    optAiDesc: 'Paste this prompt into Claude Code, Antigravity (agy), Cursor, or Codex — the AI pulls safely, resolves any local tweaks, runs tests, and restarts your background service.',
    optAiSteps: [
      'Click "Copy AI Prompt" below (or copy the 1-line CLI command).',
      'Paste it into your AI agent in any terminal.',
      'The AI checks git status, updates dependencies, restarts launchd/systemd, and verifies /api/health.',
    ],
    optAiCopyPrompt: '📋 Copy AI Prompt',
    optAiCopyCli: '⚡ Copy CLI One-Liner',
    optManualTitle: '3. Manual Terminal Update (macOS & Linux)',
    optManualBadge: 'Full control',
    optManualDesc: 'Run these commands directly in your terminal inside the cloned repository:',
    optManualSteps: [
      'Pull latest changes with fast-forward only.',
      'Install any new dependencies and rebuild.',
      'Restart your background service (launchd on macOS or systemd --user on Linux) — or re-run npm run dev.',
    ],
    optManualCopy: '📋 Copy Commands',
    copied: '✓ Copied!',
    close: 'Close',
  },
  pl: {
    modalTitle: 'Historia wersji i aktualizacje',
    tabChangelog: '📜 Changelog',
    tabUpdate: '🚀 Jak zaktualizować',
    installedLabel: 'Zainstalowana',
    githubLatestLabel: 'GitHub main',
    upToDateBadge: '✓ Aktualna',
    updateAvailBadge: '↑ Dostępna aktualizacja',
    checkNow: '↻ Sprawdź GitHub',
    checking: 'Sprawdzam…',
    newOnGithubHeading: '✨ Nowości na GitHubie (jeszcze niezainstalowane)',
    installedHistoryHeading: '📜 Historia changelogu (od Twojej obecnej wersji)',
    badgeNew: 'Nowe',
    badgeCurrent: 'Obecna',
    openUpdateTabBtn: '🚀 Wybierz jak zaktualizować →',
    emptyChangelog: 'Brak wpisów w changelogu.',
    updateIntro: 'Wybierz najwygodniejszy sposób aktualizacji — automatyczny skrypt 1-click, agent AI albo ręczne komendy w terminalu.',
    optScriptTitle: '1. Automatyczna aktualizacja skryptem (1-Click)',
    optScriptBadge: 'Najszybsza',
    optScriptDesc: 'Dopamine Coding uruchamia bezpieczny worker w tle na Twoim komputerze — bez wpisywania komend.',
    optScriptSteps: [
      'Pobiera najnowsze zmiany przez git pull --ff-only (bezpiecznie, nigdy nie nadpisuje lokalnych zmian).',
      'Automatycznie odpala npm install, jeśli zmieniły się zależności w package.json.',
      'Przebudowuje frontend (npm run build).',
      'Na macOS automatycznie restartuje usługę launchd (na Linuxie tsx watch przeładuje serwer lub zrestartuj systemd --user).',
    ],
    optScriptRunBtn: '⚡ Aktualizuj automatycznie teraz',
    optScriptDemoNote: 'Oglądasz publiczne demo na GitHub Pages. Zainstaluj Dopamine Coding lokalnie, by korzystać z 1-click aktualizacji.',
    optScriptBlockedDirty: 'Zablokowane: masz niezacommitowane lokalne zmiany w git. Zacommituj/stashuj je albo użyj opcji AI / ręcznej poniżej.',
    optScriptBlockedDiverged: 'Zablokowane: lokalna gałąź ma niewypchnięte commity. Użyj aktualizacji przez AI lub ręcznie poniżej.',
    optScriptBlockedNoUpstream: 'Zablokowane: brak skonfigurowanego upstream w git. Użyj aktualizacji przez AI lub ręcznie.',
    optScriptUpToDate: 'Masz już najnowszą wersję!',
    optAiTitle: '2. Aktualizacja przez AI (Claude Code / Antigravity / Codex)',
    optAiBadge: 'Najlepsza przy własnych zmianach',
    optAiDesc: 'Wklej poniższy prompt do Claude Code, Antigravity (agy), Cursor lub Codex — AI bezpiecznie zaktualizuje repo, sprawdzi testy i zrestartuje usługę w tle.',
    optAiSteps: [
      'Kliknij „Kopiuj prompt AI” (albo jednolinijkową komendę CLI).',
      'Wklej do swojego agenta AI w terminalu.',
      'AI sprawdzi git status, dociągnie paczki, zrestartuje launchd/systemd i zweryfikuje /api/health.',
    ],
    optAiCopyPrompt: '📋 Kopiuj prompt AI',
    optAiCopyCli: '⚡ Kopiuj one-liner CLI',
    optManualTitle: '3. Ręczna aktualizacja w terminalu (macOS i Linux)',
    optManualBadge: 'Pełna kontrola',
    optManualDesc: 'Uruchom te polecenia w swoim terminalu w katalogu repozytorium:',
    optManualSteps: [
      'Pobierz zmiany przez git pull --ff-only.',
      'Zainstaluj ewentualne nowe zależności i zbuduj frontend.',
      'Zrestartuj usługę w tle (launchd na macOS lub systemd --user na Linuxie) albo uruchom ponownie npm run dev.',
    ],
    optManualCopy: '📋 Kopiuj komendy',
    copied: '✓ Skopiowano!',
    close: 'Zamknij',
  },
  es: {
    modalTitle: 'Historial de versiones y actualizaciones',
    tabChangelog: '📜 Changelog',
    tabUpdate: '🚀 Cómo actualizar',
    installedLabel: 'Instalada',
    githubLatestLabel: 'GitHub main',
    upToDateBadge: '✓ Actualizada',
    updateAvailBadge: '↑ Actualización disponible',
    checkNow: '↻ Comprobar GitHub',
    checking: 'Comprobando…',
    newOnGithubHeading: '✨ Nuevo en GitHub (aún sin instalar)',
    installedHistoryHeading: '📜 Historial del changelog (desde tu versión actual)',
    badgeNew: 'Nuevo',
    badgeCurrent: 'Actual',
    openUpdateTabBtn: '🚀 Elegir cómo actualizar →',
    emptyChangelog: 'Todavía no hay entradas en el changelog.',
    updateIntro: 'Elige el método que prefieras: script automático en 1 clic, agente de IA o comandos manuales en terminal.',
    optScriptTitle: '1. Actualización automática por script (1 clic)',
    optScriptBadge: 'Más rápida',
    optScriptDesc: 'Dopamine Coding ejecuta un worker seguro en tu máquina sin escribir comandos.',
    optScriptSteps: [
      'Descarga los últimos commits con git pull --ff-only sin perder trabajo local.',
      'Ejecuta npm install automáticamente si cambió package.json.',
      'Reconstruye el frontend (npm run build).',
      'Reinicia tu LaunchAgent en macOS automáticamente (en Linux, tsx watch recarga o reinicia systemd --user).',
    ],
    optScriptRunBtn: '⚡ Actualizar automáticamente ahora',
    optScriptDemoNote: 'Estás viendo la demo alojada en GitHub Pages. Instala Dopamine Coding en local para actualizar en 1 clic.',
    optScriptBlockedDirty: 'Bloqueado: hay cambios locales sin commit. Haz commit/stash o usa la opción IA / manual abajo.',
    optScriptBlockedDiverged: 'Bloqueado: tu rama local tiene commits sin subir. Usa la opción IA o manual abajo.',
    optScriptBlockedNoUpstream: 'Bloqueado: no hay rama upstream configurada. Usa la opción IA o manual abajo.',
    optScriptUpToDate: '¡Ya tienes la última versión!',
    optAiTitle: '2. Actualizar con IA (Claude Code / Antigravity / Codex)',
    optAiBadge: 'Ideal si tienes cambios locales',
    optAiDesc: 'Pega este prompt en Claude Code, Antigravity (agy), Cursor o Codex para actualizar, probar y reiniciar el servicio automáticamente.',
    optAiSteps: [
      'Haz clic en «Copiar prompt IA» (o en el comando de una línea).',
      'Pégalo en tu agente de IA.',
      'La IA verifica git, instala dependencias, reinicia launchd/systemd y comprueba /api/health.',
    ],
    optAiCopyPrompt: '📋 Copiar prompt IA',
    optAiCopyCli: '⚡ Copiar comando CLI',
    optManualTitle: '3. Actualización manual en terminal (macOS y Linux)',
    optManualBadge: 'Control total',
    optManualDesc: 'Ejecuta estos comandos dentro del repositorio clonado:',
    optManualSteps: [
      'Descarga los cambios con git pull --ff-only.',
      'Instala dependencias nuevas y reconstruye.',
      'Reinicia tu servicio en segundo plano (launchd en macOS o systemd --user en Linux) o vuelve a ejecutar npm run dev.',
    ],
    optManualCopy: '📋 Copiar comandos',
    copied: '✓ ¡Copiado!',
    close: 'Cerrar',
  },
};

function EntryCard({ entry, lang, badge }: { entry: ChangelogEntry; lang: UiLang; badge?: { text: string; cls: string } }) {
  const title = entry.title[lang] || entry.title.en;
  const summary = entry.summary[lang] || entry.summary.en;
  const highlights = entry.highlights[lang]?.length ? entry.highlights[lang] : entry.highlights.en;
  return (
    <article className={`cl-entry ${badge?.cls === 'new' ? 'is-new' : ''}`}>
      <div className="cl-entry-head">
        <div className="cl-entry-ver-row">
          <span className="cl-ver-pill">v{entry.version}</span>
          {badge && <span className={`cl-badge ${badge.cls}`}>{badge.text}</span>}
          {entry.date && <span className="muted cl-date">{entry.date}</span>}
        </div>
        <h4>{title}</h4>
      </div>
      <p className="cl-summary">{summary}</p>
      {highlights.length > 0 && (
        <ul className="cl-list">
          {highlights.map((h, i) => (
            <li key={i}>{h}</li>
          ))}
        </ul>
      )}
    </article>
  );
}

export function ChangelogModal({ open, initialTab, info, phase, checking, onClose, onRefresh, onRunAutoUpdate }: Props) {
  const { lang } = useLang();
  const copy = UI_COPY[lang] ?? UI_COPY.en;
  const [tab, setTab] = useState<ChangelogModalTab>(initialTab);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const { newEntries, historyEntries } = useMemo(() => {
    const remote = info.remoteChangelog ?? [];
    const local = info.localChangelog ?? [];
    const all = remote.length >= local.length ? remote : local;
    const newer = newerEntriesThan(all, info.version);
    const fromCur = entriesFromCurrentVersion(local.length ? local : all, info.version);
    return { newEntries: newer, historyEntries: fromCur };
  }, [info.localChangelog, info.remoteChangelog, info.version]);

  if (!open) return null;

  const repoUrl = info.repoUrl ?? 'https://github.com/jkpawlowski96/dopamine-coding';
  const repoDir = info.repoPath ?? '~/workspace/dopamine-coding';
  const isMac = info.platform === 'darwin';
  const isLinux = info.platform === 'linux';

  const aiPrompt = `Update my local Dopamine Coding installation (${repoUrl}) cleanly to the latest version:
1. Go to ${repoDir} and inspect git status and current version.
2. Pull the latest main branch (git pull --ff-only), run npm install and npm run build, and run npm test to verify everything passes.
3. Restart the background service (${isMac ? 'launchctl kickstart -k gui/$(id -u)/com.dopamine-coding' : isLinux ? 'systemctl --user restart dopamine-coding' : 'launchd on macOS or systemd --user on Linux'}).
4. Verify http://127.0.0.1:4317/api/health and http://localhost:5173/api/version report the new version with zero errors.`;

  const aiCliOneLiner = `claude "Update my local Dopamine Coding installation in ${repoDir} from ${repoUrl}: git pull --ff-only, npm install, npm run build, restart the background service, and verify /api/health & /api/version."`;

  const manualCommands = isMac
    ? `cd "${repoDir}"
git pull --ff-only
npm install
npm run build
# Restart macOS LaunchAgent (if running in background):
launchctl kickstart -k gui/$(id -u)/${info.managedService || 'com.dopamine-coding'}`
    : isLinux
      ? `cd "${repoDir}"
git pull --ff-only
npm install
npm run build
# Restart Linux systemd --user service (if running in background):
systemctl --user restart dopamine-coding`
      : `cd "${repoDir}"
git pull --ff-only
npm install
npm run build
# macOS LaunchAgent:
launchctl kickstart -k gui/$(id -u)/com.dopamine-coding
# Linux systemd --user:
systemctl --user restart dopamine-coding`;

  const doCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast(copy.copied, 'ok');
      setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
    } catch {
      toast('Clipboard unavailable', 'warn');
    }
  };

  const isUpdating = phase === 'pulling' || phase === 'installing' || phase === 'building' || phase === 'restarting';
  const remoteVer = info.remoteVersion ?? info.version;
  const hasNewerSemver = compareSemver(remoteVer, info.version) > 0;

  return createPortal(
    <div className="changelog-backdrop" role="dialog" aria-modal="true" aria-label={copy.modalTitle} onClick={onClose}>
      <div className="changelog-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cl-head">
          <div className="cl-head-title">
            <h3>{copy.modalTitle}</h3>
            <div className="cl-ver-summary">
              <span className="cl-chip">
                {copy.installedLabel}: <b>v{info.version}</b>
                {info.currentShortSha ? ` (${info.currentShortSha})` : ''}
              </span>
              <span className="cl-chip">
                {copy.githubLatestLabel}: <b>v{remoteVer}</b>
                {info.remoteShortSha ? ` (${info.remoteShortSha})` : ''}
              </span>
              <span className={`cl-status-pill ${info.updateAvailable ? 'avail' : 'ok'}`}>
                {info.updateAvailable ? copy.updateAvailBadge : copy.upToDateBadge}
              </span>
            </div>
          </div>
          <div className="cl-head-actions">
            <button type="button" className="ghost" onClick={onRefresh} disabled={checking}>
              {checking ? copy.checking : copy.checkNow}
            </button>
            <button type="button" className="ghost cl-close" onClick={onClose} aria-label={copy.close}>
              ✕
            </button>
          </div>
        </div>

        <div className="cl-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'changelog'}
            className={`cl-tab ${tab === 'changelog' ? 'active' : ''}`}
            onClick={() => setTab('changelog')}
          >
            {copy.tabChangelog}
            {newEntries.length > 0 && <span className="cl-tab-badge">{newEntries.length}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'update'}
            className={`cl-tab ${tab === 'update' ? 'active' : ''}`}
            onClick={() => setTab('update')}
          >
            {copy.tabUpdate}
          </button>
        </div>

        <div className="cl-body">
          {tab === 'changelog' ? (
            <div className="cl-timeline">
              {newEntries.length > 0 && (
                <div className="cl-new-section">
                  <div className="cl-section-head">
                    <strong>{copy.newOnGithubHeading}</strong>
                    <button type="button" className="cta cl-jump-update" onClick={() => setTab('update')}>
                      {copy.openUpdateTabBtn}
                    </button>
                  </div>
                  {newEntries.map((e) => (
                    <EntryCard key={`new-${e.version}`} entry={e} lang={lang} badge={{ text: copy.badgeNew, cls: 'new' }} />
                  ))}
                </div>
              )}

              <div className="cl-section-head">
                <strong>{copy.installedHistoryHeading}</strong>
                {info.updateAvailable && newEntries.length === 0 && (
                  <button type="button" className="cta cl-jump-update" onClick={() => setTab('update')}>
                    {copy.openUpdateTabBtn}
                  </button>
                )}
              </div>

              {historyEntries.length === 0 ? (
                <p className="muted">{copy.emptyChangelog}</p>
              ) : (
                historyEntries.map((e, idx) => (
                  <EntryCard
                    key={`hist-${e.version}`}
                    entry={e}
                    lang={lang}
                    badge={idx === 0 && compareSemver(e.version, info.version) === 0 ? { text: copy.badgeCurrent, cls: 'current' } : undefined}
                  />
                ))
              )}
            </div>
          ) : (
            <div className="cl-update-methods">
              <p className="muted cl-update-intro">
                {copy.updateIntro}
                {hasNewerSemver && (
                  <>
                    {' '}
                    <strong>
                      v{info.version} → v{remoteVer}
                    </strong>
                  </>
                )}
              </p>

              {/* Opcja 1: Automatyczny skrypt 1-Click */}
              <section className="cl-method-card primary-method">
                <div className="cl-method-head">
                  <h4>{copy.optScriptTitle}</h4>
                  <span className="cl-method-badge">{copy.optScriptBadge}</span>
                </div>
                <p className="muted">{copy.optScriptDesc}</p>
                <ol className="cl-steps">
                  {copy.optScriptSteps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
                <div className="cl-method-footer">
                  {IS_DEMO ? (
                    <span className="muted">{copy.optScriptDemoNote}</span>
                  ) : !info.updateAvailable ? (
                    <span className="cl-ok-note">✓ {copy.optScriptUpToDate}</span>
                  ) : !info.canUpdate ? (
                    <span className="cl-warn-note">
                      ⚠{' '}
                      {info.blockedReason === 'dirty'
                        ? copy.optScriptBlockedDirty
                        : info.blockedReason === 'diverged'
                          ? copy.optScriptBlockedDiverged
                          : copy.optScriptBlockedNoUpstream}
                    </span>
                  ) : (
                    <button type="button" className="cta" disabled={isUpdating} onClick={onRunAutoUpdate}>
                      {isUpdating ? `⏳ ${phase}…` : copy.optScriptRunBtn}
                    </button>
                  )}
                </div>
              </section>

              {/* Opcja 2: Aktualizacja przez AI */}
              <section className="cl-method-card">
                <div className="cl-method-head">
                  <h4>{copy.optAiTitle}</h4>
                  <span className="cl-method-badge">{copy.optAiBadge}</span>
                </div>
                <p className="muted">{copy.optAiDesc}</p>
                <ol className="cl-steps">
                  {copy.optAiSteps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
                <pre className="cl-code">{aiPrompt}</pre>
                <div className="cl-method-footer">
                  <button type="button" className="primary" onClick={() => void doCopy('ai-prompt', aiPrompt)}>
                    {copiedKey === 'ai-prompt' ? copy.copied : copy.optAiCopyPrompt}
                  </button>
                  <button type="button" className="ghost" onClick={() => void doCopy('ai-cli', aiCliOneLiner)}>
                    {copiedKey === 'ai-cli' ? copy.copied : copy.optAiCopyCli}
                  </button>
                </div>
              </section>

              {/* Opcja 3: Ręcznie w terminalu */}
              <section className="cl-method-card">
                <div className="cl-method-head">
                  <h4>{copy.optManualTitle}</h4>
                  <span className="cl-method-badge">{copy.optManualBadge}</span>
                </div>
                <p className="muted">{copy.optManualDesc}</p>
                <ol className="cl-steps">
                  {copy.optManualSteps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
                <pre className="cl-code">{manualCommands}</pre>
                <div className="cl-method-footer">
                  <button type="button" className="ghost" onClick={() => void doCopy('manual', manualCommands)}>
                    {copiedKey === 'manual' ? copy.copied : copy.optManualCopy}
                  </button>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
