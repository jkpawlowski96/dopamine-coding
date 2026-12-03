import type { FileDiff, PrInfo, PrMap, Reel, ReviewTone, UiLang } from '@dr/shared';
import { renderHunk, renderPiece, type Piece } from '../render.js';
import type { CommentSeed, DecisionNote } from './types.js';

const LANG_NAMES: Record<UiLang, string> = {
  en: 'English',
  pl: 'Polish',
  es: 'Spanish',
};

export function resolveLangName(lang?: UiLang): string {
  if (lang && LANG_NAMES[lang]) return LANG_NAMES[lang];
  const env = process.env.DR_LANG?.trim();
  if (!env) return 'English';
  const lower = env.toLowerCase();
  if (lower === 'en' || lower === 'english') return 'English';
  if (lower === 'pl' || lower === 'polish' || lower === 'polski') return 'Polish';
  if (lower === 'es' || lower === 'spanish' || lower === 'español' || lower === 'espanol') return 'Spanish';
  return env;
}

function langInstruction(lang?: UiLang, tone?: ReviewTone): string {
  const name = resolveLangName(lang);
  const langLine = `Language: write ALL generated text (titles, headlines, descriptions, notes, suggestions, link labels) in ${name}. Translate and explain the PR title, description, and code changes into natural ${name}, keeping code identifiers, symbols, and file paths untouched.`;
  if (tone === 'sarcastic') {
    return `${langLine}
TONE: SARCASTIC MODE. Write like a brutally witty, battle-scarred principal engineer doing sharp stand-up comedy about this diff. Be cheeky, dryly cynical, packed with vivid metaphors, punchy one-liners, and clever roasts dancing right on the spicy edge of office decency — always roasting the CODE, architecture, and bugs (never personal attacks or slurs). Every title, intro line, context note, and suggestion must give the reader a tiny dopamine smirk just from reading it, while remaining 100% technically accurate, insightful, and dead-on about real bugs.`;
  }
  return `${langLine}
TONE: CORPORATE MODE. Crisp, polite, direct senior-engineer tone — factual, calm, and ready to share anywhere.`;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '\n…[obcięte]' : s);

const FORMAT_HELP = `Format diffu: każda linia to <strona><numer><znak> <tekst>.
  R12+ = dodana linia nr 12 w nowym pliku, R13  = kontekst, L7- = usunięta linia nr 7 w starym pliku.
Referencje (refs) wskazują zakres po numeracji: side "R" dla linii dodanych/kontekstu, side "L" dla usuniętych.
SEVERAL REFS IN ONE REEL ONLY WHEN THEY ARE DIRECTLY RELATED: one calls the other, they share a variable/field/type, or they are the same change in two places (before/after, producer/consumer). Never put independent code in one reel — make separate reels instead.`;

const LAYOUT_HELP = `LAYOUT: you design the screen of each reel yourself (field "layout"). The screen is a grid of 12 columns x 8 rows (col 1-12, row 1-8; a block covers col..col+w-1, row..row+h-1). Blocks MUST NOT overlap and must stay inside the grid. Block types:
  - "intro": exactly ONE per reel (it shows the what/why/check fields).
  - "code": one per ref, exactly once each ("ref" = index into refs). Give code enough room: about 1 grid row per 2 code lines at full width (a 12-line fragment needs ~6 rows x 7+ columns).
  - "note": 0-3 short context cards for things NOT visible in the code: an invariant, a contract, what the unchanged caller expects, a question. title max 5 words, body ONE sentence max 22 words, tone info | warn | question.
  - "suggestions": exactly ONE if the reel has suggestions.
Compose the layout to fit the story, do not always use the same one: caller beside callee, before beside after, producer above consumer, a note beside the exact lines it explains, intro as a narrow strip or a side panel.
LINKS (0-5) connect blocks with arrows; anchor them to concrete lines via "line" (line number inside that code block) so the reviewer sees exactly which line calls/feeds/contradicts which. Pick the kind by meaning, each is drawn in its own colour and line style:
  - calls: blue solid arrow (caller -> callee)
  - data: green solid arrow (value / data flow)
  - depends: purple dashed arrow (needs / is configured by)
  - conflict: red dotted double arrow (two places that contradict each other)
  - relates: grey dotted line (same concept, no direction)
  - tests: amber dash-dot arrow (code -> the test covering it)
label: max 3 words, optional. Use links only when they add meaning.`;

