import { Fragment, type ReactNode } from 'react';

const SAFE_URL_RE = /^(?:https?:\/\/|mailto:)/i;

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function getAttr(attrs: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = attrs.match(re);
  const val = m?.[1] ?? m?.[2] ?? m?.[3];
  return val ? decodeHtmlEntities(val.trim()) : undefined;
}

/**
 * Normalizuje surowy HTML typowy dla komentarzy i botów GitHuba do bezpiecznych konstrukcji
 * Markdown/tokenów, nie ruszając przy tym bloków kodu (```...```) ani kodu inline (`...`).
 */
export function normalizeGitHubHtml(input: string): string {
  const codeStore: string[] = [];
  const stash = (raw: string) => {
    const id = codeStore.length;
    codeStore.push(raw);
    return `\uE000CODE${id}\uE001`;
  };

  // 1. Zabezpiecz fenced code blocks (```) oraz HTML <pre><code>...</code></pre> przed zmianami
  let text = input.replace(/\r\n/g, '\n');
  text = text.replace(/```[\s\S]*?```/g, (m) => stash(m));
  text = text.replace(/<pre\b[^>]*>\s*(?:<code\b[^>]*>)?([\s\S]*?)(?:<\/code>)?\s*<\/pre>/gi, (_m, inner) => {
    const decoded = decodeHtmlEntities(String(inner));
    return `\n\n${stash(`\`\`\`\n${decoded.replace(/^\n+|\n+$/g, '')}\n\`\`\``)}\n\n`;
  });
  // Zabezpiecz inline backticks (`...`)
  text = text.replace(/`[^`\n]+`/g, (m) => stash(m));

  // 2. Usuń komentarze HTML (<!-- ... -->) oraz tagi <style>/<script>/<svg>/<source>
  text = text.replace(/<!--[\s\S]*?-->/g, '');
  text = text.replace(/<(?:style|script|svg)\b[^>]*>[\s\S]*?<\/(?:style|script|svg)>/gi, '');
  text = text.replace(/<source\b[^>]*\/?>/gi, '');

  // 3. Zachowaj <details> i <table> do dedykowanego parsera blokowego, ale znormalizuj prosty HTML w środku i na zewnątrz:
  // Obrazki <img ...> -> Markdown ![alt](src) (jeśli URL jest bezpieczny)
  text = text.replace(/<img\b([^>]*?)\/?>/gi, (_m, attrs) => {
    const src = getAttr(attrs, 'src');
    const alt = getAttr(attrs, 'alt') ?? '';
    if (!src || !SAFE_URL_RE.test(src)) return alt;
    return `![${alt.replace(/[\[\]]/g, '')}](${src})`;
  });

  // Linki <a href="...">inner</a> -> [inner](href)
  text = text.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_m, attrs, inner) => {
    const href = getAttr(attrs, 'href');
    const label = String(inner)
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!href || !SAFE_URL_RE.test(href)) return label;
    return `[${label || href}](${href})`;
  });

  // Inline formatting HTML
  text = text.replace(/<(?:b|strong)\b[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi, (_m, inner) => {
    const c = String(inner).trim();
    return c ? `**${c}**` : '';
  });
  text = text.replace(/<(?:i|em)\b[^>]*>([\s\S]*?)<\/(?:i|em)>/gi, (_m, inner) => {
    const c = String(inner).trim();
    return c ? `*${c}*` : '';
  });
  text = text.replace(/<(?:s|del|strike)\b[^>]*>([\s\S]*?)<\/(?:s|del|strike)>/gi, (_m, inner) => {
    const c = String(inner).trim();
    return c ? `~~${c}~~` : '';
  });
  text = text.replace(/<(?:code|kbd|tt)\b[^>]*>([\s\S]*?)<\/(?:code|kbd|tt)>/gi, (_m, inner) => {
    const c = decodeHtmlEntities(String(inner)).replace(/`/g, "'").trim();
    return c ? stash(`\`${c}\``) : '';
  });

  // Nagłówki HTML <h1>..<h6>
  text = text.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, lvl, inner) => {
    const hashes = '#'.repeat(Math.min(4, Number(lvl)));
    return `\n\n${hashes} ${String(inner).replace(/\s+/g, ' ').trim()}\n\n`;
  });

  // Cytaty i linie poziome
  text = text.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner) => {
    const lines = String(inner)
      .trim()
      .split('\n')
      .map((l) => `> ${l.trim()}`);
    return `\n\n${lines.join('\n')}\n\n`;
  });
  text = text.replace(/<hr\b[^>]*\/?>/gi, '\n\n---\n\n');

  // Listy HTML <ul>/<ol>/<li> (poza <table>, choć w komórkach też działają czytelnie jako punkty)
  text = text.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner) => `\n- ${String(inner).replace(/\s+/g, ' ').trim()}`);
  text = text.replace(/<\/?(?:ul|ol)\b[^>]*>/gi, '\n');

  // <br> i tagi kontenerowe poza <details>/<summary>/<table>/<thead>/<tbody>/<tr>/<th>/<td>
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/?(?:p|div|section|article|header|footer|main|aside|center|picture|figure|figcaption)\b[^>]*>/gi, '\n\n');
  text = text.replace(/<\/?(?:span|font|small|sub|sup|mark|ins|u|abbr|time|label|input)\b[^>]*>/gi, '');
  // Usuń wszelkie inne nieznane tagi HTML spoza dozwolonych struktur (<details>/<summary>/<table>/...)
  text = text.replace(/<\/?(?!(?:details|summary|table|thead|tbody|tfoot|tr|th|td)\b)[a-z][a-z0-9:-]*(?:\s+[^>]*)?\/?>/gi, '');

  // Przywróć zabezpieczone bloki kodu i inline code
  text = text.replace(/\uE000CODE(\d+)\uE001/g, (_m, idx) => codeStore[Number(idx)] ?? '');

  // Dekoduj pozostałe encje HTML (poza zablokowanymi blokami — bezpieczne w React, bo React sam escapuje tekst!)
  text = decodeHtmlEntities(text);

  return text;
}

