import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
  JiraBoardItem,
  JiraBoardItemsResponse,
  JiraBoardsResponse,
  JiraCliStatus,
  JiraIssueComment,
  JiraIssueDetail,
  JiraIssueItem,
  JiraIssueScope,
  JiraIssuesCounts,
  JiraIssuesResponse,
  JiraProjectItem,
  JiraProjectsResponse,
  JiraSprintItem,
  JiraStatusCategory,
  JiraUser,
} from '@dr/shared';

const execFileAsync = promisify(execFile);

const STATUS_CACHE_TTL_MS = 5 * 60_000;
const DATA_CACHE_TTL_MS = 5 * 60_000;
const CLI_TIMEOUT_MS = 25_000;
const CLI_MAX_BUFFER = 32 * 1024 * 1024;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

let statusCache: CacheEntry<JiraCliStatus> | null = null;
const projectsCache = new Map<string, CacheEntry<JiraProjectsResponse>>();
const issuesCache = new Map<string, CacheEntry<JiraIssuesResponse>>();
const boardsCache = new Map<string, CacheEntry<JiraBoardsResponse>>();
const boardItemsCache = new Map<string, CacheEntry<JiraBoardItemsResponse>>();
const issueDetailCache = new Map<string, CacheEntry<JiraIssueDetail>>();

interface RunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code?: number | string;
}

async function runAcli(args: string[]): Promise<RunResult> {
  try {
    const { stdout, stderr } = await execFileAsync('acli', args, {
      timeout: CLI_TIMEOUT_MS,
      maxBuffer: CLI_MAX_BUFFER,
      env: { ...process.env, NO_COLOR: '1' },
    });
    return { ok: true, stdout: stdout ?? '', stderr: stderr ?? '' };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; code?: number | string; message?: string };
    return {
      ok: false,
      stdout: typeof e.stdout === 'string' ? e.stdout : '',
      stderr: typeof e.stderr === 'string' ? e.stderr : e.message ?? String(err),
      code: e.code,
    };
  }
}

function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*m/g, '');
}

function isInternalAtlassianHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  return h.endsWith('.atl-paas.net') || h === 'api.atlassian.com' || h.endsWith('.atlassian.io');
}

function normalizeSite(raw?: string): { site?: string; siteUrl?: string } {
  if (!raw) return {};
  const cleaned = raw.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (!cleaned || !cleaned.includes('.') || isInternalAtlassianHost(cleaned)) return {};
  return { site: cleaned, siteUrl: `https://${cleaned}` };
}

function extractSiteFromUrl(url?: string): { site?: string; siteUrl?: string } {
  if (!url) return {};
  try {
    const u = new URL(url);
    return normalizeSite(u.host);
  } catch {
    return {};
  }
}