export function mapPrPrompt(pr: PrInfo, files: FileDiff[], lang?: UiLang, tone?: ReviewTone): string {
  const list = files
    .map((f) => {
      const n = f.hunks.reduce((a, h) => a + h.lines.filter((l) => l.kind !== 'ctx').length, 0);
      return `- ${f.file} (${f.status}${f.binary ? ', binary' : ''}, ${n} zmienionych linii)`;
    })
    .join('\n');
  const sample = clip(
    files.filter((f) => !f.binary).flatMap((f) => [renderPiece({ file: f, hunks: f.hunks })]).join('\n\n'),
    60_000,
  );
  return `Przygotowujesz review Pull Requesta. Zbuduj mapę PR: czemu służy, jakie ma moduły, jakie decyzje projektowe podjęto i jakie są zależności między plikami.
Masz dostęp do checkoutu repo (Read/Grep/Glob) — użyj go, by zrozumieć kod, którego PR nie zmienia, ale na który wpływa.
${langInstruction(lang, tone)}

PR: ${pr.title}
Opis:
${clip(pr.body, 4000)}

Pliki:
${list}

${FORMAT_HELP}

Diff (może być obcięty):
${sample}`;
}

export function batchPrompt(pr: PrInfo, prMap: PrMap | undefined, batch: Piece[], lang?: UiLang, tone?: ReviewTone): string {
  return `Tworzysz "rolki" — krótkie karty do review PR, przeglądane jak feed z TikToka. Reviewer zobaczy każdą kartę osobno, więc musi dostać kontekst.
${langInstruction(lang, tone)}

RULES:
1. EVERY changed line (+ or -) in the diff below must be inside the refs of at least one reel. Reels MAY overlap.
2. A reel must fit on ONE phone-sized screen: at most ~12 changed lines in total, a single thread (one function, one branch, one decision). Prefer MANY SMALL reels over few big ones. Split large hunks by logical step.
3. refs must be tight: only the lines the reviewer must look at (1-3 refs, together max 14 lines). No whole functions, no surrounding boilerplate; context lines are added automatically.
4. "intro" has exactly three one-sentence fields (max 20 words each, plain words, no fluff): what = what this fragment is, why = why it is in the PR / what behaviour changes, watch = the single most important thing to check. Write as if the reviewer saw nothing else from the PR.
5. "suggestions": 2-3 CONCRETE suspicions of what may be wrong, each title max 10 words and detail ONE sentence. Verify with Read/Grep (callers, callees) before suggesting. Do not invent problems: if the code looks fine give 1 "info" point to verify. Severity: info < minor < major < blocker.
6. Do NOT copy code into the answer, only refs (file, side, line range).
7. Order: most important logic first, glue and config last. kind = "hunk" in this round.
8. Compose each reel's layout (see LAYOUT below).

${LAYOUT_HELP}

${FORMAT_HELP}

PR: ${pr.title}
${prMap ? `\nMapa PR:\n${JSON.stringify(prMap)}\n` : ''}
DIFF DO POKRYCIA:
${batch.map(renderPiece).join('\n\n')}`;
}

export function nextRoundPrompt(
  pr: PrInfo,
  prMap: PrMap | undefined,
  files: FileDiff[],
  round: number,
  history: DecisionNote[],
  existingTitles: string[],
  lang?: UiLang,
  tone?: ReviewTone,
): string {
  const hist = history
    .map(
      (h) =>
        `- [${h.verdict === 'bad' ? 'ŹLE' : 'OK'}] ${h.title}${h.chosen.length ? ` | zaznaczone problemy: ${h.chosen.join('; ')}` : ''}${h.comments.length ? ` | komentarze reviewera: ${h.comments.join(' / ')}` : ''}`,
    )
    .join('\n');
  const fileList = files.filter((f) => !f.binary).map((f) => `- ${f.file} (${f.status})`).join('\n');
  const diff = clip(
    files.filter((f) => !f.binary).map((f) => `### FILE ${f.file}\n${f.hunks.map(renderHunk).join('\n')}`).join('\n\n'),
    120_000,
  );
  return `Reviewer przeszedł rundę ${round - 1} rolek tego PR. Przygotuj rundę ${round}: NOWE rolki, które dają inną perspektywę niż poprzednie.
${langInstruction(lang, tone)}

Rodzaje rolek (pole kind):
- "cross": łączy 2+ odległe fragmenty (np. definicja + użycie, producent + konsument, migracja + model) i pyta, czy są spójne. W refs podaj wszystkie fragmenty.
- "context": pokazuje zmieniony kod razem z NIEZMIENIONYM kodem, na który wpływa (wołający, wołane, konfiguracja, testy). Niezmieniony kod wskaż w refs z side "R" i numeracją linii z checkoutu — sprawdź ją przez Read.
- "decision": ocena decyzji, nie kodu 1:1 ("PR robi X zamiast Y — czy słusznie?"). Opisz stan faktyczny w intro; refs mogą być puste lub wskazywać kluczowe miejsca.

ZASADY:
1. Idź tam, gdzie reviewer zaznaczył "ŹLE" lub zostawił komentarze — szukaj tego samego problemu gdzie indziej i skutków ubocznych.
2. Nie powtarzaj tematów z istniejących rolek (lista niżej). Szukaj tego, co przeoczono: niezmienione miejsca, które powinny się zmienić, kontrakty, kolejność operacji, zachowanie przy błędach, kompatybilność wsteczna, migracje.
3. Użyj Read/Grep/Glob na checkoucie, żeby poprzeć sugestie faktami. Nie zmyślaj.
4. "intro": three one-sentence fields (what / why / watch, max 20 words each). "suggestions": 2-3 concrete suspicions, title max 10 words, detail one sentence.
5. Each reel must fit on ONE screen: refs tight (1-3 refs, max 14 lines in total). 6-14 reels, most important first. Do NOT copy code, only refs.

${LAYOUT_HELP}

${FORMAT_HELP}

PR: ${pr.title}
${prMap ? `Mapa PR:\n${JSON.stringify(prMap)}\n` : ''}
Pliki PR:
${fileList}

Decyzje reviewera dotąd:
${hist || '(brak)'}

Istniejące rolki (nie powtarzaj):
${existingTitles.map((t) => `- ${t}`).join('\n')}

Diff (może być obcięty):
${diff}`;
}

