import { useEffect, useMemo, useState } from 'react';
import type { AiProvider, LocalEnvInfo, MyPrItem, TerminalApp } from '@dr/shared';
import { api, IS_DEMO } from './api';
import { burst, centerOf, toast } from './fx';
import { ProviderIcon } from './icons';
import { useLang } from './i18n';

type ActionTab = 'ai' | 'terminal';
type AiPresetId = 'conflicts' | 'comments' | 'ci' | 'polish';
type ShellPresetId = 'rebase' | 'comments' | 'checks' | 'checkout' | 'merge' | 'shell';

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function readLocal(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function writeLocal(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function defaultAiPreset(pr: MyPrItem): AiPresetId {
  if (pr.boardStatus === 'conflicts') return 'conflicts';
  if (pr.boardStatus === 'changes_requested' || pr.unresolvedThreads > 0) return 'comments';
  if (pr.boardStatus === 'ci_failing') return 'ci';
  return 'polish';
}

function defaultShellPreset(pr: MyPrItem): ShellPresetId {
  if (pr.boardStatus === 'conflicts') return 'rebase';
  if (pr.boardStatus === 'ci_failing' || pr.boardStatus === 'ci_running') return 'checks';
  if (pr.boardStatus === 'changes_requested' || pr.unresolvedThreads > 0) return 'comments';
  if (pr.boardStatus === 'ready_to_merge') return 'merge';
  return 'checkout';
}

function buildAiPrompt(pr: MyPrItem, preset: AiPresetId): string {
  const ref = `${pr.repo}#${pr.number} ("${pr.title}", branch ${pr.headRefName || 'PR head'} -> ${pr.baseRefName || 'main'})`;
  switch (preset) {
    case 'conflicts':
      return `Resolve merge conflicts on PR ${ref} (${pr.url}). Fetch origin/${pr.baseRefName || 'main'}, merge or rebase it into ${pr.headRefName || 'the PR branch'}, carefully resolve every conflict keeping the PR intent intact, run relevant tests/linters, and show me git status & summary before pushing.`;
    case 'comments':
      return `Inspect all unresolved review comments and requested changes on PR ${ref} (${pr.url}) using \`gh pr view ${pr.number} --repo ${pr.repo} --comments\` and \`gh api repos/${pr.repo}/pulls/${pr.number}/comments\`. Address each comment cleanly in code, run relevant tests, and summarize the changes so I can review and push.`;
    case 'ci':
      return `Diagnose and fix the failing CI checks on PR ${ref} (${pr.url}). Run \`gh pr checks ${pr.number} --repo ${pr.repo}\` and inspect failed job logs with \`gh run view --log-failed\`, fix the root cause in code/tests, verify locally, and summarize the fix before pushing.`;
    case 'polish':
      return `Review my PR ${ref} (${pr.url}) with \`git diff origin/${pr.baseRefName || 'main'}...HEAD\`, check for any edge cases, missing tests, or lint issues, run the test suite, and help me get it ready to merge.`;
  }
}

function buildCheckoutStep(pr: MyPrItem): string {
  return pr.headRefName
    ? `(git checkout ${shellQuote(pr.headRefName)} 2>/dev/null || gh pr checkout ${pr.number})`
    : `gh pr checkout ${pr.number}`;
}

function buildShellCommand(pr: MyPrItem, preset: ShellPresetId, checkoutFirst: boolean): string {
  const base = pr.baseRefName || 'main';
  const co = checkoutFirst ? `${buildCheckoutStep(pr)} && ` : '';
  switch (preset) {
    case 'rebase':
      return `${co}git fetch origin ${base} && git rebase origin/${base}`;
    case 'comments':
      return `${co}gh pr view ${pr.number} --repo ${pr.repo} --comments`;
    case 'checks':
      return `${co}gh pr checks ${pr.number} --repo ${pr.repo}`;
    case 'checkout':
      return `${buildCheckoutStep(pr)} && git status`;
    case 'merge':
      return `gh pr merge ${pr.number} --repo ${pr.repo} --squash`;
    case 'shell':
      return checkoutFirst ? `${buildCheckoutStep(pr)} && git status` : 'git status';
  }
}

export interface PrFixModalProps {
  pr: MyPrItem;
  localEnv: LocalEnvInfo | null;
  onClose: () => void;
  onLaunchInBrowser?: (sessionId: string) => void;
}

export function PrFixModal({ pr, localEnv, onClose, onLaunchInBrowser }: PrFixModalProps) {
  const { lang, t } = useLang();

  const savedPathKey = `dr.repoPath.${pr.repo}`;
  const detectedPath = localEnv?.repos[pr.repo] ?? '';
  const initialCwd = readLocal(savedPathKey) || detectedPath;

  const savedProvider = readLocal('dr.provider');
  const initialProvider: AiProvider = savedProvider === 'agy' ? 'agy' : 'claude';

  const savedTerminal = readLocal('dr.terminal') as TerminalApp | '';
  const availableTerminals = localEnv?.terminals ?? [{ id: 'terminal' as TerminalApp, label: 'Terminal.app' }];
  const initialTerminal: TerminalApp =
    savedTerminal && availableTerminals.some((x) => x.id === savedTerminal)
      ? savedTerminal
      : localEnv?.defaultTerminal ?? 'terminal';

  const [tab, setTab] = useState<ActionTab>('ai');
  const [cwd, setCwd] = useState(initialCwd);
  const [checkoutFirst, setCheckoutFirst] = useState(false);
  const [provider, setProvider] = useState<AiProvider>(initialProvider);
  const [terminal, setTerminal] = useState<TerminalApp>(initialTerminal);

  const [aiPreset, setAiPreset] = useState<AiPresetId>(() => defaultAiPreset(pr));
  const [aiPrompt, setAiPrompt] = useState<string>(() => buildAiPrompt(pr, defaultAiPreset(pr)));

  const [shellPreset, setShellPreset] = useState<ShellPresetId>(() => defaultShellPreset(pr));
  const [shellCmd, setShellCmd] = useState<string>(() =>
    buildShellCommand(pr, defaultShellPreset(pr), false),
  );

  const [launching, setLaunching] = useState(false);
  const [pickingDir, setPickingDir] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState('');

  const browseFolder = async () => {
    if (IS_DEMO) {
      toast(
        lang === 'pl'
          ? 'W wersji lokalnej otwiera systemowy Finder / eksplorator folderów.'
          : 'In local mode this opens the native OS Finder / folder picker.',
        'info',
      );
      return;
    }
    setPickingDir(true);
    setErr('');
    try {
      const res = await api.pickDirectory(
        cwd.trim() || undefined,
        lang === 'pl' ? `Wybierz lokalny folder dla ${pr.repoName}` : `Select local folder for ${pr.repoName}`,
      );
      if (!res.cancelled && res.path) {
        handleCwdChange(res.path);
      }
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setPickingDir(false);
    }
  };

  // Jeśli lokalna ścieżka dotarła asynchronicznie i pole jest nadal puste, uzupełnij je
  useEffect(() => {
    if (!cwd && detectedPath) {
      setCwd(detectedPath);
    }
  }, [detectedPath, cwd]);

  // Escape zamyka okno
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleCwdChange = (next: string) => {
    setCwd(next);
    writeLocal(savedPathKey, next.trim());
  };

  const selectAiPreset = (preset: AiPresetId) => {
    setAiPreset(preset);
    setAiPrompt(buildAiPrompt(pr, preset));
  };

  const selectShellPreset = (preset: ShellPresetId) => {
    setShellPreset(preset);
    setShellCmd(buildShellCommand(pr, preset, checkoutFirst));
  };

  const toggleCheckout = (checked: boolean) => {
    setCheckoutFirst(checked);
    if (tab === 'terminal') {
      setShellCmd(buildShellCommand(pr, shellPreset, checked));
    }
  };

  const effectiveCommand = useMemo(() => {
    if (tab === 'ai') {
      const prompt = aiPrompt.trim();
      // `claude -- '<prompt>'`: `--` kończy wariadyczne `--add-dir` z funkcji zsh `claude`, żeby prompt nie został wchłonięty jako katalog.
      // `agy -i '<prompt>'`: flaga `--prompt-interactive` uruchamia sesję interaktywną z początkowym promptem.
      const promptPart =
        provider === 'agy'
          ? prompt
            ? `agy -i ${shellQuote(prompt)}`
            : 'agy'
          : prompt
            ? `claude -- ${shellQuote(prompt)}`
            : 'claude';
      return checkoutFirst ? `${buildCheckoutStep(pr)} && ${promptPart}` : promptPart;
    }
    return shellCmd.trim();
  }, [tab, provider, aiPrompt, checkoutFirst, pr, shellCmd]);

  const fullCopyCommand = useMemo(() => {
    const dir = cwd.trim();
    if (!dir) return effectiveCommand;
    return effectiveCommand ? `cd ${shellQuote(dir)} && ${effectiveCommand}` : `cd ${shellQuote(dir)}`;
  }, [cwd, effectiveCommand]);

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(fullCopyCommand);
      setCopied(true);
      toast(t.fixCopiedToast, 'ok');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast('Clipboard unavailable', 'warn');
    }
  };

  const launch = async (e: React.MouseEvent<HTMLButtonElement>) => {
    const pt = centerOf(e.currentTarget);
    if (IS_DEMO) {
      await copyCommand();
      toast(t.fixDemoNotice, 'ok');
      return;
    }
    setLaunching(true);
    setErr('');
    writeLocal('dr.terminal', terminal);
    writeLocal('dr.provider', provider);
    if (cwd.trim()) writeLocal(savedPathKey, cwd.trim());
    try {
      const res = await api.launchTerminal({
        cwd: cwd.trim() || undefined,
        command: effectiveCommand,
        terminal,
      });
      if (pt) burst(pt.x, pt.y, tab === 'ai' ? ['🤖', '🚀', '✨', '⚡'] : ['💻', '⚡', '✅'], 14);
      const termLabel = availableTerminals.find((x) => x.id === res.terminal)?.label ?? res.terminal;
      toast(t.fixLaunchedToast(termLabel, `${pr.repoName}#${pr.number}`), 'ok');
      onClose();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setLaunching(false);
    }
  };

  const launchInBrowser = async (e: React.MouseEvent<HTMLButtonElement>) => {
    const pt = centerOf(e.currentTarget);
    setLaunching(true);
    setErr('');
    writeLocal('dr.provider', provider);
    if (cwd.trim()) writeLocal(savedPathKey, cwd.trim());
    try {
      const created = await api.createTerminal({
        provider: tab === 'ai' ? provider : 'shell',
        cwd: cwd.trim() || undefined,
        command: effectiveCommand,
        title: `${tab === 'ai' ? (provider === 'agy' ? 'Antigravity' : 'Claude') : 'Shell'} · ${pr.repoName}#${pr.number}`,
        prRef: `${pr.repo}#${pr.number}`,
        prUrl: pr.url,
        useTmux: false,
      });
      if (pt) burst(pt.x, pt.y, ['🖥️', '🤖', '🚀', '✨'], 14);
      toast(
        lang === 'pl'
          ? `Uruchomiono w Dopamine Terminals: ${created.title}`
          : lang === 'es'
            ? `Abierto en Dopamine Terminals: ${created.title}`
            : `Launched in Dopamine Terminals: ${created.title}`,
        'ok',
      );
      onClose();
      onLaunchInBrowser?.(created.id);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setLaunching(false);
    }
  };

  const canLaunch = localEnv ? localEnv.platform === 'darwin' : true;

  return (
    <div className="fix-backdrop" role="presentation" onClick={onClose}>
      <div
        className="fix-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fix-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fix-head">
          <div className="fix-head-info">
            <div className="fix-head-kicker">
              <span className={`board-pill st-${pr.boardStatus}`}>{t.myPrsStatus[pr.boardStatus]}</span>
              <span className="pr-repo-badge">
                {pr.repo}#{pr.number}
              </span>
              {pr.headRefName && (
                <code className="pr-branch">
                  {pr.headRefName} → {pr.baseRefName}
                </code>
              )}
            </div>
            <h3 id="fix-modal-title">{pr.title}</h3>
          </div>
          <button type="button" className="ghost fix-close" onClick={onClose} aria-label={t.cancel}>
            ✕
          </button>
        </div>

        {/* Katalog lokalny repo */}
        <div className="fix-cwd-row">
          <div className="fix-cwd-head">
            <label htmlFor="fix-cwd-input">{t.fixRepoDirLabel}</label>
            {cwd.trim() ? (
              <span className="fix-found-pill">✓ {detectedPath && cwd.trim() === detectedPath ? t.fixDetected : t.fixCustomPath}</span>
            ) : (
              <span className="fix-missing-pill">⚠ {t.fixNotFoundLocally}</span>
            )}
          </div>
          <div className="term-cwd-input-row">
            <input
              id="fix-cwd-input"
              type="text"
              className="fix-cwd-input"
              placeholder={`~/workspace/${pr.repoName}`}
              value={cwd}
              onChange={(e) => handleCwdChange(e.target.value)}
            />
            <button
              type="button"
              className="ghost term-browse-btn"
              disabled={pickingDir}
              onClick={() => void browseFolder()}
            >
              📂 {pickingDir ? (lang === 'pl' ? 'Otwieram…' : 'Opening…') : lang === 'pl' ? 'Przeglądaj…' : 'Browse…'}
            </button>
          </div>
          <label className="check fix-checkout-toggle">
            <input type="checkbox" checked={checkoutFirst} onChange={(e) => toggleCheckout(e.target.checked)} />
            <span>{t.fixCheckoutFirst(pr.number)}</span>
          </label>
        </div>

        {/* Zakładki: AI vs Terminal */}
        <div className="fix-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ai'}
            className={`fix-tab ${tab === 'ai' ? 'on' : ''}`}
            onClick={() => setTab('ai')}
          >
            🤖 {t.fixTabAi}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'terminal'}
            className={`fix-tab ${tab === 'terminal' ? 'on' : ''}`}
            onClick={() => setTab('terminal')}
          >
            💻 {t.fixTabTerminal}
          </button>
        </div>

        {tab === 'ai' ? (
          <div className="fix-panel">
            <div className="fix-row-between">
              <div className="chip-group" role="radiogroup" aria-label={t.aiProviderLabel}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={provider === 'claude'}
                  className={`chip ${provider === 'claude' ? 'on' : ''}`}
                  onClick={() => setProvider('claude')}
                >
                  <ProviderIcon provider="claude" size={14} /> Claude CLI
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={provider === 'agy'}
                  className={`chip ${provider === 'agy' ? 'on' : ''}`}
                  onClick={() => setProvider('agy')}
                >
                  <ProviderIcon provider="agy" size={14} /> Antigravity CLI
                </button>
              </div>
            </div>

            <div className="fix-presets">
              {(
                [
                  ['conflicts', `⚠️ ${t.fixPresetConflicts}`],
                  ['comments', `🛠️ ${t.fixPresetComments}`],
                  ['ci', `❌ ${t.fixPresetCi}`],
                  ['polish', `✨ ${t.fixPresetPolish}`],
                ] as [AiPresetId, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`chip ${aiPreset === id ? 'on' : ''}`}
                  onClick={() => selectAiPreset(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="fix-field-label" htmlFor="fix-ai-prompt">
              {t.fixPromptLabel}
            </label>
            <textarea
              id="fix-ai-prompt"
              className="fix-textarea"
              rows={4}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
            />
          </div>
        ) : (
          <div className="fix-panel">
            <div className="fix-presets">
              {(
                [
                  ['rebase', `🔀 ${t.fixShellRebase}`],
                  ['comments', `💬 ${t.fixShellComments}`],
                  ['checks', `❌ ${t.fixShellChecks}`],
                  ['checkout', `🌿 ${t.fixShellCheckout}`],
                  ['merge', `🚀 ${t.fixShellMerge}`],
                  ['shell', `💻 ${t.fixShellStatus}`],
                ] as [ShellPresetId, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`chip ${shellPreset === id ? 'on' : ''}`}
                  onClick={() => selectShellPreset(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="fix-field-label" htmlFor="fix-shell-cmd">
              {t.fixCommandLabel}
            </label>
            <textarea
              id="fix-shell-cmd"
              className="fix-textarea"
              rows={3}
              value={shellCmd}
              onChange={(e) => setShellCmd(e.target.value)}
            />
          </div>
        )}

        {/* Podgląd końcowej komendy */}
        <div className="fix-preview-box">
          <div className="fix-preview-label">{t.fixPreviewLabel}</div>
          <pre className="fix-preview-code">{fullCopyCommand}</pre>
        </div>

        {err && <div className="launch-error">😬 {err}</div>}

        <div className="fix-footer">
          {availableTerminals.length > 1 && (
            <select
              className="fix-term-select"
              value={terminal}
              onChange={(e) => setTerminal(e.target.value as TerminalApp)}
              aria-label={t.fixTerminalAppLabel}
            >
              {availableTerminals.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.label}
                </option>
              ))}
            </select>
          )}
          <span className="nav-spacer" />
          <button type="button" onClick={copyCommand}>
            {copied ? t.copied : t.copy}
          </button>
          {onLaunchInBrowser && (
            <button type="button" className="cta fix-launch-btn" onClick={launchInBrowser} disabled={launching}>
              🖥️ {lang === 'pl' ? 'Uruchom w Dopamine Terminals' : lang === 'es' ? 'Abrir en Dopamine Terminals' : 'Run in Dopamine Terminals'}
            </button>
          )}
          {canLaunch && (
            <button type="button" className={onLaunchInBrowser ? 'ghost' : 'primary fix-launch-btn'} onClick={launch} disabled={launching}>
              {launching
                ? t.fixLaunching
                : tab === 'ai'
                  ? t.fixLaunchAi(provider === 'agy' ? 'Antigravity' : 'Claude')
                  : t.fixLaunchTerminal}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
