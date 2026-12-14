import { useMemo, useState } from 'react';
import type { GitHubCliStatus } from '@dr/shared';
import { toast } from './fx';
import { GitHubIcon } from './icons';
import { useLang } from './i18n';
import { useVibe } from './theme';
import './jira.css';

const GH_OFFICIAL_URL = 'https://cli.github.com/';
const GH_INSTALL_DOCS_URL = 'https://github.com/cli/cli#installation';

type GhOs = 'macos' | 'linux_apt' | 'linux_dnf' | 'windows';

function detectGhOs(platform?: string): GhOs {
  if (platform === 'win32') return 'windows';
  if (platform === 'linux') return 'linux_apt';
  return 'macos';
}

export interface GitHubCliGuideProps {
  status: GitHubCliStatus | null;
  checking: boolean;
  compact?: boolean;
  onRecheck: () => void;
  onOpenFullGuide?: () => void;
  onGoToPrs?: () => void;
}

export function GitHubCliGuide({
  status,
  checking,
  compact = false,
  onRecheck,
  onOpenFullGuide,
  onGoToPrs,
}: GitHubCliGuideProps) {
  const { lang } = useLang();
  const { isHacker } = useVibe();
  const [os, setOs] = useState<GhOs>(() => detectGhOs(status?.platform));
  const [expanded, setExpanded] = useState(false);

  const isConnected = Boolean(status?.installed && status?.authenticated);

  const copy = useMemo(() => {
    if (lang === 'pl') {
      return {
        title: 'GitHub CLI (gh) — status i instrukcja',
        subtitle: 'Wszystkie zakładki GitHub (Moje PR-y, Review Radar, Watchlist, Code Review) korzystają lokalnie z oficjalnego `gh` CLI.',
        readyTitle: 'GitHub CLI (`gh`) jest zainstalowane i zalogowane!',
        missingTitle: 'Nie wykryto GitHub CLI (`gh`) w systemowym PATH',
        notAuthTitle: 'GitHub CLI (`gh`) jest zainstalowane, ale wymaga logowania',
        missingShort: 'Zainstaluj `gh` i zaloguj się komendą `gh auth login`, aby pobierać PR-y i robić review.',
        notAuthShort: 'Uruchom `gh auth login` w terminalu i przejdź logowanie w przeglądarce, a potem odśwież status.',
        recheck: 'Sprawdź gh ponownie',
        checking: 'Sprawdzam gh…',
        openGuide: 'Instrukcja instalacji',
        hideGuide: 'Zwiń instrukcję',
        goToPrs: 'Przejdź do PR-ów →',
        officialDocs: 'Oficjalna strona GitHub CLI ↗',
        installDocs: 'Pełna instrukcja instalacji (GitHub) ↗',
        step1Title: '1. Zainstaluj GitHub CLI (gh)',
        step1Desc: 'Wybierz system operacyjny i uruchom poniższą komendę w terminalu.',
        step2Title: '2. Zaloguj się do GitHuba',
        step2Desc: 'Uruchom kreator logowania (wybierz GitHub.com → HTTPS → Login with a web browser).',
        step2OrgNote: 'Opcjonalnie (dla kolejek zespołów w organizacjach):',
        step3Title: '3. Zweryfikuj działanie',
        step3Desc: 'Sprawdź status konta w terminalu i kliknij „Sprawdź gh ponownie”.',
        statusInstalled: 'Zainstalowane',
        statusMissing: 'Brak gh',
        statusAuthOk: 'Zalogowano',
        statusAuthNo: 'Niezalogowano',
        copyCmd: 'Kopiuj',
        copied: 'Skopiowano do schowka',
        diagLabel: 'Ostatni wynik `gh auth status`:',
      };
    }
    if (lang === 'es') {
      return {
        title: 'GitHub CLI (gh) — estado e instalación',
        subtitle: 'Todas las pestañas de GitHub (Mis PRs, Review Radar, Watchlist, Code Review) usan `gh` CLI en local.',
        readyTitle: '¡GitHub CLI (`gh`) está instalado y autenticado!',
        missingTitle: 'No se encontró GitHub CLI (`gh`) en el PATH',
        notAuthTitle: 'GitHub CLI (`gh`) está instalado, pero requiere iniciar sesión',
        missingShort: 'Instala `gh` y ejecuta `gh auth login` para cargar tus PRs y revisiones.',
        notAuthShort: 'Ejecuta `gh auth login` en tu terminal, completa el acceso en el navegador y vuelve a comprobar.',
        recheck: 'Comprobar gh de nuevo',
        checking: 'Comprobando gh…',
        openGuide: 'Ver instrucciones',
        hideGuide: 'Ocultar instrucciones',
        goToPrs: 'Ir a PRs →',
        officialDocs: 'Sitio oficial de GitHub CLI ↗',
        installDocs: 'Guía completa de instalación ↗',
        step1Title: '1. Instala GitHub CLI (gh)',
        step1Desc: 'Elige tu sistema operativo y ejecuta el comando en tu terminal.',
        step2Title: '2. Inicia sesión en GitHub',
        step2Desc: 'Ejecuta el asistente (elige GitHub.com → HTTPS → Login with a web browser).',
        step2OrgNote: 'Opcional (para colas de equipos en organizaciones):',
        step3Title: '3. Verifica la conexión',
        step3Desc: 'Comprueba el estado en la terminal y pulsa «Comprobar gh de nuevo».',
        statusInstalled: 'Instalado',
        statusMissing: 'Falta gh',
        statusAuthOk: 'Conectado',
        statusAuthNo: 'Sin sesión',
        copyCmd: 'Copiar',
        copied: 'Copiado al portapapeles',
        diagLabel: 'Última salida de `gh auth status`:',
      };
    }
    return {
      title: 'GitHub CLI (gh) — Status & Setup Guide',
      subtitle: 'All GitHub tabs (My PRs, Review Radar, Watchlist, Code Review) run locally on top of the official `gh` CLI.',
      readyTitle: 'GitHub CLI (`gh`) is installed and authenticated!',
      missingTitle: 'GitHub CLI (`gh`) was not found in your PATH',
      notAuthTitle: 'GitHub CLI (`gh`) is installed, but you are not logged in',
      missingShort: 'Install `gh` and run `gh auth login` to load PR boards and run reviews.',
      notAuthShort: 'Run `gh auth login` in your terminal to sign in via browser, then re-check.',
      recheck: 'Re-check gh',
      checking: 'Checking gh…',
      openGuide: 'Setup instructions',
      hideGuide: 'Hide instructions',
      goToPrs: 'Go to PRs →',
      officialDocs: 'Official GitHub CLI site ↗',
      installDocs: 'Full installation guide ↗',
      step1Title: '1. Install GitHub CLI (gh)',
      step1Desc: 'Pick your OS and run the command below in your terminal.',
      step2Title: '2. Authenticate with GitHub',
      step2Desc: 'Run the interactive login wizard (choose GitHub.com → HTTPS → Login with a web browser).',
      step2OrgNote: 'Optional (for organization team review queues):',
      step3Title: '3. Verify Connection',
      step3Desc: 'Check your account status in the terminal, then click "Re-check gh" above.',
      statusInstalled: 'Installed',
      statusMissing: 'Not installed',
      statusAuthOk: 'Authenticated',
      statusAuthNo: 'Not logged in',
      copyCmd: 'Copy',
      copied: 'Copied to clipboard',
      diagLabel: 'Latest `gh auth status` output:',
    };
  }, [lang]);

  const commandsByOs: Record<GhOs, { label: string; cmd: string }> = {
    macos: { label: 'macOS (Homebrew)', cmd: 'brew install gh' },
    linux_apt: {
      label: 'Linux (Debian/Ubuntu)',
      cmd: 'sudo apt update && sudo apt install gh',
    },
    linux_dnf: {
      label: 'Linux (Fedora/RHEL)',
      cmd: 'sudo dnf install gh',
    },
    windows: {
      label: 'Windows (winget)',
      cmd: 'winget install --id GitHub.cli',
    },
  };

  const copyText = (text: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast(`📋 ${copy.copied}`, 'ok'),
      () => toast(text, 'info'),
    );
  };

  const renderSteps = () => (
    <div className="jira-setup-steps">
      {/* STEP 1 */}
      <div className={`jira-step-card ${status?.installed ? 'done' : ''}`}>
        <div className="jira-step-head">
          <h3>{copy.step1Title}</h3>
          <span className={`jira-step-pill ${status?.installed ? 'ok' : 'pending'}`}>
            {status?.installed
              ? `✓ ${copy.statusInstalled}${status.version ? ` (v${status.version})` : ''}`
              : `○ ${copy.statusMissing}`}
          </span>
        </div>
        <p className="jira-step-desc">{copy.step1Desc}</p>

        <div className="jira-os-tabs">
          {(Object.keys(commandsByOs) as GhOs[]).map((key) => (
            <button
              key={key}
              type="button"
              className={`jira-os-btn ${os === key ? 'on' : ''}`}
              onClick={() => setOs(key)}
            >
              {commandsByOs[key].label}
            </button>
          ))}
          <a
            href={GH_INSTALL_DOCS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="jira-docs-link"
          >
            {copy.installDocs}
          </a>
        </div>

        <div className="jira-cmd-box">
          <pre>
            <code>{commandsByOs[os].cmd}</code>
          </pre>
          <button type="button" className="jira-copy-btn" onClick={() => copyText(commandsByOs[os].cmd)}>
            {copy.copyCmd}
          </button>
        </div>
      </div>

      {/* STEP 2 */}
      <div className={`jira-step-card ${status?.authenticated ? 'done' : ''}`}>
        <div className="jira-step-head">
          <h3>{copy.step2Title}</h3>
          <span className={`jira-step-pill ${status?.authenticated ? 'ok' : 'pending'}`}>
            {status?.authenticated
              ? `✓ ${copy.statusAuthOk}${status.login ? ` (@${status.login})` : ''}`
              : `○ ${copy.statusAuthNo}`}
          </span>
        </div>
        <p className="jira-step-desc">{copy.step2Desc}</p>

        <div className="jira-cmd-box">
          <pre>
            <code>gh auth login</code>
          </pre>
          <button type="button" className="jira-copy-btn" onClick={() => copyText('gh auth login')}>
            {copy.copyCmd}
          </button>
        </div>

        <div className="jira-auth-option">
          <div className="jira-auth-option-head">
            <span className="jira-muted">{copy.step2OrgNote}</span>
          </div>
          <div className="jira-cmd-box">
            <pre>
              <code>gh auth refresh -s read:org</code>
            </pre>
            <button
              type="button"
              className="jira-copy-btn"
              onClick={() => copyText('gh auth refresh -s read:org')}
            >
              {copy.copyCmd}
            </button>
          </div>
        </div>
      </div>

      {/* STEP 3 */}
      <div className={`jira-step-card ${isConnected ? 'done' : ''}`}>
        <div className="jira-step-head">
          <h3>{copy.step3Title}</h3>
          <a
            href={GH_OFFICIAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="jira-docs-link"
          >
            {copy.officialDocs}
          </a>
        </div>
        <p className="jira-step-desc">{copy.step3Desc}</p>
        <div className="jira-cmd-box">
          <pre>
            <code>gh auth status</code>
          </pre>
          <button type="button" className="jira-copy-btn" onClick={() => copyText('gh auth status')}>
            {copy.copyCmd}
          </button>
        </div>
        {(status?.rawStatus || status?.error) && (
          <div className="jira-diag-box">
            <div className="jira-diag-label">{copy.diagLabel}</div>
            <pre>{status.rawStatus || status.error}</pre>
          </div>
        )}
      </div>
    </div>
  );

  // Compact banner mode (shown at top of GitHub tabs when gh is missing or unauthenticated)
  if (compact) {
    if (!status || isConnected) return null;
    return (
      <div className="gh-cli-compact-wrap">
        <div className="jira-setup-banner warn">
          <div className="jira-setup-banner-text">
            <strong>
              {isHacker ? '[GH_ERR] ' : '⚠️ '}
              {!status.installed ? copy.missingTitle : copy.notAuthTitle}
            </strong>
            <p>{!status.installed ? copy.missingShort : copy.notAuthShort}</p>
          </div>
          <div className="jira-setup-banner-actions">
            <a
              href={GH_OFFICIAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="jira-btn secondary"
            >
              <GitHubIcon size={14} />
              {copy.officialDocs}
            </a>
            {onOpenFullGuide ? (
              <button type="button" className="jira-btn secondary" onClick={onOpenFullGuide}>
                🛠️ {copy.openGuide}
              </button>
            ) : (
              <button
                type="button"
                className="jira-btn secondary"
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? copy.hideGuide : `🛠️ ${copy.openGuide}`}
              </button>
            )}
            <button type="button" className="jira-btn primary" disabled={checking} onClick={onRecheck}>
              {checking ? copy.checking : `↻ ${copy.recheck}`}
            </button>
          </div>
        </div>
        {expanded && !onOpenFullGuide && renderSteps()}
      </div>
    );
  }

  // Full guide mode (PRs -> GitHub CLI sub-tab)
  return (
    <section className="my-prs-board jira-board">
      <div className="my-prs-shell jira-shell">
        <header className="my-prs-head">
          <div className="my-prs-head-left">
            <div className="my-prs-title-row">
              <h2>
                {isHacker ? '[GH_CLI] ' : <GitHubIcon size={20} />}
                {copy.title}
              </h2>
              {status?.version && <span className="jira-readonly-badge">gh v{status.version}</span>}
              {status?.login && (
                <span className="viewer-pill">
                  @{status.login}
                  {status.host ? ` · ${status.host}` : ''}
                </span>
              )}
            </div>
            <p className="my-prs-sub">{copy.subtitle}</p>
          </div>
          <div className="jira-head-actions">
            <a
              href={GH_OFFICIAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="jira-btn secondary"
            >
              <GitHubIcon size={14} />
              {copy.officialDocs}
            </a>
            <button type="button" className="jira-btn primary" disabled={checking} onClick={onRecheck}>
              {checking ? copy.checking : `↻ ${copy.recheck}`}
            </button>
          </div>
        </header>

        <div className={`jira-setup-banner ${isConnected ? 'ok' : 'warn'}`}>
          <div className="jira-setup-banner-text">
            <strong>
              {isConnected
                ? `✅ ${copy.readyTitle}`
                : !status?.installed
                  ? `🛠️ ${copy.missingTitle}`
                  : `🔑 ${copy.notAuthTitle}`}
            </strong>
            <p>
              {isConnected
                ? `${status?.host ?? 'github.com'}${status?.login ? ` · @${status.login}` : ''}${status?.scopes?.length ? ` · scopes: ${status.scopes.join(', ')}` : ''}`
                : !status?.installed
                  ? copy.missingShort
                  : copy.notAuthShort}
            </p>
          </div>
          {isConnected && onGoToPrs && (
            <div className="jira-setup-banner-actions">
              <button type="button" className="jira-btn secondary" onClick={onGoToPrs}>
                {copy.goToPrs}
              </button>
            </div>
          )}
        </div>

        {renderSteps()}
      </div>
    </section>
  );
}