function parseJsonSafe<T = unknown>(raw: string): T | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Czasem CLI dokłada prefix/warning przed JSON-em — znajdź pierwszy '[' lub '{'
    const firstObj = trimmed.indexOf('{');
    const firstArr = trimmed.indexOf('[');
    const start =
      firstObj === -1 ? firstArr : firstArr === -1 ? firstObj : Math.min(firstObj, firstArr);
    if (start > 0) {
      try {
        return JSON.parse(trimmed.slice(start)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function parseAuthStatusOutput(raw: string): {
  authenticated: boolean;
  site?: string;
  siteUrl?: string;
  email?: string;
  authType?: string;
  error?: string;
} {
  const clean = stripAnsi(raw).trim();
  const lower = clean.toLowerCase();
  if (
    !clean ||
    lower.includes('unauthorized') ||
    lower.includes('not authenticated') ||
    lower.includes('not logged in') ||
    lower.includes('no active account') ||
    lower.includes('✗ error:') ||
    lower.startsWith('error:')
  ) {
    return {
      authenticated: false,
      error: clean || 'Not authenticated with Jira CLI',
    };
  }

  let siteMatch = clean.match(/(?:site|domain|host|url)\s*[:=]\s*(https?:\/\/[^\s]+|[a-z0-9.-]+\.atlassian\.net|[a-z0-9.-]+\.[a-z]{2,})/i)?.[1];
  if (!siteMatch) {
    siteMatch = clean.match(/([a-z0-9-]+(?:\.[a-z0-9-]+)*\.atlassian\.net)/i)?.[1];
  }
  const email = clean.match(/(?:email|user|account)\s*[:=]\s*([^\s,]+@[^\s,]+)/i)?.[1]
    ?? clean.match(/([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i)?.[1];
  const authType = clean.match(/(?:auth\s*type|authentication|method)\s*[:=]\s*([^\n\r]+)/i)?.[1]?.trim();

  const { site, siteUrl } = normalizeSite(siteMatch);
  return {
    authenticated: true,
    site,
    siteUrl,
    email,
    authType,
  };
}

export async function getJiraStatus(refresh = false): Promise<JiraCliStatus> {
  if (!refresh && statusCache && statusCache.expiresAt > Date.now()) {
    return statusCache.value;
  }

  const checkedAt = new Date().toISOString();
  const verRes = await runAcli(['--version']);
  if (!verRes.ok && (verRes.code === 'ENOENT' || /enoent|not found/i.test(verRes.stderr))) {
    const res: JiraCliStatus = {
      installed: false,
      authenticated: false,
      platform: process.platform,
      error: 'acli binary not found in PATH',
      checkedAt,
    };
    statusCache = { value: res, expiresAt: Date.now() + STATUS_CACHE_TTL_MS };
    return res;
  }

  const verRaw = stripAnsi(verRes.stdout || verRes.stderr).trim();
  const version = verRaw.match(/(\d+\.\d+\.\d+[^\s]*)/)?.[1] ?? (verRaw.split('\n')[0] || undefined);

  const authRes = await runAcli(['jira', 'auth', 'status']);
  const combined = `${authRes.stdout}\n${authRes.stderr}`.trim();
  const parsed = parseAuthStatusOutput(combined);

  const res: JiraCliStatus = {
    installed: true,
    version,
    authenticated: authRes.ok && parsed.authenticated,
    site: parsed.site,
    siteUrl: parsed.siteUrl,
    email: parsed.email,
    authType: parsed.authType,
    platform: process.platform,
    rawStatus: stripAnsi(combined).slice(0, 1200) || undefined,
    error: authRes.ok && parsed.authenticated ? undefined : parsed.error ?? (stripAnsi(combined) || 'Jira auth check failed'),
    checkedAt,
  };

  statusCache = { value: res, expiresAt: Date.now() + STATUS_CACHE_TTL_MS };
  return res;
}

function classifyStatusCategory(catKey?: string, statusName?: string): JiraStatusCategory {
  const k = (catKey ?? '').toLowerCase().trim();
  if (k === 'done') return 'done';
  if (k === 'indeterminate' || k === 'in_progress' || k === 'in progress') return 'in_progress';
  if (k === 'new' || k === 'todo' || k === 'to do') return 'todo';

  const s = (statusName ?? '').toLowerCase().trim();
  if (!s) return 'unknown';
  if (/(done|closed|resolved|completed|released|cancelled|canceled|won't do|wont do|rejected)/.test(s)) return 'done';
  if (/(progress|review|testing|qa|verify|deploy|staging|blocked|active|doing|dev)/.test(s)) return 'in_progress';
  if (/(to do|todo|open|backlog|new|selected|ready|triage|intake)/.test(s)) return 'todo';
  return 'unknown';
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function asString(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

function parseUser(raw: unknown): JiraUser | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const name = raw.trim();
    return name ? { displayName: name } : null;
  }
  const obj = asRecord(raw);
  if (!obj) return null;
  const displayName =
    asString(obj.displayName) ?? asString(obj.name) ?? asString(obj.emailAddress) ?? asString(obj.accountId);
  if (!displayName) return null;
  const avatars = asRecord(obj.avatarUrls);
  const avatarUrl =
    asString(avatars?.['32x32']) ?? asString(avatars?.['48x48']) ?? asString(avatars?.['24x24']) ?? asString(obj.avatarUrl);
  return {
    displayName,
    email: asString(obj.emailAddress) ?? asString(obj.email),
    avatarUrl,
  };
}

/** Konwersja Atlassian Document Format (ADF) lub czystego tekstu na czytelny tekst. */
export function adfToText(node: unknown, depth = 0): string {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) {
    return node.map((child) => adfToText(child, depth)).filter(Boolean).join('\n');
  }
  const obj = asRecord(node);
  if (!obj) return '';

  const type = asString(obj.type) ?? '';
  if (type === 'text') {
    return typeof obj.text === 'string' ? obj.text : '';
  }
  if (type === 'hardBreak') return '\n';
  if (type === 'mention') {
    const attrs = asRecord(obj.attrs);
    return asString(attrs?.text) ?? '@user';
  }
  if (type === 'inlineCard' || type === 'blockCard') {
    const attrs = asRecord(obj.attrs);
    return asString(attrs?.url) ?? '';
  }
  if (type === 'emoji') {
    const attrs = asRecord(obj.attrs);
    return asString(attrs?.text) ?? asString(attrs?.shortName) ?? '';
  }

  const content = Array.isArray(obj.content) ? obj.content : [];
  if (type === 'paragraph') {
    return content.map((c) => adfToText(c, depth)).join('');
  }
  if (type === 'heading') {
    const attrs = asRecord(obj.attrs);
    const level = typeof attrs?.level === 'number' ? Math.min(Math.max(attrs.level, 1), 6) : 3;
    const text = content.map((c) => adfToText(c, depth)).join('').trim();
    return text ? `${'#'.repeat(level)} ${text}` : '';
  }
  if (type === 'codeBlock') {
    const attrs = asRecord(obj.attrs);
    const lang = asString(attrs?.language) ?? '';
    const code = content.map((c) => adfToText(c, depth)).join('');
    return `\`\`\`${lang}\n${code}\n\`\`\``;
  }
  if (type === 'bulletList') {
    return content
      .map((item) => {
        const inner = adfToText(item, depth + 1).trim();
        return inner ? `${'  '.repeat(depth)}- ${inner}` : '';
      })
      .filter(Boolean)
      .join('\n');
  }
  if (type === 'orderedList') {
    return content
      .map((item, idx) => {
        const inner = adfToText(item, depth + 1).trim();
        return inner ? `${'  '.repeat(depth)}${idx + 1}. ${inner}` : '';
      })
      .filter(Boolean)
      .join('\n');
  }
  if (type === 'listItem') {
    return content.map((c) => adfToText(c, depth)).filter(Boolean).join('\n');
  }
  if (type === 'blockquote') {
    const inner = content.map((c) => adfToText(c, depth)).filter(Boolean).join('\n');
    return inner
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');
  }
  if (type === 'rule') return '---';

  return content.map((c) => adfToText(c, depth)).filter(Boolean).join('\n\n');
}

function normalizeIssue(raw: unknown, fallbackSiteUrl?: string): JiraIssueItem | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const fields = asRecord(obj.fields) ?? obj;

  const key = asString(obj.key) ?? asString(fields.key);
  if (!key) return null;

  const summary = asString(fields.summary) ?? asString(obj.summary) ?? '(No summary)';

  const statusObj = asRecord(fields.status) ?? asRecord(obj.status);
  const statusName = asString(statusObj?.name) ?? asString(fields.status) ?? asString(obj.status) ?? 'Unknown';
  const statusCatObj = asRecord(statusObj?.statusCategory);
  const statusCategory = classifyStatusCategory(
    asString(statusCatObj?.key) ?? asString(statusCatObj?.name),
    statusName,
  );

  const priorityObj = asRecord(fields.priority) ?? asRecord(obj.priority);
  const priority = asString(priorityObj?.name) ?? asString(fields.priority) ?? asString(obj.priority) ?? 'Medium';

  const typeObj = asRecord(fields.issuetype) ?? asRecord(fields.issueType) ?? asRecord(obj.issuetype);
  const issueType = asString(typeObj?.name) ?? asString(fields.issuetype) ?? asString(obj.type) ?? 'Task';

  const projectObj = asRecord(fields.project) ?? asRecord(obj.project);
  const projectKey = asString(projectObj?.key) ?? key.split('-')[0] ?? 'JIRA';
  const projectName = asString(projectObj?.name);

  const parentObj = asRecord(fields.parent);
  const parentFields = asRecord(parentObj?.fields);
  const parentKey = asString(parentObj?.key);
  const parentSummary = asString(parentFields?.summary);

  const labelsRaw = Array.isArray(fields.labels) ? fields.labels : Array.isArray(obj.labels) ? obj.labels : [];
  const labels = labelsRaw.filter((l): l is string => typeof l === 'string' && l.trim().length > 0);

  const selfUrl = asString(obj.self);
  const derivedSite = fallbackSiteUrl ?? extractSiteFromUrl(selfUrl).siteUrl;
  const rawDirectUrl = asString(obj.url);
  const safeDirectUrl =
    rawDirectUrl && !isInternalAtlassianHost(extractSiteFromUrl(rawDirectUrl).site ?? '') && !rawDirectUrl.includes('atl-paas.net')
      ? rawDirectUrl
      : undefined;
  const directUrl = safeDirectUrl ?? (derivedSite ? `${derivedSite}/browse/${encodeURIComponent(key)}` : '');

  return {
    key,
    summary,
    status: statusName,
    statusCategory,
    priority,
    issueType,
    projectKey,
    projectName,
    assignee: parseUser(fields.assignee ?? obj.assignee),
    reporter: parseUser(fields.reporter ?? obj.reporter),
    labels,
    parentKey,
    parentSummary,
    createdAt: asString(fields.created) ?? asString(obj.created),
    updatedAt: asString(fields.updated) ?? asString(obj.updated),
    url: directUrl,
  };
}

function extractArray(parsed: unknown, keys: string[]): unknown[] {
  if (Array.isArray(parsed)) return parsed;
  const obj = asRecord(parsed);
  if (!obj) return [];
  for (const k of keys) {
    if (Array.isArray(obj[k])) return obj[k] as unknown[];
  }
  return [];
}

function computeCounts(items: JiraIssueItem[]): JiraIssuesCounts {
  let todo = 0;
  let inProgress = 0;
  let done = 0;
  let highPriority = 0;
  for (const item of items) {
    if (item.statusCategory === 'todo') todo++;
    else if (item.statusCategory === 'in_progress') inProgress++;
    else if (item.statusCategory === 'done') done++;
    if (/^(highest|high|critical|blocker|p0|p1)$/i.test(item.priority.trim())) highPriority++;
  }
  return { total: items.length, todo, inProgress, done, highPriority };
}

function collectMeta(items: JiraIssueItem[]): { projects: string[]; statuses: string[] } {
  const projects = new Set<string>();
  const statuses = new Set<string>();
  for (const item of items) {
    if (item.projectKey) projects.add(item.projectKey);
    if (item.status) statuses.add(item.status);
  }
  return {
    projects: [...projects].sort(),
    statuses: [...statuses],
  };
}

export function buildScopeJql(scope: JiraIssueScope, customJql?: string, project?: string): string {
  const projClause = project && /^[A-Z0-9_]+$/i.test(project.trim()) ? `project = "${project.trim().toUpperCase()}" AND ` : '';
  if (scope === 'custom' && customJql?.trim()) {
    return customJql.trim();
  }
  if (scope === 'assigned') {
    return `${projClause}assignee = currentUser() AND issuetype != Epic ORDER BY updated DESC`;
  }
  if (scope === 'space_all') {
    return `${projClause}statusCategory != Done AND issuetype != Epic ORDER BY updated DESC`;
  }
  if (scope === 'reported') {
    return `${projClause}reporter = currentUser() AND issuetype != Epic ORDER BY updated DESC`;
  }
  if (scope === 'recent') {
    return `${projClause}updated >= -14d AND issuetype != Epic ORDER BY updated DESC`;
  }
  if (scope === 'epics') {
    return `${projClause}issuetype = Epic ORDER BY updated DESC`;
  }
  if (scope === 'backlog') {
    return `${projClause}statusCategory != Done AND sprint is EMPTY AND issuetype != Epic ORDER BY priority DESC, updated DESC`;
  }
  // Domyślnie: aktywne (nie-Done) zadania (bez Epików) przypisane do mnie
  return `${projClause}assignee = currentUser() AND statusCategory != Done AND issuetype != Epic ORDER BY updated DESC`;
}

export async function fetchJiraIssues(opts: {
  scope?: JiraIssueScope;
  jql?: string;
  project?: string;
  limit?: number;
  refresh?: boolean;
}): Promise<JiraIssuesResponse> {
  const scope: JiraIssueScope = opts.scope ?? 'open';
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 150);
  const jql = buildScopeJql(scope, opts.jql, opts.project);
  const cacheKey = `${scope}|${jql}|${limit}`;

  if (!opts.refresh) {
    const cached = issuesCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
  }

  const status = await getJiraStatus(false);
  if (!status.installed) {
    throw new Error('Atlassian CLI (acli) is not installed.');
  }
  if (!status.authenticated) {
    throw new Error(status.error || 'Not authenticated with Jira CLI. Run: acli jira auth login --web');
  }

  let activeJql = jql;
  let res = await runAcli(['jira', 'workitem', 'search', '--jql', activeJql, '--limit', String(limit), '--json']);
  let parsed = parseJsonSafe(res.stdout);
  // Jeśli instancja/projekt nie używa pola `sprint`, dla backlogu schodzimy bezpiecznie do statusCategory = "To Do"
  if (!res.ok && !parsed && scope === 'backlog') {
    const projClause = opts.project && /^[A-Z0-9_]+$/i.test(opts.project.trim()) ? `project = "${opts.project.trim().toUpperCase()}" AND ` : '';
    activeJql = `${projClause}statusCategory = "To Do" AND issuetype != Epic ORDER BY priority DESC, updated DESC`;
    res = await runAcli(['jira', 'workitem', 'search', '--jql', activeJql, '--limit', String(limit), '--json']);
    parsed = parseJsonSafe(res.stdout);
  }
  const combinedErr = stripAnsi(res.stderr || res.stdout).trim();

  if (!res.ok && !parsed) {
    throw new Error(combinedErr || 'Failed to search Jira work items via acli');
  }

  const rawItems = extractArray(parsed, ['issues', 'values', 'workitems', 'items']);
  const items: JiraIssueItem[] = [];
  let inferredSiteUrl = status.siteUrl;
  let inferredSite = status.site;

  for (const raw of rawItems) {
    const normalized = normalizeIssue(raw, inferredSiteUrl);
    if (!normalized) continue;
    if (!inferredSiteUrl && normalized.url) {
      const derived = extractSiteFromUrl(normalized.url);
      inferredSiteUrl = derived.siteUrl;
      inferredSite = derived.site;
    }
    items.push(normalized);
  }

  const { projects, statuses } = collectMeta(items);
  const out: JiraIssuesResponse = {
    scope,
    jql: activeJql,
    site: inferredSite,
    siteUrl: inferredSiteUrl,
    items,
    counts: computeCounts(items),
    projects,
    statuses,
    fetchedAt: new Date().toISOString(),
  };

  issuesCache.set(cacheKey, { value: out, expiresAt: Date.now() + DATA_CACHE_TTL_MS });
  return out;
}

function normalizeProject(raw: unknown, fallbackSiteUrl?: string): JiraProjectItem | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const key = asString(obj.key);
  if (!key) return null;
  const name = asString(obj.name) ?? key;
  const avatars = asRecord(obj.avatarUrls);
  const avatarUrl = asString(avatars?.['32x32']) ?? asString(avatars?.['48x48']) ?? asString(avatars?.['24x24']);
  const selfUrl = asString(obj.self);
  const siteUrl = fallbackSiteUrl ?? extractSiteFromUrl(selfUrl).siteUrl;
  return {
    id: asString(obj.id) ?? (typeof obj.id === 'number' ? String(obj.id) : undefined),
    key: key.toUpperCase(),
    name,
    projectTypeKey: asString(obj.projectTypeKey),
    avatarUrl,
    url: siteUrl ? `${siteUrl}/jira/software/c/projects/${encodeURIComponent(key.toUpperCase())}/boards` : '',
  };
}

function parseJsonAll(raw: string): unknown[] {
  const single = parseJsonSafe(raw);
  if (single !== null) return [single];
  // Obsługa strumieniowanego NDJSON z flagą --paginate
  const out: unknown[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const item = parseJsonSafe(trimmed);
    if (item !== null) out.push(item);
  }
  return out;
}

export async function fetchJiraProjects(refresh = false): Promise<JiraProjectsResponse> {
  const cacheKey = 'all';
  if (!refresh) {
    const cached = projectsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
  }

  const status = await getJiraStatus(false);
  if (!status.installed) throw new Error('Atlassian CLI (acli) is not installed.');
  if (!status.authenticated) throw new Error(status.error || 'Not authenticated with Jira CLI.');

  // Pobieramy jednocześnie ostatnio używane (--recent) ORAZ wszystkie strony (--paginate)
  const [recentRes, allRes] = await Promise.all([
    runAcli(['jira', 'project', 'list', '--recent', '--json']),
    runAcli(['jira', 'project', 'list', '--paginate', '--json']),
  ]);

  const seen = new Set<string>();
  const recentProjects: JiraProjectItem[] = [];
  const otherProjects: JiraProjectItem[] = [];

  for (const chunk of parseJsonAll(recentRes.stdout)) {
    for (const item of extractArray(chunk, ['values', 'projects', 'items'])) {
      const norm = normalizeProject(item, status.siteUrl);
      if (!norm || seen.has(norm.key)) continue;
      seen.add(norm.key);
      recentProjects.push(norm);
    }
  }

  for (const chunk of parseJsonAll(allRes.stdout)) {
    for (const item of extractArray(chunk, ['values', 'projects', 'items'])) {
      const norm = normalizeProject(item, status.siteUrl);
      if (!norm || seen.has(norm.key)) continue;
      seen.add(norm.key);
      otherProjects.push(norm);
    }
  }

  if (recentProjects.length === 0 && otherProjects.length === 0 && !allRes.ok) {
    throw new Error(stripAnsi(allRes.stderr || allRes.stdout).trim() || 'Failed to list Jira spaces/projects via acli');
  }

  otherProjects.sort((a, b) => a.name.localeCompare(b.name));
  // Ostatnio oglądane Spaces zawsze na górze listy, reszta alfabetycznie
  const projects = [...recentProjects, ...otherProjects];

  const out: JiraProjectsResponse = {
    site: status.site,
    siteUrl: status.siteUrl,
    projects,
    fetchedAt: new Date().toISOString(),
  };
  projectsCache.set(cacheKey, { value: out, expiresAt: Date.now() + DATA_CACHE_TTL_MS });
  return out;
}

function normalizeBoard(raw: unknown, fallbackSiteUrl?: string): JiraBoardItem | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const id = typeof obj.id === 'number' ? obj.id : Number(obj.id);
  if (!Number.isFinite(id) || id <= 0) return null;

  const name = asString(obj.name) ?? `Board #${id}`;
  const type = (asString(obj.type) ?? 'kanban').toLowerCase();
  const loc = asRecord(obj.location);
  const projectKey = asString(loc?.projectKey) ?? asString(obj.projectKey);
  const projectName = asString(loc?.projectName) ?? asString(loc?.displayName) ?? asString(obj.projectName);

  const selfUrl = asString(obj.self);
  const siteUrl = fallbackSiteUrl ?? extractSiteFromUrl(selfUrl).siteUrl;

  let url = '';
  if (siteUrl) {
    url = projectKey
      ? `${siteUrl}/jira/software/c/projects/${encodeURIComponent(projectKey)}/boards/${id}`
      : `${siteUrl}/secure/RapidBoard.jspa?rapidView=${id}`;
  }

  return { id, name, type, projectKey, projectName, url };
}

function parseBoardUrlOrId(input: string): { id: number; projectKey?: string } | null {
  const s = input.trim();
  if (/^\d{1,9}$/.test(s)) {
    return { id: Number(s) };
  }
  const mProj = s.match(/\/projects\/([A-Z0-9_]+)\/boards\/(\d+)/i);
  if (mProj) {
    return { id: Number(mProj[2]), projectKey: mProj[1].toUpperCase() };
  }
  const mRapid = s.match(/[?&]rapidView=(\d+)/i) ?? s.match(/\/boards\/(\d+)/i);
  if (mRapid) {
    return { id: Number(mRapid[1]) };
  }
  return null;
}

export async function fetchJiraBoards(opts: {
  name?: string;
  project?: string;
  projects?: string[];
  type?: string;
  refresh?: boolean;
}): Promise<JiraBoardsResponse> {
  const userProjects = (opts.projects ?? [])
    .map((p) => p.trim().toUpperCase())
    .filter((p) => /^[A-Z][A-Z0-9_]{0,19}$/.test(p))
    .slice(0, 6);
  const cacheKey = `${opts.name ?? ''}|${opts.project ?? ''}|${userProjects.join(',')}|${opts.type ?? ''}`;
  if (!opts.refresh) {
    const cached = boardsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
  }

  const status = await getJiraStatus(false);
  if (!status.installed) throw new Error('Atlassian CLI (acli) is not installed.');
  if (!status.authenticated) throw new Error(status.error || 'Not authenticated with Jira CLI.');

  const typeFilter =
    opts.type?.trim() && ['scrum', 'kanban', 'simple'].includes(opts.type.trim().toLowerCase())
      ? opts.type.trim().toLowerCase()
      : undefined;

  const runBoardSearch = async (extra: string[], limit = 100): Promise<JiraBoardItem[]> => {
    const args = ['jira', 'board', 'search', '--limit', String(limit), '--order-by', 'name', '--json', ...extra];
    if (typeFilter) args.push('--type', typeFilter);
    const res = await runAcli(args);
    const parsed = parseJsonSafe(res.stdout);
    if (!parsed) return [];
    return extractArray(parsed, ['values', 'boards', 'items'])
      .map((b) => normalizeBoard(b, status.siteUrl))
      .filter((b): b is JiraBoardItem => b !== null);
  };

  const merged: JiraBoardItem[] = [];
  const seen = new Set<number>();
  const pushUnique = (list: JiraBoardItem[]) => {
    for (const b of list) {
      if (seen.has(b.id)) continue;
      seen.add(b.id);
      merged.push(b);
    }
  };

  const q = opts.name?.trim() ?? '';
  if (q) {
    // 1. Obsługa wklejonego URL boardu lub samego numeru ID (np. .../projects/TEAM/boards/42 lub 42)
    const direct = parseBoardUrlOrId(q);
    if (direct && direct.id > 0) {
      const viewRes = await runAcli(['jira', 'board', 'view', '--id', String(direct.id), '--json']);
      const viewParsed = parseJsonSafe(viewRes.stdout);
      const viewed = normalizeBoard(viewParsed, status.siteUrl);
      if (viewed) {
        if (!viewed.projectKey && direct.projectKey) {
          viewed.projectKey = direct.projectKey;
          if (status.siteUrl) {
            viewed.url = `${status.siteUrl}/jira/software/c/projects/${encodeURIComponent(direct.projectKey)}/boards/${viewed.id}`;
          }
        }
        pushUnique([viewed]);
      } else {
        // Jeśli board view nie zwróciło szczegółów, pozwól mimo to otworzyć board po ID
        pushUnique([
          {
            id: direct.id,
            name: direct.projectKey ? `${direct.projectKey} · Board #${direct.id}` : `Board #${direct.id}`,
            type: 'kanban',
            projectKey: direct.projectKey,
            url: status.siteUrl
              ? direct.projectKey
                ? `${status.siteUrl}/jira/software/c/projects/${encodeURIComponent(direct.projectKey)}/boards/${direct.id}`
                : `${status.siteUrl}/secure/RapidBoard.jspa?rapidView=${direct.id}`
              : '',
          },
        ]);
      }
    } else {
      // 2. Wyszukiwanie jednocześnie po nazwie (z opcjonalnym zawężeniem do --project aktywnego Space)
      const projArgs = opts.project?.trim() ? ['--project', opts.project.trim().toUpperCase()] : [];
      const searches: Promise<JiraBoardItem[]>[] = [runBoardSearch([...projArgs, '--name', q], 50)];
      if (!opts.project?.trim() && /^[A-Z][A-Z0-9_]{1,15}$/i.test(q)) {
        searches.unshift(runBoardSearch(['--project', q.toUpperCase()], 50));
      }
      const results = await Promise.all(searches);
      for (const list of results) pushUnique(list);
    }
  } else if (opts.project?.trim()) {
    pushUnique(await runBoardSearch(['--project', opts.project.trim().toUpperCase()], 100));
  } else {
    // 3. Domyślna lista: najpierw boardy z projektów użytkownika (np. PAY), potem ogólna lista org (do 250)
    const projectSearches = userProjects.map((p) => runBoardSearch(['--project', p], 50));
    const [projLists, allList] = await Promise.all([
      Promise.all(projectSearches),
      runBoardSearch([], 250),
    ]);
    for (const list of projLists) pushUnique(list);
    pushUnique(allList);
  }

  const out: JiraBoardsResponse = {
    site: status.site,
    siteUrl: status.siteUrl,
    boards: merged,
    fetchedAt: new Date().toISOString(),
  };

  boardsCache.set(cacheKey, { value: out, expiresAt: Date.now() + DATA_CACHE_TTL_MS });
  return out;
}

function normalizeSprint(raw: unknown): JiraSprintItem | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const id = typeof obj.id === 'number' ? obj.id : Number(obj.id);
  if (!Number.isFinite(id) || id <= 0) return null;
  return {
    id,
    name: asString(obj.name) ?? `Sprint #${id}`,
    state: (asString(obj.state) ?? 'active').toLowerCase(),
    startDate: asString(obj.startDate),
    endDate: asString(obj.endDate),
    goal: asString(obj.goal),
  };
}

export async function fetchJiraBoardItems(opts: {
  boardId: number;
  sprintId?: number;
  projectKey?: string;
  boardName?: string;
  boardType?: string;
  refresh?: boolean;
}): Promise<JiraBoardItemsResponse> {
  const cacheKey = `${opts.boardId}|${opts.sprintId ?? ''}|${opts.projectKey ?? ''}`;
  if (!opts.refresh) {
    const cached = boardItemsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
  }

  const status = await getJiraStatus(false);
  if (!status.installed) throw new Error('Atlassian CLI (acli) is not installed.');
  if (!status.authenticated) throw new Error(status.error || 'Not authenticated with Jira CLI.');

  // Pobierz szczegóły boardu (jeśli brakuje projectKey lub nazwy)
  let board: JiraBoardItem = {
    id: opts.boardId,
    name: opts.boardName || `Board #${opts.boardId}`,
    type: opts.boardType || 'kanban',
    projectKey: opts.projectKey,
    url: status.siteUrl
      ? opts.projectKey
        ? `${status.siteUrl}/jira/software/c/projects/${encodeURIComponent(opts.projectKey)}/boards/${opts.boardId}`
        : `${status.siteUrl}/secure/RapidBoard.jspa?rapidView=${opts.boardId}`
      : '',
  };

  if (!board.projectKey || !opts.boardName) {
    const viewRes = await runAcli(['jira', 'board', 'view', '--id', String(opts.boardId), '--json']);
    const viewParsed = parseJsonSafe(viewRes.stdout);
    const viewed = normalizeBoard(viewParsed, status.siteUrl);
    if (viewed) board = viewed;
  }

  if (!board.projectKey) {
    const projRes = await runAcli(['jira', 'board', 'list-projects', '--id', String(opts.boardId), '--json']);
    const projParsed = parseJsonSafe(projRes.stdout);
    const projList = extractArray(projParsed, ['values', 'projects', 'items']);
    const firstProj = asRecord(projList[0]);
    const pk = asString(firstProj?.key);
    if (pk) {
      board = {
        ...board,
        projectKey: pk,
        projectName: asString(firstProj?.name) ?? board.projectName,
        url: status.siteUrl ? `${status.siteUrl}/jira/software/c/projects/${encodeURIComponent(pk)}/boards/${board.id}` : board.url,
      };
    }
  }

  // Pobierz sprinty osobno (Jira zwraca closed od najstarszych, więc --limit 30 ucinało najnowsze!)
  let sprints: JiraSprintItem[] = [];
  if (board.type !== 'kanban') {
    const [activeRes, closedRes, futureRes] = await Promise.all([
      runAcli(['jira', 'board', 'list-sprints', '--id', String(opts.boardId), '--state', 'active', '--json']),
      runAcli(['jira', 'board', 'list-sprints', '--id', String(opts.boardId), '--state', 'closed', '--paginate', '--json']),
      runAcli(['jira', 'board', 'list-sprints', '--id', String(opts.boardId), '--state', 'future', '--limit', '10', '--json']),
    ]);

    const collectSprints = (raw: string): JiraSprintItem[] => {
      const list: JiraSprintItem[] = [];
      for (const chunk of parseJsonAll(raw)) {
        for (const item of extractArray(chunk, ['values', 'sprints', 'items'])) {
          const norm = normalizeSprint(item);
          if (norm) list.push(norm);
        }
      }
      return list;
    };

    const byNewest = (a: JiraSprintItem, b: JiraSprintItem) => {
      const aTime = a.endDate
        ? new Date(a.endDate).getTime()
        : a.startDate
          ? new Date(a.startDate).getTime()
          : 0;
      const bTime = b.endDate
        ? new Date(b.endDate).getTime()
        : b.startDate
          ? new Date(b.startDate).getTime()
          : 0;
      if (bTime !== aTime) return bTime - aTime;
      return b.id - a.id;
    };

    const seenIds = new Set<number>();
    const dedup = (arr: JiraSprintItem[]) =>
      arr.filter((s) => {
        if (seenIds.has(s.id)) return false;
        seenIds.add(s.id);
        return true;
      });

    const activeList = dedup(collectSprints(activeRes.stdout).sort(byNewest));
    const closedList = dedup(collectSprints(closedRes.stdout).sort(byNewest)).slice(0, 25);
    const futureList = dedup(collectSprints(futureRes.stdout).sort((a, b) => a.id - b.id)).slice(0, 5);

    sprints = [...activeList, ...closedList, ...futureList];
  }

  const selectedSprint =
    (opts.sprintId ? sprints.find((s) => s.id === opts.sprintId) : undefined) ??
    sprints.find((s) => s.state === 'active') ??
    sprints[0];

  let items: JiraIssueItem[] = [];
  let source: 'sprint' | 'project_jql' = 'project_jql';
  let jql: string | undefined;

  if (selectedSprint) {
    source = 'sprint';
    const wiRes = await runAcli([
      'jira',
      'sprint',
      'list-workitems',
      '--board',
      String(opts.boardId),
      '--sprint',
      String(selectedSprint.id),
      '--limit',
      '30',
      '--json',
    ]);
    const wiParsed = parseJsonSafe(wiRes.stdout);
    if (wiParsed) {
      items = extractArray(wiParsed, ['issues', 'values', 'workitems', 'items'])
        .map((r) => normalizeIssue(r, status.siteUrl))
        .filter((x): x is JiraIssueItem => x !== null);
    }
  }

  if (source === 'project_jql' || (!selectedSprint && items.length === 0)) {
    source = 'project_jql';
    jql = board.projectKey
      ? `project = "${board.projectKey}" AND statusCategory != Done ORDER BY updated DESC`
      : 'assignee = currentUser() ORDER BY updated DESC';
    const wiRes = await runAcli(['jira', 'workitem', 'search', '--jql', jql, '--limit', '30', '--json']);
    const wiParsed = parseJsonSafe(wiRes.stdout);
    if (!wiRes.ok && !wiParsed) {
      throw new Error(stripAnsi(wiRes.stderr || wiRes.stdout).trim() || 'Failed to load board work items');
    }
    items = extractArray(wiParsed, ['issues', 'values', 'workitems', 'items'])
      .map((r) => normalizeIssue(r, status.siteUrl))
      .filter((x): x is JiraIssueItem => x !== null);
  }

  const { statuses } = collectMeta(items);
  const out: JiraBoardItemsResponse = {
    board,
    sprints,
    selectedSprintId: selectedSprint?.id,
    source,
    jql,
    items,
    counts: computeCounts(items),
    statuses,
    fetchedAt: new Date().toISOString(),
  };

  boardItemsCache.set(cacheKey, { value: out, expiresAt: Date.now() + DATA_CACHE_TTL_MS });
  return out;
}

export async function fetchJiraIssueDetail(key: string, refresh = false): Promise<JiraIssueDetail> {
  const normalizedKey = key.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(normalizedKey)) {
    throw new Error('Invalid Jira issue key (expected format like PROJ-123)');
  }

  if (!refresh) {
    const cached = issueDetailCache.get(normalizedKey);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
  }

  const status = await getJiraStatus(false);
  if (!status.installed) throw new Error('Atlassian CLI (acli) is not installed.');
  if (!status.authenticated) throw new Error(status.error || 'Not authenticated with Jira CLI.');

  let res = await runAcli(['jira', 'workitem', 'view', normalizedKey, '--fields', '*navigable', '--json']);
  let parsed = parseJsonSafe(res.stdout);
  if (!res.ok && !parsed) {
    // Fallback na domyślne pola acli, jeśli wersja CLI nie akceptuje *navigable
    res = await runAcli(['jira', 'workitem', 'view', normalizedKey, '--json']);
    parsed = parseJsonSafe(res.stdout);
  }
  if (!res.ok && !parsed) {
    throw new Error(stripAnsi(res.stderr || res.stdout).trim() || `Failed to load Jira issue ${normalizedKey}`);
  }

  const base = normalizeIssue(parsed, status.siteUrl);
  if (!base) {
    throw new Error(`Could not parse Jira issue ${normalizedKey}`);
  }

  const obj = asRecord(parsed);
  const f = asRecord(obj?.fields) ?? obj ?? {};
  const description = adfToText(f.description).trim();

  const commentContainer = asRecord(f.comment);
  const rawComments = Array.isArray(commentContainer?.comments)
    ? commentContainer.comments
    : Array.isArray(f.comments)
      ? f.comments
      : [];

  const comments: JiraIssueComment[] = rawComments
    .map((c): JiraIssueComment | null => {
      const cObj = asRecord(c);
      if (!cObj) return null;
      const author = parseUser(cObj.author);
      const body = adfToText(cObj.body).trim();
      if (!body) return null;
      return {
        id: asString(cObj.id),
        author: author?.displayName ?? 'Unknown',
        avatarUrl: author?.avatarUrl,
        body,
        createdAt: asString(cObj.created),
      };
    })
    .filter((c): c is JiraIssueComment => c !== null)
    .slice(-15);

  const detail: JiraIssueDetail = {
    ...base,
    description,
    comments,
    fetchedAt: new Date().toISOString(),
  };

  issueDetailCache.set(normalizedKey, { value: detail, expiresAt: Date.now() + DATA_CACHE_TTL_MS });
  return detail;
}
