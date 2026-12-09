import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import type {
  AiTerminalProvider,
  AiTerminalSession,
  AiTerminalsSnapshot,
  CreateAiTerminalRequest,
  DiscoveredRepo,
  LaunchTerminalResponse,
  TerminalApp,
} from '@dr/shared';
import { dcEnv } from './env.js';
import { expandHome, extractGithubReposFromGitConfig, launchInTerminal, shellQuote } from './localAction.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PTY_BRIDGE_PATH = path.join(__dirname, 'ptyBridge.py');

/** Maksymalny rozmiar ring-buffera scrollbacku na jedną sesję (bajty UTF-8). */
const MAX_SCROLLBACK_BYTES = 262_144;
/** Po tylu ms ciszy na wyjściu sesja przechodzi ze statusu `running` w `idle` (czeka na input). */
const IDLE_AFTER_MS = 4_500;
/** Minimalny odstęp między eventami SSE wywołanymi samą zmianą szacunkowego kosztu. */
const COST_EMIT_THROTTLE_MS = 1_500;

/** Usuwa sekwencje sterujące ANSI/OSC z outputu PTY do lekkiego parsowania kosztu/tokenów. */
export function stripAnsi(input: string): string {
  return input
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b[@-Z\\-_]/g, '');
}

/**
 * Wyciąga dokładny koszt (USD) i/lub liczbę tokenów, jeśli CLI (Claude Code / Antigravity)
 * wypisało je na ekranie (np. pasek statusu, `/cost`, podsumowanie tury).
 */
export function parseCliCostFromText(cleanText: string): { costUsd?: number; tokensTotal?: number } {
  let costUsd: number | undefined;
  let tokensTotal: number | undefined;

  const costPatterns = [
    /(?:total\s+cost|session\s+cost|cost)\s*[:=]\s*\$(\d+(?:\.\d{1,5})?)/gi,
    /\$(\d+\.\d{2,5})\s*(?:usd|cost|spent)/gi,
  ];
  for (const re of costPatterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(cleanText)) !== null) {
      const val = Number.parseFloat(m[1]);
      if (Number.isFinite(val) && val >= 0 && val < 500) {
        costUsd = Math.max(costUsd ?? 0, val);
      }
    }
  }

  const tokRe = /(\d+(?:\.\d+)?)\s*([kKmM])?\s*(?:tokens?|tok\b)/gi;
  let tm: RegExpExecArray | null;
  while ((tm = tokRe.exec(cleanText)) !== null) {
    const base = Number.parseFloat(tm[1]);
    const mult = tm[2]?.toLowerCase() === 'm' ? 1_000_000 : tm[2]?.toLowerCase() === 'k' ? 1_000 : 1;
    const total = Math.round(base * mult);
    if (Number.isFinite(total) && total > 0 && total < 50_000_000) {
      tokensTotal = Math.max(tokensTotal ?? 0, total);
    }
  }

  return { costUsd, tokensTotal };
}

const GENERIC_SESSION_NAMES = new Set([
  'claude',
  'claude code',
  'antigravity',
  'antigravity cli',
  'agy',
  'terminal',
  'shell',
  'zsh',
  'bash',
  'sh',
  'fish',
  'node',
  'tmux',
  'new session',
  'new conversation',
  'untitled',
  'untitled session',
  'loading',
  'loading...',
  'thinking',
  'thinking...',
]);