export function regeneratePrompt(
  pr: PrInfo,
  prMap: PrMap | undefined,
  old: Reel,
  skippedTitles: string[],
  mode: 'skip' | 'unsure' = 'skip',
  lang?: UiLang,
  tone?: ReviewTone,
): string {
  const code = old.segments
    .map(
      (s) =>
        `### ${s.file}${s.changed ? '' : ' (unchanged code)'}\n` +
        s.lines.map((l) => `${l.kind === 'del' ? 'L' : 'R'}${l.no}${l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' '} ${l.text}`).join('\n'),
    )
    .join('\n\n');
  const task =
    mode === 'unsure'
      ? `The reviewer answered "I DON'T KNOW" on this reel: they did not understand the code well enough to judge it. Re-explain the SAME code in 1-3 new reels that come back a bit later in the queue. Go simpler and more concrete: smaller steps, plain words, show what the code did BEFORE and what it does NOW, add the UNCHANGED surrounding code (callers, callees, the data it receives) as kind "context" so the reviewer can judge it.`
      : `The reviewer SKIPPED this reel (it was not useful as presented). Prepare a FRESH TAKE on the same code: 1-3 new reels in the same spot of the queue.`;
  return `${task}
${langInstruction(lang, tone)}

The new reels must:
1. Cover the same changed lines as the skipped reel (every + / - line below must be in the refs of some new reel). Reels may overlap.
2. Look at it differently: another split, another angle (data flow, error path, callers/callees from the checkout, an invariant, a contract, a test gap) or add UNCHANGED surrounding code (kind "context") that explains it. Use Read/Grep on the checkout.
3. Several refs in one reel ONLY when directly related (calls, shared data/type, same change in two places); never mix independent code.
4. Be tight: each reel fits ONE screen, at most ~12 changed lines, refs 1-3 (max 14 lines in total). Do NOT copy code, only refs (file, side, line range). Side "R" = new-file numbering (add/ctx), "L" = old numbering (del).
5. "intro" = three one-sentence fields (what / why / watch, max 20 words each). "suggestions": 2-3 concrete suspicions (title max 10 words, detail one sentence).

${LAYOUT_HELP}

Skipped reel: "${old.title}"
Already skipped framings (do not repeat): ${skippedTitles.map((t) => `"${t}"`).join(', ')}

PR: ${pr.title}
${prMap ? `PR map: ${JSON.stringify(prMap)}\n` : ''}
Code of the skipped reel (<side><line><+/-/space> text):
${code}`;
}

function fileStats(files: FileDiff[]): string {
  return files
    .map((f) => {
      const add = f.hunks.reduce((a, h) => a + h.lines.filter((l) => l.kind === 'add').length, 0);
      const del = f.hunks.reduce((a, h) => a + h.lines.filter((l) => l.kind === 'del').length, 0);
      return `- ${f.file} (${f.status}${f.binary ? ', binary' : ''}, +${add}/-${del})`;
    })
    .join('\n');
}

