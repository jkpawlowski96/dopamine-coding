import {
  formatReelCatalogForAi,
  formatStoryCatalogForAi,
  type FileDiff,
  type PrInfo,
  type PrMap,
  type Reel,
  type ReviewTone,
  type UiLang,
} from '@dr/shared';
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
  const langLine = `Language: write ALL generated text (titles, headlines, descriptions, widgets, notes, suggestions, link labels) in ${name}. Translate and explain the PR title, description, and code changes into natural ${name}, keeping code identifiers, symbols, and file paths untouched.`;
  if (tone === 'sarcastic') {
    return `${langLine}
TONE: SARCASTIC MODE. Write like a brutally witty, battle-scarred principal engineer doing sharp stand-up comedy about this diff. Be cheeky, dryly cynical, packed with vivid metaphors, punchy one-liners, and clever roasts dancing right on the spicy edge of office decency — always roasting the CODE, architecture, and bugs (never personal attacks or slurs). Every title, intro line, widget, context note, and suggestion must give the reader a tiny dopamine smirk just from reading it, while remaining 100% technically accurate, insightful, and dead-on about real bugs.`;
  }
  return `${langLine}
TONE: CORPORATE MODE. Crisp, polite, direct senior-engineer tone — factual, calm, and ready to share anywhere.`;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '\n…[obcięte]' : s);

const FORMAT_HELP = `Format diffu: każda linia to <strona><numer><znak> <tekst>.
  R12+ = dodana linia nr 12 w nowym pliku, R13  = kontekst, L7- = usunięta linia nr 7 w starym pliku.
Referencje (refs) wskazują zakres po numeracji: side "R" dla linii dodanych/kontekstu, side "L" dla usuniętych.
SEVERAL REFS IN ONE REEL ONLY WHEN THEY ARE DIRECTLY RELATED: one calls the other, they share a variable/field/type, or they are the same change in two places (before/after, producer/consumer). Never put independent code in one reel — make separate reels instead.`;

/**
 * Tani, deklaratywny selektor stylów rolek (10 wariantów) — AI NIE liczy współrzędnych siatki 12x8,
 * tylko wybiera `style` + wypełnia małe pole `widget` pasujące do zmiany. Układ składa aplikacja.
 */
const REEL_STYLE_HELP = `REEL STYLE CATALOG (pick the best "style" for each reel — vary styles across reels, avoid repeating the same style twice in a row; fill ONLY the matching "widget" fields for your chosen style; omit "layout" completely):
${formatReelCatalogForAi()}

OPTIONAL LIGHT EXTRAS (only when they genuinely help — no grid coordinates needed):
- "notes": 0-2 short context cards ({ title?, body max 22 words, tone: "info"|"warn"|"question", ref?: index into refs, line?: line number }) for hidden context NOT visible in the diff (e.g. caller expectation, invariant).
- "links": 0-4 arrows between refs ({ fromRef, fromLine?, toRef, toLine?, kind: "calls"|"data"|"depends"|"conflict"|"relates"|"tests", label? max 3 words }) when a reel has 2+ refs.`;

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
2. A reel must fit on ONE screen: at most ~12 changed lines in total, a single thread (one function, one branch, one decision). Prefer MANY SMALL reels over few big ones. Split large hunks by logical step.
3. refs must be tight: only the lines the reviewer must look at (1-3 refs, together max 14 lines). No whole functions, no surrounding boilerplate; context lines are added automatically.
4. "intro" has exactly three one-sentence fields (max 20 words each, plain words, no fluff): what = what this fragment is, why = why it is in the PR / what behaviour changes, watch = the single most important thing to check. Write as if the reviewer saw nothing else from the PR.
5. "suggestions": 2-3 CONCRETE suspicions of what may be wrong, each title max 10 words and detail ONE sentence. Verify with Read/Grep (callers, callees) before suggesting. Do not invent problems: if the code looks fine give 1 "info" point to verify. Severity: info < minor < major < blocker.
6. Do NOT copy code into the answer, only refs (file, side, line range).
7. Order: most important logic first, glue and config last. kind = "hunk" in this round.
8. Pick the best "style" + "widget" from the 10-style catalog below so each reel matches the exact nature of the change.

${REEL_STYLE_HELP}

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
- "decision": ocena decyzji, nie kodu 1:1 ("PR robi X zamiast Y — czy słusznie?"). Opisz stan faktyczny w intro; refs mogą być puste lub wskazywać kluczowe miejsca (idealnie pasuje styl "tradeoff" lub "blast_radius").

ZASADY:
1. Idź tam, gdzie reviewer zaznaczył "ŹLE" lub zostawił komentarze — szukaj tego samego problemu gdzie indziej i skutków ubocznych.
2. Nie powtarzaj tematów z istniejących rolek (lista niżej). Szukaj tego, co przeoczono: niezmienione miejsca, które powinny się zmienić, kontrakty, kolejność operacji, zachowanie przy błędach, kompatybilność wsteczna, migracje.
3. Użyj Read/Grep/Glob na checkoucie, żeby poprzeć sugestie faktami. Nie zmyślaj.
4. "intro": three one-sentence fields (what / why / watch, max 20 words each). "suggestions": 2-3 concrete suspicions, title max 10 words, detail one sentence.
5. Each reel must fit on ONE screen: refs tight (1-3 refs, max 14 lines in total). 6-14 reels, most important first. Do NOT copy code, only refs.

