import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeEngine } from '../src/engine/fakeEngine.js';
import { buildPreview } from '../src/publish.js';
import { SessionManager } from '../src/sessions.js';
import { Store } from '../src/store.js';

const DUMMY_PR2_DIFF = `diff --git a/server/src/bookmarks.ts b/server/src/bookmarks.ts
new file mode 100644
index 0000000..1111111
--- /dev/null
+++ b/server/src/bookmarks.ts
@@ -0,0 +1,8 @@
+import path from 'node:path';
+export class ReviewBookmarkStore {
+  constructor(private dir: string) {}
+  private filePathFor(sessionId: string): string {
+    return path.join(this.dir, \`\${sessionId}.json\`);
+  }
+}
diff --git a/server/src/index.ts b/server/src/index.ts
index 2222222..3333333 100644
--- a/server/src/index.ts
+++ b/server/src/index.ts
@@ -820,4 +820,9 @@ app.get('/api/health', async () => ({ ok: true }));
+app.post('/api/sessions/:id/bookmarks', async (req) => {
+  const body = req.body as { file: string; line: number; note: string };
+  return body;
+});
diff --git a/web/src/BookmarkPill.tsx b/web/src/BookmarkPill.tsx
new file mode 100644
index 0000000..4444444
--- /dev/null
+++ b/web/src/BookmarkPill.tsx
@@ -0,0 +1,5 @@
+export function BookmarkPill() {
+  const handleDelete = async () => {
+    await deleteSessionBookmark('s1', 'b1');
+  };
+}
`;