/** Slajdy intro: czytanka z opisu PR w porcjach, bez kodu i bez oceniania — ma być szybko. */
export function introPrompt(pr: PrInfo, files: FileDiff[], lang?: UiLang, tone?: ReviewTone): string {
  return `Give a code reviewer a quick, pleasant read about this PR BEFORE they see any code — like a story told in short slides they swipe through. Use ONLY the PR title, description and file list below.
${langInstruction(lang, tone)}

Write between 3 and 9 slides; pick the number from how much the description has to say (tiny PR → 3, big multi-area PR → up to 9).
Each slide is ONE portion of context, in reading order: what the PR is about and why; then the main pieces of the change; notable decisions or trade-offs the description mentions; how it is tested or rolled out; what is out of scope.
Every slide has: style, emoji (one fitting emoji), headline (max 8 words, catchy but factual), body, optional highlight (1-3 words copied from body to emphasise). Pick the style that fits the content and VARY THEM — never the same style twice in a row, at least 3 different styles overall:
- "statement": body = 2-4 short sentences (max 60 words). The default for plain context.
- "quote": body = the key sentence(s) of the description, nearly verbatim. Use once at most.
- "list": points = 2-5 short points (max 12 words each) for the parts of the change; body = one caption sentence.
- "stat": stats = 1-3 numbers that the description really contains (value like "54", "30 days", label max 6 words); body = one caption sentence.
- "compare": before / after = one sentence each, how it was vs. how it is with this PR; body = one caption sentence.
- "flow": steps = 2-6 steps of a process or data flow the description explains, each { emoji, label max 5 words } — it is drawn as a diagram with arrows; body = one caption sentence.
- "question": headline = an open question the description raises; body = 1-2 sentences of context.
Plain words, no markdown.
Do NOT judge, review or list concerns — just serve the context on a plate. Never invent details that are not in the description or the file list; if the description is thin, say so plainly in one slide.

PR: ${pr.title}
Description:
${clip(pr.body || '(no description)', 6000)}

Files (${files.length}):
${clip(fileStats(files), 6000)}`;
}

/** ⚡ Faster: 3 proste, konkretne rolki z najważniejszych zmian. */
export function quickPrompt(pr: PrInfo, files: FileDiff[], lang?: UiLang, tone?: ReviewTone): string {
  const diff = clip(files.filter((f) => !f.binary).map((f) => renderPiece({ file: f, hunks: f.hunks })).join('\n\n'), 30_000);
  return `FAST MODE — the reviewer is waiting. Pick the 3 most important changes in this diff and make EXACTLY 3 simple, concrete reels (not abstract): what this code does and the one thing to check.
${langInstruction(lang, tone)}
- kind "hunk"; refs: 1-2 tight ranges per reel (max 14 lines in total); do NOT copy code.
- intro what / why / watch: one short sentence each. suggestions: 1-2 concrete suspicions (title max 10 words, detail one sentence).
- No layout.

${FORMAT_HELP}

PR: ${pr.title}
DIFF:
${diff}`;
}

/** Uproszczona paczka w trybie ⚡ Faster: bez narzędzi, bez układu, krótkie rolki. */
export function fastBatchPrompt(pr: PrInfo, batch: Piece[], lang?: UiLang, tone?: ReviewTone): string {
  return `FAST MODE — make simple, concrete review reels for this diff, quickly.
${langInstruction(lang, tone)}
- EVERY changed line (+ or -) below must be inside the refs of at least one reel; reels may overlap.
- One reel = one small thread, max ~12 changed lines; refs tight (1-2 refs, max 14 lines in total). Do NOT copy code.
- kind "hunk"; intro what / why / watch: one short sentence each; suggestions: 1-2 concrete suspicions (title max 10 words, detail one sentence).
- No layout.

${FORMAT_HELP}

PR: ${pr.title}
DIFF TO COVER:
${batch.map(renderPiece).join('\n\n')}`;
}

/** Generowanie dopracowanych, gotowych do wysłania lub wklejenia komentarzy PR na bazie zaznaczeń reviewera. */
export function draftCommentsPrompt(pr: PrInfo, seeds: CommentSeed[], foldedNotes: string[], lang?: UiLang): string {
  const items = seeds
    .map((s, i) => {
      const code = s.snippet?.length
        ? '\nCode around line:\n' +
          s.snippet.map((l) => `${l.no}${l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' '} ${l.text}`).join('\n')
        : '';
      return `${i + 1}. File: ${s.path} | Line: ${s.line} | Side: ${s.side}\nReviewer note: ${s.note}${code}`;
    })
    .join('\n\n');
  const general = foldedNotes.length ? `\nGeneral / out-of-diff notes:\n${foldedNotes.map((n) => `- ${n}`).join('\n')}` : '';
  return `You are turning a reviewer's selected flags and rough notes into polished, constructive GitHub Pull Request review comments ready to post via GitHub API or paste inline.
${langInstruction(lang)}

RULES:
1. Return one polished inline comment per input item below, preserving its EXACT path, line, and side.
2. Keep each comment concise, collaborative, and concrete (1-3 sentences). Explain the risk and a clear fix.
3. When a small, unambiguous single-line or few-line code fix is obvious from the snippet, include a GitHub \`\`\`suggestion\\n...\\n\`\`\` block.
4. Write a short, friendly overall review "summary" (2-4 sentences) incorporating any general/out-of-diff notes.
5. Do NOT invent new issues that the reviewer did not select.

PR: ${pr.title} (${pr.url})

Selected inline items:
${items || '(none)'}${general}`;
}