${REEL_STYLE_HELP}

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
      ? `The reviewer answered "I DON'T KNOW" on this reel: they did not understand the code well enough to judge it. Re-explain the SAME code in 1-3 new reels that come back a bit later in the queue. Go simpler and more concrete: smaller steps, plain words, show what the code did BEFORE and what it does NOW, add the UNCHANGED surrounding code (callers, callees, the data it receives) as kind "context" so the reviewer can judge it. Pick a clearer style (e.g. "before_after", "flow_trace", or "edge_cases").`
      : `The reviewer SKIPPED this reel (it was not useful as presented). Prepare a FRESH TAKE on the same code: 1-3 new reels in the same spot of the queue, using a DIFFERENT style than "${old.style ?? 'spotlight'}".`;
  return `${task}
${langInstruction(lang, tone)}

The new reels must:
1. Cover the same changed lines as the skipped reel (every + / - line below must be in the refs of some new reel). Reels may overlap.
2. Look at it differently: another split, another angle (data flow, error path, callers/callees from the checkout, an invariant, a contract, a test gap) or add UNCHANGED surrounding code (kind "context") that explains it. Use Read/Grep on the checkout.
3. Several refs in one reel ONLY when directly related (calls, shared data/type, same change in two places); never mix independent code.
4. Be tight: each reel fits ONE screen, at most ~12 changed lines, refs 1-3 (max 14 lines in total). Do NOT copy code, only refs (file, side, line range). Side "R" = new-file numbering (add/ctx), "L" = old numbering (del).
5. "intro" = three one-sentence fields (what / why / watch, max 20 words each). "suggestions": 2-3 concrete suspicions (title max 10 words, detail one sentence).

${REEL_STYLE_HELP}

Skipped reel: "${old.title}" (style: "${old.style ?? 'spotlight'}")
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

/** Slajdy intro: czytanka z opisu PR w porcjach (10 wariantów z katalogu), bez kodu i bez oceniania — szybko i tanio. */
export function introPrompt(pr: PrInfo, files: FileDiff[], lang?: UiLang, tone?: ReviewTone): string {
  return `Give a code reviewer a quick, engaging read about this PR BEFORE they see any code — like a story told in short slides they swipe through. Use ONLY the PR title, description and file list below.
${langInstruction(lang, tone)}

Write between 3 and 9 slides; pick the number from how much the description has to say (tiny PR → 3, big multi-area PR → up to 9).
Each slide is ONE portion of context, in reading order: what the PR is about and why; main pieces of the change; before/after or flow; notable trade-offs or risks; scope boundaries; rollout/test plan.
Every slide has: style, emoji (one fitting emoji), headline (max 8 words, catchy but factual), body, optional highlight (1-3 words copied from body).
VARY STYLES — never use the same style twice in a row, and use at least 3-5 different styles across the deck. Pick from the 10-slide catalog:
${formatStoryCatalogForAi()}

Plain words, no markdown.
Do NOT judge, review or invent details not in the description or file list; if the description is thin, say so plainly in one slide.

PR: ${pr.title}
Description:
${clip(pr.body || '(no description)', 6000)}

Files (${files.length}):
${clip(fileStats(files), 6000)}`;
}

/** ⚡ Faster: 3 proste, konkretne rolki z najważniejszych zmian (z szybkim wyborem stylu z katalogu). */
export function quickPrompt(pr: PrInfo, files: FileDiff[], lang?: UiLang, tone?: ReviewTone): string {
  const diff = clip(files.filter((f) => !f.binary).map((f) => renderPiece({ file: f, hunks: f.hunks })).join('\n\n'), 30_000);
  return `FAST MODE — the reviewer is waiting. Pick the 3 most important changes in this diff and make EXACTLY 3 simple, concrete reels (not abstract): what this code does and the one thing to check.
${langInstruction(lang, tone)}
- kind "hunk"; refs: 1-2 tight ranges per reel (max 14 lines in total); do NOT copy code.
- intro what / why / watch: one short sentence each. suggestions: 1-2 concrete suspicions (title max 10 words, detail one sentence).
- Pick a fitting "style" + concise "widget" from the catalog (omit "layout"):
${formatReelCatalogForAi()}

${FORMAT_HELP}

PR: ${pr.title}
DIFF:
${diff}`;
}

/** Uproszczona paczka w trybie ⚡ Faster: bez narzędzi, bez układu 12x8, szybki wybór stylu. */
export function fastBatchPrompt(pr: PrInfo, batch: Piece[], lang?: UiLang, tone?: ReviewTone): string {
  return `FAST MODE — make simple, concrete review reels for this diff, quickly.
${langInstruction(lang, tone)}
- EVERY changed line (+ or -) below must be inside the refs of at least one reel; reels may overlap.
- One reel = one small thread, max ~12 changed lines; refs tight (1-2 refs, max 14 lines in total). Do NOT copy code.
- kind "hunk"; intro what / why / watch: one short sentence each; suggestions: 1-2 concrete suspicions (title max 10 words, detail one sentence).
- Pick a fitting "style" + concise "widget" from the catalog (omit "layout"):
${formatReelCatalogForAi()}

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