/** Bezpieczny parser inline Markdown: `code`, [![img](src)](href), ![img](url), [link](url), **bold**, *italic*, ~~del~~, auto-linki. */
function renderInline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re =
    /(`[^`]+`)|(\[!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)\]\((https?:\/\/[^\s)]+)\))|(!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\))|(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))|(\*\*([^*]+)\*\*)|(\*([^*]+)\*)|(~~([^~]+)~~)|(https?:\/\/[^\s<>)]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) {
      out.push(<code key={k++}>{m[1].slice(1, -1)}</code>);
    } else if (m[2]) {
      out.push(
        <a key={k++} href={m[5]} target="_blank" rel="noopener noreferrer" className="prp-md-img-link">
          <img
            src={m[4]}
            alt={m[3] || ''}
            className="prp-md-img"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        </a>,
      );
    } else if (m[6]) {
      out.push(
        <img
          key={k++}
          src={m[8]}
          alt={m[7] || ''}
          className="prp-md-img"
          loading="lazy"
          referrerPolicy="no-referrer"
        />,
      );
    } else if (m[9]) {
      out.push(
        <a key={k++} href={m[11]} target="_blank" rel="noopener noreferrer">
          {renderInline(m[10])}
        </a>,
      );
    } else if (m[12]) {
      out.push(<strong key={k++}>{renderInline(m[13])}</strong>);
    } else if (m[14]) {
      out.push(<em key={k++}>{renderInline(m[15])}</em>);
    } else if (m[16]) {
      out.push(<del key={k++}>{renderInline(m[17])}</del>);
    } else if (m[18]) {
      out.push(
        <a key={k++} href={m[18]} target="_blank" rel="noopener noreferrer">
          {m[18]}
        </a>,
      );
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function parseHtmlTable(tableHtml: string): { headers: string[]; rows: string[][] } {
  const headers: string[] = [];
  const rows: string[][] = [];
  const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;
  while ((trMatch = trRe.exec(tableHtml)) !== null) {
    const rowHtml = trMatch[1];
    const ths: string[] = [];
    const tds: string[] = [];
    const cellRe = /<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowHtml)) !== null) {
      const clean = cellMatch[2]
        .replace(/<\/?[a-z][^>]*>/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (cellMatch[1].toLowerCase() === 'th') ths.push(clean);
      else tds.push(clean);
    }
    if (ths.length > 0 && headers.length === 0) {
      headers.push(...ths);
    } else if (tds.length > 0) {
      rows.push(tds);
    } else if (ths.length > 0) {
      rows.push(ths);
    }
  }
  return { headers, rows };
}

function isPipeTableSep(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = trimmed.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  return cells.length >= 1 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function splitPipeRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());
}

/** Renderuje znormalizowane bloki Markdown + <details> + <table> + GFM pipe tables bez niebezpiecznego HTML. */
function renderBlocks(normalized: string, keyPrefix = 'b'): ReactNode[] {
  // Najpierw wydziel top-level bloki <details>...</details> i <table>...</table>
  const segments: ({ type: 'md'; text: string } | { type: 'details'; summary: string; body: string; open: boolean } | { type: 'table'; html: string })[] = [];

  const tokenRe = /(<details\b[^>]*>[\s\S]*?<\/details>)|(<table\b[^>]*>[\s\S]*?<\/table>)/gi;
  let lastIdx = 0;
  let tm: RegExpExecArray | null;
  while ((tm = tokenRe.exec(normalized)) !== null) {
    if (tm.index > lastIdx) {
      segments.push({ type: 'md', text: normalized.slice(lastIdx, tm.index) });
    }
    if (tm[1]) {
      const full = tm[1];
      const openAttr = /^<details\b[^>]*\bopen\b/i.test(full);
      const inner = full.replace(/^<details\b[^>]*>/i, '').replace(/<\/details>$/i, '');
      const sumMatch = inner.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
      const summary = sumMatch
        ? sumMatch[1].replace(/<\/?[a-z][^>]*>/gi, '').replace(/\s+/g, ' ').trim()
        : 'Details';
      const body = sumMatch ? inner.replace(sumMatch[0], '').trim() : inner.trim();
      segments.push({ type: 'details', summary, body, open: openAttr });
    } else if (tm[2]) {
      segments.push({ type: 'table', html: tm[2] });
    }
    lastIdx = tokenRe.lastIndex;
  }
  if (lastIdx < normalized.length) {
    segments.push({ type: 'md', text: normalized.slice(lastIdx) });
  }

  const nodes: ReactNode[] = [];
  let seq = 0;

  for (const seg of segments) {
    if (seg.type === 'details') {
      nodes.push(
        <details key={`${keyPrefix}-det-${seq++}`} className="prp-md-details" open={seg.open}>
          <summary>{renderInline(seg.summary)}</summary>
          <div className="prp-md-details-body">{renderBlocks(seg.body, `${keyPrefix}-d${seq}`)}</div>
        </details>,
      );
      continue;
    }

    if (seg.type === 'table') {
      const { headers, rows } = parseHtmlTable(seg.html);
      if (headers.length > 0 || rows.length > 0) {
        nodes.push(
          <div key={`${keyPrefix}-htbl-${seq++}`} className="prp-md-table-wrap">
            <table className="prp-md-table">
              {headers.length > 0 && (
                <thead>
                  <tr>
                    {headers.map((h, ci) => (
                      <th key={ci}>{renderInline(h)}</th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {rows.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((cell, ci) => (
                      <td key={ci}>{renderInline(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
      }
      continue;
    }

    // Usuń osierocone niedomknięte tagi HTML (np. pojedynczy </details> lub <summary>) przed parsowaniem linii
    const cleanText = seg.text.replace(/<\/?(?:details|summary|table|thead|tbody|tfoot|tr|th|td|colgroup|col)\b[^>]*>/gi, '');
    const lines = cleanText.split('\n');
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (line.trim().startsWith('```')) {
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        nodes.push(
          <pre key={`${keyPrefix}-${seq++}`} className="prp-md-code">
            <code>{codeLines.join('\n')}</code>
          </pre>,
        );
        continue;
      }

      if (!line.trim()) {
        i++;
        continue;
      }

      // GFM pipe table
      if (line.includes('|') && i + 1 < lines.length && isPipeTableSep(lines[i + 1])) {
        const headers = splitPipeRow(line);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].trim().includes('|') && !lines[i].trim().startsWith('```')) {
          rows.push(splitPipeRow(lines[i]));
          i++;
        }
        nodes.push(
          <div key={`${keyPrefix}-${seq++}`} className="prp-md-table-wrap">
            <table className="prp-md-table">
              <thead>
                <tr>
                  {headers.map((h, ci) => (
                    <th key={ci}>{renderInline(h)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((cell, ci) => (
                      <td key={ci}>{renderInline(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
        continue;
      }

      const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        const lvl = hMatch[1].length;
        const Tag = (lvl === 1 ? 'h3' : lvl === 2 ? 'h4' : 'h5') as 'h3' | 'h4' | 'h5';
        nodes.push(
          <Tag key={`${keyPrefix}-${seq++}`} className={`prp-md-h prp-md-h${lvl}`}>
            {renderInline(hMatch[2].trim())}
          </Tag>,
        );
        i++;
        continue;
      }

      if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
        nodes.push(<hr key={`${keyPrefix}-${seq++}`} className="prp-md-hr" />);
        i++;
        continue;
      }

      if (line.trim().startsWith('>')) {
        const qLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          qLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        nodes.push(
          <blockquote key={`${keyPrefix}-${seq++}`} className="prp-md-quote">
            {qLines.map((ql, idx) => (
              <Fragment key={idx}>
                {idx > 0 && <br />}
                {renderInline(ql)}
              </Fragment>
            ))}
          </blockquote>,
        );
        continue;
      }

      if (/^\s*[-*+]\s+/.test(line)) {
        const items: { checked?: boolean; text: string }[] = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          const raw = lines[i].replace(/^\s*[-*+]\s+/, '');
          const chk = raw.match(/^\[(x|X| )\]\s+(.*)$/);
          if (chk) items.push({ checked: chk[1].toLowerCase() === 'x', text: chk[2] });
          else items.push({ text: raw });
          i++;
        }
        nodes.push(
          <ul key={`${keyPrefix}-${seq++}`} className="prp-md-list">
            {items.map((it, idx) => (
              <li key={idx} className={it.checked !== undefined ? 'is-task' : undefined}>
                {it.checked !== undefined && (
                  <span className={`prp-task-box ${it.checked ? 'done' : ''}`} aria-hidden>
                    {it.checked ? '✓' : ''}
                  </span>
                )}
                <span>{renderInline(it.text)}</span>
              </li>
            ))}
          </ul>,
        );
        continue;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
          i++;
        }
        nodes.push(
          <ol key={`${keyPrefix}-${seq++}`} className="prp-md-list ordered">
            {items.map((it, idx) => (
              <li key={idx}>{renderInline(it)}</li>
            ))}
          </ol>,
        );
        continue;
      }

      const pLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !lines[i].trim().startsWith('```') &&
        !lines[i].trim().startsWith('>') &&
        !/^#{1,4}\s+/.test(lines[i]) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i]) &&
        !(lines[i].includes('|') && i + 1 < lines.length && isPipeTableSep(lines[i + 1]))
      ) {
        pLines.push(lines[i]);
        i++;
      }
      nodes.push(
        <p key={`${keyPrefix}-${seq++}`} className="prp-md-p">
          {pLines.map((pl, idx) => (
            <Fragment key={idx}>
              {idx > 0 && <br />}
              {renderInline(pl)}
            </Fragment>
          ))}
        </p>,
      );
    }
  }

  return nodes;
}

export function GithubMarkdown({ content, emptyText }: { content: string; emptyText?: string }) {
  const normalized = normalizeGitHubHtml(content);
  if (!normalized.trim()) {
    return emptyText ? <p className="prp-empty-muted">{emptyText}</p> : null;
  }
  return <div className="prp-md">{renderBlocks(normalized)}</div>;
}