/** Czyści i waliduje nazwę sesji wyciągniętą z OSC 0/2 lub tekstu CLI (Claude Code / Antigravity). */
export function normalizeCliSessionName(raw: string): string | undefined {
  let s = raw
    // Usuń znaki kontrolne i ramki TUI na końcach
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    // Usuń początkowe ikony spinnerów Braille'a, gwiazdki Claude Code (✳ ✦ ⠐ ⠋) i symbole statusu
    .replace(/^[\s\u2800-\u28ff✳✦✧✶✷✸✹✺✻✽●◉○◆◇▸▶❯🤖✨⚡🪄•·—–\-:|]+/u, '')
    // Usuń prefiks nazwy narzędzia (np. "Claude Code: ...", "Antigravity — ...", "agy · ...")
    .replace(/^(?:claude\s*code|claude|antigravity\s*cli|antigravity|agy)\s*[:—–\-|·•]\s*/i, '')
    // Usuń sufiks nazwy narzędzia (np. "... — Claude Code", "... | Antigravity")
    .replace(/\s*[:—–\-|·•]\s*(?:claude\s*code|claude|antigravity\s*cli|antigravity|agy)$/i, '')
    // Usuń okalające cudzysłowy oraz końcowe znaki ramek / myślniki
    .replace(/^["'“”«»`]+|["'“”«»`]+$/g, '')
    .replace(/[\s─━│┃╭╮╰╯┌┐└┘├┤┬┴┼]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (s.length < 2 || s.length > 120) return undefined;
  const lower = s.toLowerCase();
  if (GENERIC_SESSION_NAMES.has(lower)) return undefined;
  // Ignoruj surowe ścieżki katalogów, prompt user@host:path oraz same numery wersji
  if (/^(?:\/|~\/|\.\/|[a-zA-Z]:\\)/.test(s)) return undefined;
  if (/^[\w.-]+@[\w.-]+\s*:/.test(s)) return undefined;
  if (/^v?\d+\.\d+(?:\.\d+)?$/.test(s)) return undefined;
  return s;
}

/** Wyciąga ostatnią sensowną nazwę sesji z sekwencji tytułu okna terminala (OSC 0 / OSC 2). */
export function parseCliSessionNameFromRaw(rawText: string): string | undefined {
  const re = /\x1b\](?:0|2);([^\x07\x1b]*)(?:\x07|\x1b\\)/g;
  let last: string | undefined;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawText)) !== null) {
    const cleaned = normalizeCliSessionName(m[1]);
    if (cleaned) last = cleaned;
  }
  return last;
}

/** Wyciąga nazwę sesji z jawnych komunikatów tekstowych CLI (np. `/rename`, `/resume`). */
export function parseCliSessionNameFromText(cleanText: string): string | undefined {
  const patterns = [
    /(?:session|conversation|chat)\s+renamed\s+to\s*:\s*([^\r\n]+)/gi,
    /renamed\s+(?:session|conversation|chat)\s+to\s*:?\s*([^\r\n]+)/gi,
    /resum(?:ing|ed)\s+(?:session|conversation)\s*:\s*([^\r\n]+)/gi,
    /(?:conversation|session)\s+(?:title|name)\s*:\s*([^\r\n]+)/gi,
  ];
  let last: string | undefined;
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(cleanText)) !== null) {
      const cleaned = normalizeCliSessionName(m[1]);
      if (cleaned) last = cleaned;
    }
  }
  return last;
}

/** Szacunkowa stawka za 1M tokenów (USD) dobrana wg providera i modelu. */
function ratePerMillionTokens(provider: AiTerminalProvider, model?: string): { input: number; output: number } {
  const m = (model ?? '').toLowerCase();
  if (provider === 'claude') {
    if (m.includes('opus')) return { input: 15, output: 75 };
    if (m.includes('haiku')) return { input: 0.8, output: 4 };
    return { input: 3, output: 15 }; // Sonnet default
  }
  // Antigravity (Gemini / Claude routed)
  if (m.includes('opus')) return { input: 15, output: 75 };
  if (m.includes('sonnet')) return { input: 3, output: 15 };
  if (m.includes('carbon') || m.includes('flash')) return { input: 0.5, output: 2 };
  return { input: 1.25, output: 10 }; // Gemini Pro/Neon default
}

interface LiveTerminal {
  session: AiTerminalSession;
  proc: ChildProcess | null;
  scrollback: string;
  idleTimer: ReturnType<typeof setTimeout> | null;
  lineBuf: string;
  /** Zapamiętane żądanie startowe (używane przy Restart). */
  originReq: CreateAiTerminalRequest;
  /** Liczniki aktywności AI do szacowania kosztu przed wypisaniem dokładnego $ przez CLI. */
  aiInputChars: number;
  aiOutputChars: number;
  aiTurns: number;
  lastCostEmitAt: number;
  /** Małe bufory ogonowe do parsowania sekwencji OSC 0/2 i linii `/rename` rozdzielonych między chunki PTY. */
  oscTail: string;
  cleanTail: string;
}

