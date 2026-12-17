import {
  formatReelCatalogForAi,
  formatStoryCatalogForAi,
  type FileDiff,
  type IntroFeedbackItem,
  type PrInfo,
  type PrMap,
  type Reel,
  type ReviewTone,
  type RewriteCommentRequest,
  type UiLang,
} from '@dr/shared';
import { dcEnv } from '../env.js';
import { INTRO_CAPS } from '../intro.js';
import { renderHunk, renderPiece, type Piece } from '../render.js';
import type { CommentSeed, DecisionNote } from './types.js';

const LANG_NAMES: Record<UiLang, string> = {
  en: 'English',
  pl: 'Polish',
  es: 'Spanish',
};

export function resolveLangName(lang?: UiLang): string {
  if (lang && LANG_NAMES[lang]) return LANG_NAMES[lang];
  const env = dcEnv('LANG')?.trim();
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

function introFeedbackHint(feedback?: IntroFeedbackItem[]): string {
  if (!feedback?.length) return '';
  const complicated = [...new Set(feedback.filter((f) => f.status === 'complicated').map((f) => f.headline))];
  const clear = [...new Set(feedback.filter((f) => f.status === 'clear').map((f) => f.headline))];
  const lines: string[] = [];
  if (complicated.length) {
    lines.push(`Topics the reviewer flagged as COMPLICATED during intro (explain extra clearly & concretely): ${complicated.map((x) => `"${x}"`).join(', ')}`);
  }
  if (clear.length) {
    lines.push(`Topics the reviewer already marked CLEAR (keep brief, no need to over-explain): ${clear.map((x) => `"${x}"`).join(', ')}`);
  }
  return lines.length ? `\n${lines.join('\n')}\n` : '';
}

export function batchPrompt(
  pr: PrInfo,
  prMap: PrMap | undefined,
  batch: Piece[],
  lang?: UiLang,
  tone?: ReviewTone,
  introFeedback?: IntroFeedbackItem[],
): string {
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
${prMap ? `\nMapa PR:\n${JSON.stringify(prMap)}\n` : ''}${introFeedbackHint(introFeedback)}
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

/** Slajdy intro: czytanka z opisu PR w porcjach (10 wariantów z katalogu), AI samo dobiera optymalną liczbę 2–6 na start. */
export function introPrompt(pr: PrInfo, files: FileDiff[], lang?: UiLang, tone?: ReviewTone): string {
  return `Give a code reviewer a quick, engaging read about this PR BEFORE they see any code — like a story told in short slides they swipe through. Use ONLY the PR title, description and file list below.
${langInstruction(lang, tone)}

SLIDE COUNT (you decide — set "suggestedCount" to match):
Write between ${INTRO_CAPS.INITIAL_MIN} and ${INTRO_CAPS.INITIAL_MAX} initial slides — keep the opening deck crisp and digestible!
- Tiny/simple PR → 2-3 slides.
- Medium PR → 4 slides.
- Large/multi-area PR → 5-6 slides.
(The reviewer can tap "Explain better" on any slide or "Explain more" at the end if they want deeper slides — so prioritize clarity over dumping everything upfront.)

Each slide is ONE portion of context, in reading order: what the PR is about and why; main pieces of the change; before/after or flow; notable trade-offs, risks, or scope boundaries; rollout/test plan.
Every slide has: style, emoji (one fitting emoji), headline (max 8 words, catchy but factual), body, optional highlight (1-3 words copied from body).
VARY STYLES — never use the same style twice in a row, and use at least 3 different styles across the deck. Pick from the 10-slide catalog:
${formatStoryCatalogForAi()}

Plain words, no markdown.
Do NOT judge, review or invent details not in the description or file list; if the description is thin, say so plainly in one slide.

PR: ${pr.title}
Description:
${clip(pr.body || '(no description)', 6000)}

Files (${files.length}):
${clip(fileStats(files), 6000)}`;
}

/** Explain better: 1–3 slajdy pogłębiające konkretny slajd, który reviewer oznaczył jako bardziej skomplikowany. */
export function expandIntroSlidePrompt(
  pr: PrInfo,
  files: FileDiff[],
  target: Reel,
  existingHeadlines: string[],
  maxSlides: number,
  prMap?: PrMap,
  feedback?: IntroFeedbackItem[],
  lang?: UiLang,
  tone?: ReviewTone,
): string {
  const cap = Math.max(INTRO_CAPS.EXPLAIN_BETTER_MIN, Math.min(INTRO_CAPS.EXPLAIN_BETTER_MAX, maxSlides));
  const diffSample = clip(
    files
      .filter((f) => !f.binary)
      .map((f) => renderPiece({ file: f, hunks: f.hunks }))
      .join('\n\n'),
    24_000,
  );
  return `The reviewer tapped "EXPLAIN BETTER" on a specific intro slide because that area felt MORE COMPLICATED and needs a clearer, deeper explanation before they look at the diff.
${langInstruction(lang, tone)}

SLIDE COUNT (you decide based on how complex this topic is — set "suggestedCount" to match):
Generate between ${INTRO_CAPS.EXPLAIN_BETTER_MIN} and ${cap} focused follow-up slide${cap === 1 ? '' : 's'} that break down THIS EXACT TOPIC step by step, using plain language and concrete facts from the PR description, PR map, and diff below.
- Simple clarification → 1 slide.
- Multi-step mechanism or interaction → 2-3 slides.

Target slide that felt complicated:
- Style: ${target.story?.style ?? 'statement'}
- Headline: ${target.story?.headline ?? target.title}
- Body: ${target.story?.body ?? target.intro.what}

Already shown slides (DO NOT repeat them):
${existingHeadlines.map((h) => `- ${h}`).join('\n') || '(none)'}
${introFeedbackHint(feedback)}
Pick the clearest styles from the 10-slide catalog (prefer concrete visual formats like "flow", "compare", "list", "risks", "scope", or "timeline" — vary styles, avoid repeating the target slide's style):
${formatStoryCatalogForAi()}

Plain words, no markdown. Do NOT invent facts not grounded in the PR description or diff.

PR: ${pr.title}
Description:
${clip(pr.body || '(no description)', 4000)}
${prMap ? `\nPR map:\n${JSON.stringify(prMap)}\n` : ''}
Files (${files.length}):
${clip(fileStats(files), 4000)}

Diff excerpt (for concrete factual grounding):
${diffSample}`;
}

/** Explain more: 2–4 kolejne slajdy na końcu intro — nowe obszary + priorytet dla tematów oznaczonych jako skomplikowane. */
export function moreIntroSlidesPrompt(
  pr: PrInfo,
  files: FileDiff[],
  existingHeadlines: string[],
  maxSlides: number,
  prMap?: PrMap,
  feedback?: IntroFeedbackItem[],
  lang?: UiLang,
  tone?: ReviewTone,
): string {
  const cap = Math.max(1, Math.min(INTRO_CAPS.EXPLAIN_MORE_MAX, maxSlides));
  const min = Math.min(INTRO_CAPS.EXPLAIN_MORE_MIN, cap);
  const diffSample = clip(
    files
      .filter((f) => !f.binary)
      .map((f) => renderPiece({ file: f, hunks: f.hunks }))
      .join('\n\n'),
    28_000,
  );
  return `The reviewer finished the current intro slides and tapped "EXPLAIN MORE" because they want deeper context before diving into the code review.
${langInstruction(lang, tone)}

SLIDE COUNT (you decide — set "suggestedCount" to match):
Generate between ${min} and ${cap} NEW context slides covering important aspects of the PR that have NOT been explained yet (how key modules interact, edge-case behavior, rollout/risks, design trade-offs, scope boundaries, or how the diff actually achieves the goal).
- Prioritize areas related to topics flagged as COMPLICATED (if any).
- Skip topics the reviewer already marked CLEAR.
- NEVER repeat existing slides below.

Existing slides (DO NOT repeat):
${existingHeadlines.map((h) => `- ${h}`).join('\n') || '(none)'}
${introFeedbackHint(feedback)}
VARY STYLES — never the same style twice in a row. Pick from the 10-slide catalog:
${formatStoryCatalogForAi()}

Plain words, no markdown. Ground every fact in the PR description, PR map, or diff below.

PR: ${pr.title}
Description:
${clip(pr.body || '(no description)', 4000)}
${prMap ? `\nPR map:\n${JSON.stringify(prMap)}\n` : ''}
Files (${files.length}):
${clip(fileStats(files), 4000)}

Diff excerpt:
${diffSample}`;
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
  return `You are a senior staff engineer synthesizing a reviewer's rough notes, intuition, and flagged items into crisp, publication-ready GitHub Pull Request review comments.
${langInstruction(lang)}

CRITICAL RULES:
1. NEVER copy the reviewer's rough notes or shorthand verbatim! Treat every human note strictly as INSPIRATION & INTENT: understand what bothered the reviewer, inspect the code snippet around that line, and craft an original, clear, constructive technical comment explaining the concrete impact and recommended fix.
2. Return one polished inline comment per input item below, preserving its EXACT path, line, and side.
3. Keep each comment concise, collaborative, and grounded in the actual code (1–3 sentences). When a small, unambiguous code fix is clear from the snippet, include a GitHub \`\`\`suggestion\\n...\\n\`\`\` block.
4. Preserve any explicit \`@username\` mentions from the reviewer's notes, while rewriting the surrounding prose into professional, actionable feedback.
5. Write a crisp, helpful overall review "summary" (3–5 sentences or short structured bullet highlights) reflecting the key risks and takeaways from the reviewer's notes.
6. Write strictly as a human senior engineer reviewing on GitHub — NEVER mention any review tool, app, chapters, stages, "Blueprint", "Sabotage", "Early Exit", "reels", or internal workflow metadata.
7. Stay grounded in the reviewer's selected areas — do not invent unrelated nitpicks.

PR: ${pr.title} (${pr.url})

Reviewer inspiration & flagged items (DO NOT copy raw phrasing verbatim — synthesize into polished code review comments):
${items || '(none)'}${general}`;
}

/** Przebudowuje pojedynczy komentarz inline lub wiadomość przewodnią review (odświeżenie albo wg własnego promptu). */
export function rewriteCommentPrompt(pr: PrInfo, req: RewriteCommentRequest, lang?: UiLang, tone?: ReviewTone): string {
  const effectiveLang = req.lang ?? lang;
  const userInstruction = req.userPrompt?.trim()
    ? `\nReviewer's explicit instruction (FOLLOW THIS CLOSELY):\n${req.userPrompt.trim()}\n`
    : '\nNo extra instruction was given — produce a fresh, noticeably sharper, clearer, ready-to-post version.\n';

  if (req.kind === 'overall') {
    const items = (req.inlineItems ?? [])
      .map((c, i) => `${i + 1}. ${c.path}:${c.line}${c.severity ? ` (${c.severity})` : ''} — ${c.body.replace(/\s+/g, ' ').slice(0, 220)}`)
      .join('\n');
    return `You are rewriting the overall GitHub Pull Request review lead comment ("body") for a senior code review.
${langInstruction(effectiveLang, tone)}
${userInstruction}
RULES:
1. Make it read like a clear, human, senior engineer's top-level PR review message (not robotic boilerplate).
2. Reflect the intended review verdict (${req.recommendedEvent ?? 'COMMENT'}) clearly and naturally.
3. Summarize the core takeaway + up to 3–5 concise bullet points for the most important issues (if any), and keep it scannable in Markdown.
4. Preserve any @mentions from the reviewer's draft or prompt.
5. Write strictly as a human engineer on GitHub — NEVER mention any review tool, chapters, stages, "Blueprint", "Sabotage", "Early Exit", or internal metadata.
6. Do NOT invent issues that aren't in the draft or inline list.

PR: ${pr.title} (${pr.url})
Current overall draft:
${req.currentBody || '(empty)'}

Inline comments attached to this review:
${items || '(none)'}`;
  }

  const rangeLabel = req.startLine && req.line && req.startLine < req.line ? `L${req.startLine}–L${req.line}` : `L${req.line ?? '?'}`;
  const codeBlock = req.snippet?.length
    ? `\nCode snippet around ${req.path ?? 'file'} ${rangeLabel}:\n` +
      req.snippet.map((l) => `${l.no}${l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' '} ${l.text}`).join('\n')
    : '';

  return `You are rewriting ONE inline GitHub Pull Request review comment so it is crystal-clear, actionable, and ready to post.
${langInstruction(effectiveLang, tone)}
${userInstruction}
RULES:
1. Return ONLY the rewritten Markdown comment body in the JSON "body" field.
2. Keep it concise, specific, and collaborative (1–4 sentences). Include a GitHub \`\`\`suggestion\\n...\\n\`\`\` block if a concrete code fix is helpful and unambiguous.
3. Preserve any @mentions from the current comment or reviewer's instruction.
4. Stay strictly grounded in the snippet and reviewer's intent — do not invent unrelated issues.

PR: ${pr.title} (${pr.url})
Location: ${req.path ?? '(general)'} ${rangeLabel} (${req.side ?? 'RIGHT'})${codeBlock}

Current comment draft:
${req.currentBody}`;
}

/**
 * Generates high-level layered review cards BEFORE raw code review:
 *  - Blueprint (system design map, architectural trade-off duel, blast radius / request filmstrip)
 *  - Sabotage / Break It! (red-team attack / edge-case / concurrency / missing validation cards)
 * Each card carries hidden `sourceRefs` (exact diff file+line anchors) so the UI can support
 * "Flip for proof" and "Early Exit → per-line GitHub comments".
 */
export function stageDecksPrompt(
  pr: PrInfo,
  files: FileDiff[],
  prMap: PrMap | undefined,
  lang?: UiLang,
  tone?: ReviewTone,
): string {
  const diffPreview = files
    .slice(0, 12)
    .map((f) => {
      const sampleLines = f.hunks
        .flatMap((h) => h.lines)
        .filter((l) => l.kind !== 'ctx')
        .slice(0, 22)
        .map((l) => `  ${l.side}:${l.no} ${l.kind === 'add' ? '+' : '-'} ${l.text}`)
        .join('\n');
      return `FILE ${f.file} (${f.status})\n${sampleLines}`;
    })
    .join('\n\n');

  const mapText = prMap
    ? `\nPR MAP:\nSummary: ${prMap.summary}\nModules: ${prMap.modules.map((m) => `${m.name} (${m.files.join(', ')}) — ${m.role}`).join('; ')}\nDecisions: ${prMap.designDecisions.join('; ')}\nDependencies: ${prMap.dependencies.map((d) => `${d.from} -> ${d.to} (${d.note})`).join('; ')}\n`
    : '';

  return `You are designing a fun, high-signal, layered dopamine code review deck BEFORE the reviewer reads raw code diffs.
${langInstruction(lang, tone)}

GOAL:
Generate 5–6 punchy visual stage cards split into TWO acts:
1. "blueprint" (3 cards — full high-level abstraction of the PR from responsibilities to runtime dynamics, NO raw code walls!):
   - Card 1 MUST use style "blueprint": static System Design diagram (3–6 nodes across client/api/logic/storage/shared with edges) answering "who is responsible for what and where does this PR plug in?".
   - Card 2 MUST use style "filmstrip": live Runtime Scenario / Dynamics (3–5 frames showing an end-to-end user action or request flowing through the system step-by-step: actor, action, state/side-effect, and any subtle bottleneck or gap).
   - Card 3 should use style "duel" (architectural trade-off 1v1: what author chose vs realistic alternative) OR "blast_radius" (concentric impact rings).
2. "sabotage" (2–3 cards): Red-team / Break It! cards where the reviewer puts on a hacker / chaos-monkey hat.
   - Use style "exploit" (concrete bad input / race condition / missing guard -> target -> impact) or "filmstrip" (highlighting a "boom" UX/error gap).
   - ONLY report real, concrete issues actually visible in the diff below (security, validation, race conditions, error handling, state bugs).

CRITICAL ANCHORING RULES:
- Every card MUST include 1–3 exact "sourceRefs" ({ file, line, side: "R"|"L", reason }) pointing to REAL changed lines from the diff below. These power "Flip for proof" and "Early Exit → per-line GitHub comments".
- Include 1–2 concrete "suggestions" with exact anchors on sabotage cards (and optional design suggestions on blueprint cards).
- Set "componentLabel" on each card (short module/component name, e.g. "ReviewBookmarkStore", "Bookmark API Routes", "BookmarkPill UI") so later Code Verdict reels can anchor back to approved components.

PR: #${pr.number} ${pr.title}
Description:
${(pr.body || '(none)').slice(0, 1800)}
${mapText}
DIFF EXCERPT (with exact side:line numbers):
${diffPreview}`;
}
