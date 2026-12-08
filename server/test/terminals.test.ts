import { describe, expect, it } from 'vitest';
import { AiTerminalManager, buildTerminalArgv, parseCliCostFromText, stripAnsi } from '../src/terminals.js';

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
});
