import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AiTerminalManager,
  buildTerminalArgv,
  contextLimitForModel,
  discoverHistoricalAiSessions,
  isMeaningfulAiActivity,
  normalizeCliSessionName,
  parseCliContextFromText,
  parseCliCostFromText,
  parseCliSessionNameFromRaw,
  parseCliSessionNameFromText,
  readLatestClaudeContextUsage,
  snapshotExistingCliSessionIds,
  stripAnsi,
} from '../src/terminals.js';

async function waitFor(cond: () => boolean, ms = 6000) {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error('timeout waiting for PTY condition');
    await new Promise((r) => setTimeout(r, 30));
  }
}

describe('AiTerminalManager & POSIX PTY bridge', () => {
  it('builds native CLI argv for agy, claude, shell, and tmux wrapping', () => {
    const agy = buildTerminalArgv({
      provider: 'agy',
      model: 'gemini-4-neon-high',
      continueLast: true,
      prompt: 'Fix tests',
    });
    expect(agy.argv).toEqual(['agy', '--model', 'gemini-4-neon-high', '--continue', '-i', 'Fix tests']);

    const claude = buildTerminalArgv({
      provider: 'claude',
      model: 'claude-sonnet-5-5',
      prompt: 'Explain auth',
    });
    expect(claude.argv).toEqual(['claude', '--model', 'claude-sonnet-5-5', 'Explain auth']);

    const wrapped = buildTerminalArgv(
      { provider: 'agy', cwd: '/tmp' },
      { tmuxSession: 'dc-123456' },
    );
    expect(wrapped.argv.slice(0, 7)).toEqual(['tmux', 'new-session', '-A', '-s', 'dc-123456', '-c', '/tmp']);
    expect(wrapped.argv[7]).toBe('--');
    expect(wrapped.argv[8]).toBe('agy');
  });

  it('spawns a real interactive POSIX PTY, streams I/O, supports resize, scrollback, kill and cleanup', async () => {
    const mgr = new AiTerminalManager({ tmuxAvailable: false });
    expect(mgr.snapshot().ptyAvailable).toBe(true);

    const chunks: string[] = [];
    const sess = mgr.create({
      provider: 'shell',
      cwd: process.cwd(),
      title: 'PTY Smoke Test',
      cols: 100,
      rows: 28,
    });
    expect(sess.status).toBe('running');

    mgr.events.on(`data:${sess.id}`, (chunk: string) => chunks.push(chunk));

    // Wyślij komendę z wejścia + sprawdź prawdziwy PTY resize
    expect(mgr.resize(sess.id, 132, 40)).toBe(true);
    expect(mgr.write(sess.id, 'echo DOPAMINE_PTY_OK_12345\n')).toBe(true);

    await waitFor(() => mgr.getScrollback(sess.id).includes('DOPAMINE_PTY_OK_12345'));
    expect(chunks.join('')).toContain('DOPAMINE_PTY_OK_12345');

    const killed = mgr.kill(sess.id);
    expect(killed.status).toBe('exited');

    mgr.remove(sess.id);
    expect(mgr.get(sess.id)).toBeUndefined();
    mgr.dispose();
  }, 12_000);

  it('parses exact CLI cost and token counts from ANSI terminal output', () => {
    const raw = '\x1b[32mTotal cost:\x1b[0m $0.1425 · \x1b[36m18.4k tokens\x1b[0m';
    const clean = stripAnsi(raw);
    expect(clean).toBe('Total cost: $0.1425 · 18.4k tokens');
    const parsed = parseCliCostFromText(clean);
    expect(parsed.costUsd).toBeCloseTo(0.1425, 4);
    expect(parsed.tokensTotal).toBe(18_400);
  });

  it('extracts live Claude Code and Antigravity session names from OSC 0/2 titles and /rename output', () => {
    // Claude Code OSC 0 with spinner/icon prefix & generic placeholders filtered out
    expect(parseCliSessionNameFromRaw('\x1b]0;✳ Claude Code\x07')).toBeUndefined();
    expect(parseCliSessionNameFromRaw('\x1b]0;✳ fix webhook retry\x07')).toBe('fix webhook retry');
    expect(parseCliSessionNameFromRaw('\x1b]2;⠂ Claude Code: Fix auth retry\x1b\\')).toBe('Fix auth retry');

    // Antigravity CLI OSC 0/2 formats & generic placeholders filtered out
    expect(parseCliSessionNameFromRaw('\x1b]0;Antigravity\x07')).toBeUndefined();
    expect(parseCliSessionNameFromRaw('\x1b]0;✦ Antigravity — Refactor webhook pipeline\x07')).toBe(
      'Refactor webhook pipeline',
    );
    expect(parseCliSessionNameFromRaw('\x1b]2;agy · PR #418 jitter tests\x07')).toBe('PR #418 jitter tests');

    // Shell user@host:path and bare paths are ignored
    expect(normalizeCliSessionName('dev@MacBook:~/workspace/repo')).toBeUndefined();
    expect(normalizeCliSessionName('/Users/dev/workspace/repo')).toBeUndefined();

    // Explicit `/rename` & `/resume` output lines
    expect(parseCliSessionNameFromText('└ Session renamed to: fix webhook retry\n')).toBe('fix webhook retry');
    expect(parseCliSessionNameFromText('Conversation renamed to: "Payment idempotency audit"\n')).toBe(
      'Payment idempotency audit',
    );
    expect(parseCliSessionNameFromText('Resuming session: Investigate webhook retry jitter\n')).toBe(
      'Investigate webhook retry jitter',
    );
  });

  it('live-updates sessionName over real PTY when an AI CLI emits OSC 0/2 title or /rename confirmation', async () => {
    const mgr = new AiTerminalManager({ tmuxAvailable: false });
    const sess = mgr.create({
      provider: 'claude',
      cwd: process.cwd(),
      command: `printf '\\033]0;✳ fix webhook retry\\007'`,
      cols: 100,
      rows: 24,
    });
    await waitFor(() => mgr.get(sess.id)?.sessionName === 'fix webhook retry');
    expect(mgr.get(sess.id)?.sessionName).toBe('fix webhook retry');

    // Verify a subsequent rename overrides the previous sessionName cleanly
    expect(mgr.write(sess.id, `echo "Session renamed to: auth retry fix"\n`)).toBe(true);
    await waitFor(() => mgr.get(sess.id)?.sessionName === 'auth retry fix');
    expect(mgr.get(sess.id)?.sessionName).toBe('auth retry fix');

    mgr.remove(sess.id);
    mgr.dispose();
  }, 12_000);

  it('resolves model context limits (200k vs 1M) and parses CLI context ratios, auto-compact warnings, and /compact', () => {
    expect(contextLimitForModel('claude')).toBe(200_000);
    expect(contextLimitForModel('claude', 'claude-sonnet-5-5[1m]')).toBe(1_000_000);
    expect(contextLimitForModel('agy')).toBe(1_000_000);
    expect(contextLimitForModel('agy', 'gemini-4-neon-high')).toBe(1_000_000);
    expect(contextLimitForModel('agy', 'claude-sonnet-5-5-medium')).toBe(200_000);

    const ratio = parseCliContextFromText('Status: 142k/200k tokens');
    expect(ratio.contextUsed).toBe(142_000);
    expect(ratio.contextLimit).toBe(200_000);
    expect(ratio.contextPercent).toBe(71);

    const oneM = parseCliContextFromText('Context: 310.5k / 1M ctx');
    expect(oneM.contextUsed).toBe(310_500);
    expect(oneM.contextLimit).toBe(1_000_000);
    expect(oneM.contextPercent).toBe(31);

    const autoCompactWarn = parseCliContextFromText('Context left until auto-compact: 14%');
    expect(autoCompactWarn.contextPercent).toBe(86);

    const compacted = parseCliContextFromText('Conversation compacted — summary saved');
    expect(compacted.compacted).toBe(true);
  });

  it('builds --resume argv for historical Claude & Antigravity sessions and discovers sessions from disk', () => {
    expect(buildTerminalArgv({ provider: 'claude', resumeSessionId: 'abc-12345' }).argv).toEqual([
      'claude',
      '--resume',
      'abc-12345',
    ]);
    expect(buildTerminalArgv({ provider: 'agy', resumeSessionId: 'conv-999', model: 'gemini-4-neon-medium' }).argv).toEqual([
      'agy',
      '--resume',
      'conv-999',
    ]);

    const root = mkdtempSync(path.join(tmpdir(), 'dc-hist-'));
    try {
      const claudeProj = path.join(root, 'claude', '-Users-dev-payments-api');
      mkdirSync(claudeProj, { recursive: true });
      writeFileSync(
        path.join(claudeProj, 'sess-claude-001.jsonl'),
        [
          JSON.stringify({ type: 'user', cwd: '/Users/dev/payments-api', message: { content: 'Fix retry jitter bug' } }),
          JSON.stringify({
            type: 'assistant',
            message: {
              model: 'claude-sonnet-5-5',
              usage: { input_tokens: 12000, cache_read_input_tokens: 130000, output_tokens: 2000 },
            },
          }),
        ].join('\n'),
      );

      const agyDir = path.join(root, 'agy', 'conv-agy-002', '.system_generated', 'logs');
      mkdirSync(agyDir, { recursive: true });
      writeFileSync(
        path.join(agyDir, 'transcript.jsonl'),
        [
          JSON.stringify({
            step_index: 0,
            source: 'USER_EXPLICIT',
            type: 'USER_INPUT',
            content: '<USER_REQUEST>\nRedesign terminal wheel sidebar\n</USER_REQUEST>\n<ADDITIONAL_METADATA>now</ADDITIONAL_METADATA>',
          }),
          JSON.stringify({
            step_index: 1,
            source: 'MODEL',
            type: 'PLANNER_RESPONSE',
            model: 'gemini-4-neon-medium',
            input_tokens: 5000,
            cache_read_tokens: 42000,
            output_tokens: 1000,
            tool_calls: [{ name: 'read_file', args: { Path: '/Users/dev/workspace/dopamine-coding/web/src/App.tsx' } }],
          }),
        ].join('\n'),
      );

      const res = discoverHistoricalAiSessions({
        claudeProjectsDir: path.join(root, 'claude'),
        agyBrainDirs: [path.join(root, 'agy')],
      });
      expect(res.sessions.length).toBe(2);
      const claudeItem = res.sessions.find((s) => s.provider === 'claude');
      const agyItem = res.sessions.find((s) => s.provider === 'agy');
      expect(claudeItem?.title).toBe('Fix retry jitter bug');
      expect(claudeItem?.contextUsed).toBe(144_000);
      expect(claudeItem?.contextLimit).toBe(200_000);
      expect(agyItem?.title).toBe('Redesign terminal wheel sidebar');
      expect(agyItem?.repoName).toBe('dopamine-coding');
      expect(agyItem?.model).toBe('gemini-4-neon-medium');
      expect(agyItem?.contextUsed).toBe(48_000);
      expect(agyItem?.contextLimit).toBe(1_000_000);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('isolates per-terminal context usage 1-to-1 and never steals pre-existing or sibling terminal sessions', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'dc-ctx-iso-'));
    try {
      const cwd = '/Users/dev/same-repo';
      const projDir = path.join(root, '-Users-dev-same-repo');
      mkdirSync(projDir, { recursive: true });

      // Istniejąca wcześniej sesja (np. otwarta w osobnym oknie)
      writeFileSync(
        path.join(projDir, 'existing-000.jsonl'),
        JSON.stringify({
          type: 'assistant',
          message: { model: 'claude-sonnet-5-5', usage: { input_tokens: 90000, output_tokens: 5000 } },
        }) + '\n',
      );

      // Terminal A startuje: robi snapshot istniejących ID
      const knownA = snapshotExistingCliSessionIds('claude', cwd, { claudeProjectsRoot: root });
      expect(knownA.has('existing-000')).toBe(true);

      // Dopóki Terminal A nie utworzy własnego pliku, NIE podkrada existing-000
      expect(
        readLatestClaudeContextUsage(cwd, {
          knownIdsBeforeSpawn: knownA,
          projectsRoot: root,
        }),
      ).toBeNull();

      // Terminal A tworzy własną sesję sess-A (40k tokenów)
      writeFileSync(
        path.join(projDir, 'sess-A.jsonl'),
        JSON.stringify({
          type: 'assistant',
          message: { model: 'claude-sonnet-5-5', usage: { input_tokens: 38000, output_tokens: 2000 } },
        }) + '\n',
      );
      const usageA = readLatestClaudeContextUsage(cwd, {
        knownIdsBeforeSpawn: knownA,
        projectsRoot: root,
      });
      expect(usageA?.sessionId).toBe('sess-A');
      expect(usageA?.contextUsed).toBe(40_000);

      // Terminal B startuje w tym samym repo: snapshot obejmuje existing-000 i sess-A, a excludeIds ma sess-A
      const knownB = snapshotExistingCliSessionIds('claude', cwd, { claudeProjectsRoot: root });
      expect(
        readLatestClaudeContextUsage(cwd, {
          knownIdsBeforeSpawn: knownB,
          excludeIds: new Set(['sess-A']),
          projectsRoot: root,
        }),
      ).toBeNull();

      // Terminal B tworzy własną sesję sess-B (120k tokenów) -> każdy widzi tylko SWOJE tokeny!
      writeFileSync(
        path.join(projDir, 'sess-B.jsonl'),
        JSON.stringify({
          type: 'assistant',
          message: { model: 'claude-sonnet-5-5', usage: { input_tokens: 115000, output_tokens: 5000 } },
        }) + '\n',
      );
      const usageB = readLatestClaudeContextUsage(cwd, {
        knownIdsBeforeSpawn: knownB,
        excludeIds: new Set(['sess-A']),
        projectsRoot: root,
      });
      expect(usageB?.sessionId).toBe('sess-B');
      expect(usageB?.contextUsed).toBe(120_000);

      // Terminal A (zablokowany na sess-A) nadal widzi swoje 40k, NIE 120k z Terminala B!
      const usageAAgain = readLatestClaudeContextUsage(cwd, {
        boundSessionId: 'sess-A',
        projectsRoot: root,
      });
      expect(usageAAgain?.contextUsed).toBe(40_000);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('ignores invisible ANSI cursor blinks, resize redraws, and idle TUI repaints so Claude never flashes Busy', () => {
    const idleOpts = { isCurrentlyRunning: false, aiTurns: 1, sinceUserSubmitMs: 15_000, sinceResizeMs: 10_000 };
    // Invisible cursor hide/show, synchronized output, OSC title heartbeat, box-drawing redraws
    expect(isMeaningfulAiActivity('\x1b[?25l\x1b[?25h', idleOpts)).toBe(false);
    expect(isMeaningfulAiActivity('\x1b[?2026h\x1b[?2026l', idleOpts)).toBe(false);
    expect(isMeaningfulAiActivity('\x1b]0;✳ Claude Code\x07', idleOpts)).toBe(false);
    expect(isMeaningfulAiActivity('─────────────\r\n❯ ', idleOpts)).toBe(false);
    // Untouched fresh terminal (aiTurns = 0) never reports Busy even when printing welcome banner
    expect(
      isMeaningfulAiActivity('Claude Code v2.1 Welcome to repository!', {
        isCurrentlyRunning: false,
        aiTurns: 0,
        sinceUserSubmitMs: 99_999,
        sinceResizeMs: 10_000,
      }),
    ).toBe(false);
    // Full-screen redraw right after layout resize (SIGWINCH) is ignored
    expect(
      isMeaningfulAiActivity('⠋ Thinking… full screen redraw after switching 1x1 to 2x2', {
        isCurrentlyRunning: false,
        aiTurns: 2,
        sinceUserSubmitMs: 20_000,
        sinceResizeMs: 250,
      }),
    ).toBe(false);
    // Real AI work signals (explicit spinner or output right after Enter) wake it up immediately
    expect(isMeaningfulAiActivity('⠋ Thinking…', idleOpts)).toBe(true);
    expect(
      isMeaningfulAiActivity('Checking server/src/terminals.ts', {
        isCurrentlyRunning: false,
        aiTurns: 1,
        sinceUserSubmitMs: 800,
        sinceResizeMs: 10_000,
      }),
    ).toBe(true);
  });
});
