import { describe, expect, it } from 'vitest';
import {
  AiTerminalManager,
  buildTerminalArgv,
  normalizeCliSessionName,
  parseCliCostFromText,
  parseCliSessionNameFromRaw,
  parseCliSessionNameFromText,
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
});