describe('Layered Dopamine Review (Blueprint, Sabotage, Early Exit & Anchored Code)', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'dr-layered-test-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('generates Blueprint + Sabotage stages with hydrated code proof snippets and supports Early Exit to line comments', async () => {
    const store = new Store(':memory:');
    const mgr = new SessionManager(store, new FakeEngine(), {
      fetchPrInfo: async () => ({
        owner: 'jkpawlowski96',
        repo: 'dopamine-coding',
        number: 2,
        title: 'feat(review): add Review Focus Bookmarks store, API & BookmarkPill UI',
        body: 'Adds per-session bookmarks.',
        baseRef: 'main',
        headSha: 'abc1234',
        url: 'https://github.com/jkpawlowski96/dopamine-coding/pull/2',
      }),
      fetchDiff: async () => DUMMY_PR2_DIFF,
      ensureWorktree: async () => dir,
    });

    const created = await mgr.create('https://github.com/jkpawlowski96/dopamine-coding/pull/2', {
      skipTests: false,
      intro: true,
    });

    // Wait for prepare() to settle
    await new Promise<void>((resolve, reject) => {
      const deadline = Date.now() + 5000;
      const check = () => {
        const cur = mgr.get(created.id);
        if (cur && cur.generatingRound === null && !cur.stagesPending) return resolve();
        if (Date.now() > deadline) return reject(new Error('Timed out waiting for session prepare'));
        setTimeout(check, 40);
      };
      check();
    });

    const session = mgr.get(created.id)!;
    const blueprintReels = session.reels.filter((r) => r.kind === 'stage' && r.stage === 'blueprint');
    const sabotageReels = session.reels.filter((r) => r.kind === 'stage' && r.stage === 'sabotage');
    const codeReels = session.reels.filter((r) => r.kind !== 'intro' && r.kind !== 'stage');

    expect(blueprintReels.length).toBeGreaterThanOrEqual(2);
    expect(blueprintReels[0].story?.style).toBe('blueprint');
    expect(blueprintReels[0].story?.blueprint?.nodes.length).toBeGreaterThanOrEqual(2);

    expect(sabotageReels.length).toBeGreaterThanOrEqual(2);
    const pathExploit = sabotageReels.find((r) => r.story?.style === 'exploit' && r.story.headline.includes('Path Traversal'));
    expect(pathExploit).toBeDefined();
    expect(pathExploit?.sourceRefs?.[0]?.snippet?.length).toBeGreaterThan(0);

    // Approve blueprint -> code reels get approvedRef
    mgr.decide(created.id, blueprintReels[0].id, { verdict: 'ok', chosenSuggestionIds: [], customComments: [] });
    const afterApprove = mgr.get(created.id)!;
    expect(afterApprove.reels.some((r) => r.stage === 'code' && r.approvedRef?.stage === 'blueprint')).toBe(true);

    // Trigger Early Exit on the Path Traversal sabotage card
    const exited = mgr.earlyExit(created.id, pathExploit!.id, {
      reason: 'Must sanitize sessionId before joining paths.',
      mode: 'veto',
    });
    expect(exited.earlyExit?.stage).toBe('sabotage');
    expect(exited.earlyExit?.reelId).toBe(pathExploit!.id);
    expect(exited.earlyExit?.preventApprove).toBe(true);
    expect(codeReels.length).toBeGreaterThan(0);

    // Publish preview must map the high-level sabotage veto to exact diff line comments with NO internal tool jargon!
    const preview = buildPreview(exited, mgr.filesOf(created.id));
    expect(preview.recommendation?.event).toBe('REQUEST_CHANGES');
    expect(preview.body).not.toContain('Early Exit');
    expect(preview.body).not.toContain('Sabotage');
    expect(preview.body).not.toContain('Blueprint');
    expect(preview.inline.length).toBeGreaterThanOrEqual(1);
    expect(preview.inline.some((c) => c.path === 'server/src/bookmarks.ts')).toBe(true);
    expect(preview.inline.every((c) => !c.body.includes('[🕵️ Sabotage]') && !c.body.includes('[🗺️ Blueprint]'))).toBe(true);
  });

  it('keeps ticked suggestions even on OK verdict and blocks APPROVE on leave_notes exit', async () => {
    const store = new Store(':memory:');
    const mgr = new SessionManager(store, new FakeEngine(), {
      fetchPrInfo: async () => ({
        owner: 'jkpawlowski96',
        repo: 'dopamine-coding',
        number: 2,
        title: 'feat(review): add Review Focus Bookmarks store, API & BookmarkPill UI',
        body: 'Adds per-session bookmarks.',
        baseRef: 'main',
        headSha: 'abc1234',
        url: 'https://github.com/jkpawlowski96/dopamine-coding/pull/2',
      }),
      fetchDiff: async () => DUMMY_PR2_DIFF,
      ensureWorktree: async () => dir,
    });

    const created = await mgr.create('https://github.com/jkpawlowski96/dopamine-coding/pull/2', {
      skipTests: false,
      intro: false,
    });

    await new Promise<void>((resolve, reject) => {
      const deadline = Date.now() + 5000;
      const check = () => {
        const cur = mgr.get(created.id);
        if (cur && cur.generatingRound === null) return resolve();
        if (Date.now() > deadline) return reject(new Error('Timed out'));
        setTimeout(check, 40);
      };
      check();
    });

    const sess = mgr.get(created.id)!;
    const codeReel = sess.reels.find((r) => r.suggestions.length > 0)!;
    expect(codeReel).toBeDefined();

    // Tick a suggestion and click OK -> suggestion must still appear in publish preview!
    const chosenId = codeReel.suggestions[0].id;
    mgr.decide(created.id, codeReel.id, { verdict: 'ok', chosenSuggestionIds: [chosenId], customComments: [] });

    // Leave mid-review with leave_notes -> preventApprove = true, never recommends APPROVE
    const left = mgr.earlyExit(created.id, codeReel.id, { mode: 'leave_notes', chosenSuggestionIds: [chosenId] });
    expect(left.earlyExit?.mode).toBe('leave_notes');
    expect(left.earlyExit?.preventApprove).toBe(true);

    const preview = buildPreview(left, mgr.filesOf(created.id));
    expect(preview.recommendation?.event).not.toBe('APPROVE');
    expect(preview.inline.length + preview.folded.length).toBeGreaterThanOrEqual(1);
  });
});