function resolvePythonBin(): string | null {
  for (const bin of ['/usr/bin/python3', 'python3']) {
    try {
      const res = spawnSync(bin, ['-c', 'import pty, termios, select'], { stdio: 'ignore', timeout: 3000 });
      if (res.status === 0) return bin;
    } catch {
      /* spróbuj kolejny */
    }
  }
  return null;
}

function detectTmux(): boolean {
  try {
    const res = spawnSync('tmux', ['-V'], { stdio: 'ignore', timeout: 2500 });
    return res.status === 0;
  } catch {
    return false;
  }
}

export function discoverLocalRepos(): DiscoveredRepo[] {
  const home = homedir();
  const extra = (dcEnv('REPOS_DIR') ?? '')
    .split(/[:,]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(expandHome);

  const roots = [
    ...extra,
    path.dirname(process.cwd()),
    path.join(home, 'workspace'),
    path.join(home, 'work'),
    path.join(home, 'src'),
    path.join(home, 'code'),
    path.join(home, 'dev'),
    path.join(home, 'projects'),
    path.join(home, 'repos'),
  ];

  const seenRoots = new Set<string>();
  const seenPaths = new Set<string>();
  const repos: DiscoveredRepo[] = [];

  for (const rawRoot of roots) {
    const root = path.resolve(rawRoot);
    if (seenRoots.has(root)) continue;
    seenRoots.add(root);
    let entries;
    try {
      if (!existsSync(root) || !statSync(root).isDirectory()) continue;
      entries = readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
      const dirPath = path.join(root, ent.name);
      if (seenPaths.has(dirPath)) continue;
      const gitConfig = path.join(dirPath, '.git', 'config');
      if (!existsSync(gitConfig)) continue;
      seenPaths.add(dirPath);
      let slug: string | undefined;
      try {
        const cfg = readFileSync(gitConfig, 'utf8');
        slug = extractGithubReposFromGitConfig(cfg)[0];
      } catch {
        /* ignore */
      }
      repos.push({ name: ent.name, path: dirPath, slug });
    }
  }

  return repos.sort((a, b) => a.name.localeCompare(b.name));
}

export function buildTerminalArgv(
  req: CreateAiTerminalRequest,
  opts: { tmuxSession?: string; shellBin?: string } = {},
): { argv: string[]; displayCommand: string } {
  const shellBin = opts.shellBin ?? process.env.SHELL ?? '/bin/zsh';
  const rawCmd = req.command?.trim();

  let baseArgv: string[];
  let displayCommand: string;

  if (rawCmd) {
    // Złożona komenda (np. z PR Fix Modal: `gh pr checkout 204 && agy -i '...'`)
    baseArgv = [shellBin, '-ic', `${rawCmd}; exec ${shellQuote(shellBin)} -i`];
    displayCommand = rawCmd;
  } else if (req.provider === 'agy') {
    const bin = dcEnv('AGY_BIN') ?? 'agy';
    const args: string[] = [bin];
    if (req.model?.trim()) args.push('--model', req.model.trim());
    if (req.continueLast) args.push('--continue');
    if (req.prompt?.trim()) args.push('-i', req.prompt.trim());
    baseArgv = args;
    displayCommand = args.map((a, i) => (i === 0 ? a : a.includes(' ') ? shellQuote(a) : a)).join(' ');
  } else if (req.provider === 'claude') {
    const bin = dcEnv('CLAUDE_BIN') ?? 'claude';
    const args: string[] = [bin];
    if (req.model?.trim()) args.push('--model', req.model.trim());
    if (req.continueLast) args.push('--continue');
    if (req.prompt?.trim()) args.push(req.prompt.trim());
    baseArgv = args;
    displayCommand = args.map((a, i) => (i === 0 ? a : a.includes(' ') ? shellQuote(a) : a)).join(' ');
  } else {
    baseArgv = [shellBin, '-i'];
    displayCommand = shellBin;
  }

  if (opts.tmuxSession) {
    const cwd = req.cwd?.trim() ? path.resolve(expandHome(req.cwd.trim())) : process.cwd();
    return {
      argv: ['tmux', 'new-session', '-A', '-s', opts.tmuxSession, '-c', cwd, '--', ...baseArgv],
      displayCommand,
    };
  }

  return { argv: baseArgv, displayCommand };
}

export class AiTerminalManager {
  private live = new Map<string, LiveTerminal>();
  private pythonBin: string | null;
  private tmuxAvailable: boolean;
  readonly events = new EventEmitter();

  constructor(opts: { pythonBin?: string | null; tmuxAvailable?: boolean } = {}) {
    this.pythonBin = opts.pythonBin !== undefined ? opts.pythonBin : resolvePythonBin();
    this.tmuxAvailable = opts.tmuxAvailable !== undefined ? opts.tmuxAvailable : detectTmux();
    this.events.setMaxListeners(100);
  }

  private defaultCwd(): string {
    const cwd = process.cwd();
    return existsSync(cwd) ? cwd : homedir();
  }

  snapshot(): AiTerminalsSnapshot {
    const sessions = [...this.live.values()]
      .map((entry) => ({ ...entry.session }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      sessions,
      tmuxAvailable: this.tmuxAvailable,
      ptyAvailable: this.pythonBin !== null,
      discoveredRepos: discoverLocalRepos(),
      defaultCwd: this.defaultCwd(),
    };
  }

  get(id: string): AiTerminalSession | undefined {
    const entry = this.live.get(id);
    return entry ? { ...entry.session } : undefined;
  }

  getScrollback(id: string): string {
    return this.live.get(id)?.scrollback ?? '';
  }

  private emitChange(): void {
    this.events.emit('change');
  }

  private resolveCwd(raw?: string): string {
    const candidate = raw?.trim() ? path.resolve(expandHome(raw.trim())) : this.defaultCwd();
    if (!existsSync(candidate) || !statSync(candidate).isDirectory()) {
      throw new Error(`Directory does not exist: ${candidate}`);
    }
    return candidate;
  }

  create(req: CreateAiTerminalRequest): AiTerminalSession {
    if (!this.pythonBin) {
      throw new Error('Python 3 with POSIX pty module is required to launch interactive terminals.');
    }

    const cwd = this.resolveCwd(req.cwd);
    const id = randomUUID();
    const shortId = id.slice(0, 8);
    const cols = Math.max(20, Math.min(400, Math.round(req.cols ?? 116)));
    const rows = Math.max(6, Math.min(200, Math.round(req.rows ?? 34)));
    const useTmux = Boolean(req.useTmux && this.tmuxAvailable);
    const tmuxSession = useTmux ? `dc-${shortId}` : undefined;

    const { argv, displayCommand } = buildTerminalArgv({ ...req, cwd }, { tmuxSession });
    const folderName = path.basename(cwd) || cwd;
    const providerLabel =
      req.provider === 'agy' ? 'Antigravity' : req.provider === 'claude' ? 'Claude' : 'Shell';
    const title = req.title?.trim() || (req.prRef ? `${providerLabel} · ${req.prRef}` : `${providerLabel} · ${folderName}`);
    const now = new Date().toISOString();

    const session: AiTerminalSession = {
      id,
      title,
      provider: req.provider,
      cwd,
      command: displayCommand,
      model: req.model?.trim() || undefined,
      prRef: req.prRef?.trim() || undefined,
      prUrl: req.prUrl?.trim() || undefined,
      tmuxSession,
      status: 'running',
      exitCode: null,
      cols,
      rows,
      createdAt: now,
      lastActivityAt: now,
      ...(req.provider !== 'shell' ? { costUsd: 0, costSource: 'estimated' as const, tokensTotal: 0 } : {}),
    };

    const entry: LiveTerminal = {
      session,
      proc: null,
      scrollback: '',
      idleTimer: null,
      lineBuf: '',
      originReq: { ...req, cwd },
      aiInputChars: req.prompt?.length ?? 0,
      aiOutputChars: 0,
      aiTurns: req.prompt?.trim() ? 1 : 0,
      lastCostEmitAt: 0,
      oscTail: '',
      cleanTail: '',
    };

    this.live.set(id, entry);
    this.spawnBridge(entry, argv);
    this.emitChange();
    return { ...session };
  }

  private spawnBridge(entry: LiveTerminal, argv: string[]): void {
    if (!this.pythonBin) return;
    const { session } = entry;
    // Zapewnij sensowny PATH dla lokalnie zainstalowanych CLI (agy, claude, gh, homebrew)
    const home = homedir();
    const extraPath = [
      path.join(home, '.local', 'bin'),
      '/opt/homebrew/bin',
      '/usr/local/bin',
      path.join(home, '.nvm', 'current', 'bin'),
    ];
    const mergedPath = [...extraPath, process.env.PATH ?? ''].filter(Boolean).join(':');

    const isLight = entry.originReq.theme === 'light';
    const proc = spawn(
      this.pythonBin,
      ['-u', PTY_BRIDGE_PATH, String(session.cols), String(session.rows), session.cwd, ...argv],
      {
        cwd: session.cwd,
        env: {
          ...process.env,
          PATH: mergedPath,
          COLORFGBG: isLight ? '0;15' : '15;0',
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );

    entry.proc = proc;
    session.status = 'running';
    session.exitCode = null;
    session.endedAt = undefined;
    session.lastActivityAt = new Date().toISOString();

    if (session.tmuxSession) {
      const target = session.tmuxSession;
      setTimeout(() => {
        try {
          spawn(
            'tmux',
            [
              'set-option', '-t', target, 'status', 'off', ';',
              'set-option', '-t', target, 'window-size', 'latest', ';',
              'set-option', '-g', 'focus-events', 'on',
            ],
            { stdio: 'ignore' },
          ).unref();
        } catch {
          /* ignore */
        }
      }, 350);
    }

    const bumpIdleTimer = () => {
      if (entry.idleTimer) clearTimeout(entry.idleTimer);
      if (session.status === 'exited') return;
      if (session.status !== 'running') {
        session.status = 'running';
        this.emitChange();
      }
      entry.idleTimer = setTimeout(() => {
        if (entry.session.status === 'running') {
          entry.session.status = 'idle';
          this.emitChange();
        }
      }, IDLE_AFTER_MS);
    };

    const updateAiMetadata = (chunkText: string) => {
      if (session.provider === 'shell') return;

      // 1. Wykryj nazwę sesji z tytułu okna OSC 0/2 (Claude Code / Antigravity) lub komunikatu `/rename` / `/resume`
      const rawScan = entry.oscTail + chunkText;
      const lastOscStart = rawScan.lastIndexOf('\x1b]');
      if (lastOscStart >= 0) {
        const tailAfterOsc = rawScan.slice(lastOscStart);
        // Jeśli sekwencja OSC jest jeszcze niedomknięta, zachowaj ją do następnego chunka
        const terminated = /\x07|\x1b\\/.test(tailAfterOsc.slice(2));
        entry.oscTail = terminated ? '' : tailAfterOsc.slice(-256);
      } else {
        entry.oscTail = rawScan.endsWith('\x1b') ? '\x1b' : '';
      }

      const clean = stripAnsi(chunkText).replace(/\r/g, '');
      const cleanScan = entry.cleanTail + clean;
      const lastNl = cleanScan.lastIndexOf('\n');
      entry.cleanTail = (lastNl >= 0 ? cleanScan.slice(lastNl + 1) : cleanScan).slice(-256);

      const oscName = parseCliSessionNameFromRaw(rawScan);
      const textName = parseCliSessionNameFromText(cleanScan);
      const detectedName = oscName ?? textName;
      let nameChanged = false;
      if (detectedName && detectedName !== session.sessionName) {
        session.sessionName = detectedName;
        nameChanged = true;
        // Po dopasowaniu jawnej nazwy wyczyść ogon, żeby starszy komunikat nie nadpisał późniejszej nazwy
        if (textName) entry.cleanTail = '';
      }

      // 2. Śledzenie kosztu i tokenów sesji AI
      const meaningful = clean.replace(/[\s─━│┃╭╮╰╯┌┐└┘├┤┬┴┼⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]+/g, '');
      const parsed = parseCliCostFromText(clean);
      let costChanged = false;

      if (parsed.costUsd !== undefined) {
        if (session.costSource !== 'exact' || parsed.costUsd > (session.costUsd ?? 0)) {
          session.costUsd = Number(parsed.costUsd.toFixed(5));
          session.costSource = 'exact';
          costChanged = true;
        }
      }
      if (parsed.tokensTotal !== undefined && parsed.tokensTotal > (session.tokensTotal ?? 0)) {
        session.tokensTotal = parsed.tokensTotal;
        costChanged = true;
      }

      if (meaningful.length > 0 && entry.aiTurns > 0) {
        entry.aiOutputChars += meaningful.length;
        if (session.costSource !== 'exact') {
          const rates = ratePerMillionTokens(session.provider, session.model);
          // Typowy kontekst systemowy + historia na turę agenta + realny tekst wyjściowy/wejściowy
          const estInputTokens = Math.round(entry.aiInputChars / 4 + entry.aiTurns * 2_400);
          const estOutputTokens = Math.round(entry.aiOutputChars / 4);
          const totalTok = Math.max(session.tokensTotal ?? 0, estInputTokens + estOutputTokens);
          const estUsd = (estInputTokens * rates.input + estOutputTokens * rates.output) / 1_000_000;
          const rounded = Number(estUsd.toFixed(4));
          if (rounded !== session.costUsd || totalTok !== session.tokensTotal) {
            session.costUsd = rounded;
            session.costSource = 'estimated';
            session.tokensTotal = totalTok;
            costChanged = true;
          }
        }
      }

      const nowMs = Date.now();
      if (nameChanged || (costChanged && (parsed.costUsd !== undefined || nowMs - entry.lastCostEmitAt >= COST_EMIT_THROTTLE_MS))) {
        if (costChanged) entry.lastCostEmitAt = nowMs;
        this.emitChange();
      }
    };

    const utf8Decoder = new StringDecoder('utf8');

    const appendOutput = (text: string) => {
      if (!text) return;
      entry.scrollback += text;
      if (entry.scrollback.length > MAX_SCROLLBACK_BYTES) {
        entry.scrollback = entry.scrollback.slice(entry.scrollback.length - MAX_SCROLLBACK_BYTES);
      }
      session.lastActivityAt = new Date().toISOString();
      updateAiMetadata(text);
      bumpIdleTimer();
      this.events.emit(`data:${session.id}`, text);
    };

    proc.stdout?.on('data', (chunk: Buffer) => {
      entry.lineBuf += chunk.toString('utf8');
      let nl = entry.lineBuf.indexOf('\n');
      while (nl !== -1) {
        const rawLine = entry.lineBuf.slice(0, nl).trim();
        entry.lineBuf = entry.lineBuf.slice(nl + 1);
        nl = entry.lineBuf.indexOf('\n');
        if (!rawLine) continue;
        try {
          const msg = JSON.parse(rawLine) as { type: string; b64?: string; code?: number; pid?: number };
          if (msg.type === 'ready' && typeof msg.pid === 'number') {
            session.pid = msg.pid;
            this.emitChange();
          } else if (msg.type === 'data' && typeof msg.b64 === 'string') {
            const decoded = utf8Decoder.write(Buffer.from(msg.b64, 'base64'));
            if (decoded) appendOutput(decoded);
          } else if (msg.type === 'exit') {
            const tail = utf8Decoder.end();
            if (tail) appendOutput(tail);
            this.markExited(entry, typeof msg.code === 'number' ? msg.code : 0);
          }
        } catch {
          /* ignoruj zniekształcone linie */
        }
      }
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      if (text) appendOutput(text);
    });

    proc.on('close', (code) => {
      this.markExited(entry, code ?? 0);
    });

    proc.on('error', (err) => {
      appendOutput(`\r\n\x1b[31m[pty error] ${err.message}\x1b[0m\r\n`);
      this.markExited(entry, 1);
    });

    bumpIdleTimer();
  }

  private markExited(entry: LiveTerminal, code: number): void {
    if (entry.session.status === 'exited') return;
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    entry.proc = null;
    entry.session.status = 'exited';
    entry.session.exitCode = code;
    const nowIso = new Date().toISOString();
    entry.session.endedAt = nowIso;
    entry.session.lastActivityAt = nowIso;
    this.events.emit(`exit:${entry.session.id}`, code);
    this.emitChange();
  }

  private sendBridge(entry: LiveTerminal, payload: Record<string, unknown>): boolean {
    const stdin = entry.proc?.stdin;
    if (!stdin || stdin.destroyed || !stdin.writable) return false;
    try {
      stdin.write(`${JSON.stringify(payload)}\n`);
      return true;
    } catch {
      return false;
    }
  }

  write(id: string, data: string): boolean {
    const entry = this.live.get(id);
    if (!entry || entry.session.status === 'exited') return false;
    if (entry.session.provider !== 'shell') {
      entry.aiInputChars += data.length;
      if (data.includes('\r') || data.includes('\n')) {
        entry.aiTurns += 1;
      }
    }
    return this.sendBridge(entry, { type: 'input', data });
  }

  resize(id: string, cols: number, rows: number): boolean {
    const entry = this.live.get(id);
    if (!entry) return false;
    const c = Math.max(20, Math.min(400, Math.round(cols)));
    const r = Math.max(6, Math.min(200, Math.round(rows)));
    if (entry.session.cols === c && entry.session.rows === r) return true;
    entry.session.cols = c;
    entry.session.rows = r;
    if (entry.session.status === 'exited') return false;
    return this.sendBridge(entry, { type: 'resize', cols: c, rows: r });
  }

  kill(id: string): AiTerminalSession {
    const entry = this.live.get(id);
    if (!entry) throw new Error('No such terminal session');
    if (entry.proc) {
      this.sendBridge(entry, { type: 'signal', sig: 'SIGTERM' });
      const proc = entry.proc;
      setTimeout(() => {
        try {
          if (!proc.killed) proc.kill('SIGKILL');
        } catch {
          /* ignore */
        }
      }, 600);
    }
    if (entry.session.tmuxSession) {
      try {
        spawnSync('tmux', ['kill-session', '-t', entry.session.tmuxSession], { stdio: 'ignore', timeout: 2000 });
      } catch {
        /* ignore */
      }
    }
    this.markExited(entry, 130);
    return { ...entry.session };
  }

  restart(id: string): AiTerminalSession {
    const entry = this.live.get(id);
    if (!entry) throw new Error('No such terminal session');
    if (entry.session.status !== 'exited') {
      this.kill(id);
    }
    entry.scrollback += `\r\n\x1b[36m─── Restarted session ───\x1b[0m\r\n`;
    entry.lineBuf = '';
    entry.oscTail = '';
    entry.cleanTail = '';
    entry.session.sessionName = undefined;
    const { argv } = buildTerminalArgv(entry.originReq, { tmuxSession: entry.session.tmuxSession });
    this.spawnBridge(entry, argv);
    this.emitChange();
    return { ...entry.session };
  }

  remove(id: string): void {
    const entry = this.live.get(id);
    if (!entry) return;
    if (entry.session.status !== 'exited') {
      this.kill(id);
    }
    this.live.delete(id);
    this.emitChange();
  }

  async popOutToNativeTerminal(id: string, terminal?: TerminalApp): Promise<LaunchTerminalResponse> {
    const entry = this.live.get(id);
    if (!entry) throw new Error('No such terminal session');
    const s = entry.session;
    let command: string;
    if (s.tmuxSession && this.tmuxAvailable && s.status !== 'exited') {
      command = `tmux attach-session -t ${shellQuote(s.tmuxSession)}`;
    } else if (s.provider === 'agy') {
      command = `${dcEnv('AGY_BIN') ?? 'agy'} --continue`;
    } else if (s.provider === 'claude') {
      command = `${dcEnv('CLAUDE_BIN') ?? 'claude'} --continue`;
    } else {
      command = '';
    }
    return launchInTerminal({ cwd: s.cwd, command, terminal });
  }

  dispose(): void {
    for (const id of [...this.live.keys()]) {
      try {
        const entry = this.live.get(id);
        if (entry?.proc) {
          entry.proc.kill('SIGTERM');
        }
      } catch {
        /* ignore */
      }
    }
    this.live.clear();
  }
}
