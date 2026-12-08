import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GitHubMentionUser, GitHubMentionsResponse } from '@dr/shared';
import { dcEnv } from './env.js';

const execFileAsync = promisify(execFile);

const CACHE_TTL_MS = 5 * 60_000;
const cache = new Map<string, { expiresAt: number; data: GitHubMentionsResponse }>();

const FAKE_USERS: GitHubMentionUser[] = [
  { login: 'jkpawlowski96', name: 'Jakub Pawłowski', role: 'author' },
  { login: 'anna-k', name: 'Anna Kowalska', role: 'reviewer' },
  { login: 'marek-dev', name: 'Marek Nowak', role: 'reviewer' },
  { login: 'kasia-fe', name: 'Kasia Zielińska', role: 'participant' },
  { login: 'tomasz-sec', name: 'Tomasz Wiśniewski', role: 'collaborator' },
  { login: 'ola-ui', name: 'Ola Kamińska', role: 'collaborator' },
  { login: 'piotr-sre', name: 'Piotr Wójcik', role: 'collaborator' },
];

const ROLE_WEIGHT: Record<NonNullable<GitHubMentionUser['role']>, number> = {
  author: 0,
  reviewer: 1,
  participant: 2,
  collaborator: 3,
};

function mergeUser(map: Map<string, GitHubMentionUser>, raw: { login?: string | null; name?: string | null; avatarUrl?: string | null }, role: GitHubMentionUser['role']): void {
  const login = raw?.login?.trim();
  if (!login || login.endsWith('[bot]') || login.includes('dependabot')) return;
  const key = login.toLowerCase();
  const prev = map.get(key);
  if (!prev) {
    map.set(key, {
      login,
      name: raw.name?.trim() || undefined,
      avatarUrl: raw.avatarUrl?.trim() || undefined,
      role,
    });
    return;
  }
  const prevW = prev.role ? ROLE_WEIGHT[prev.role] : 99;
  const nextW = role ? ROLE_WEIGHT[role] : 99;
  map.set(key, {
    login: prev.login,
    name: prev.name || raw.name?.trim() || undefined,
    avatarUrl: prev.avatarUrl || raw.avatarUrl?.trim() || undefined,
    role: nextW < prevW ? role : prev.role,
  });
}

function sortAndFilter(users: GitHubMentionUser[], query?: string): GitHubMentionUser[] {
  const q = query?.trim().toLowerCase() ?? '';
  const filtered = q
    ? users.filter((u) => u.login.toLowerCase().includes(q) || (u.name?.toLowerCase().includes(q) ?? false))
    : users;

  return [...filtered].sort((a, b) => {
    if (q) {
      const aPrefix = a.login.toLowerCase().startsWith(q) ? 0 : 1;
      const bPrefix = b.login.toLowerCase().startsWith(q) ? 0 : 1;
      if (aPrefix !== bPrefix) return aPrefix - bPrefix;
    }
    const aw = a.role ? ROLE_WEIGHT[a.role] : 99;
    const bw = b.role ? ROLE_WEIGHT[b.role] : 99;
    if (aw !== bw) return aw - bw;
    return a.login.toLowerCase().localeCompare(b.login.toLowerCase());
  });
}

const MENTIONS_WITH_PR_QUERY = `
query($owner: String!, $repo: String!, $pr: Int!, $query: String) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $pr) {
      author { login avatarUrl ... on User { name } }
      assignees(first: 15) { nodes { login name avatarUrl } }
      reviewRequests(first: 20) {
        nodes {
          requestedReviewer {
            ... on User { login name avatarUrl }
          }
        }
      }
      reviews(first: 30) {
        nodes {
          author { login avatarUrl ... on User { name } }
        }
      }
      participants(first: 40) { nodes { login name avatarUrl } }
    }
    mentionableUsers(first: 100, query: $query) {
      nodes { login name avatarUrl }
    }
  }
}
`;

const MENTIONS_REPO_ONLY_QUERY = `
query($owner: String!, $repo: String!, $query: String) {
  repository(owner: $owner, name: $repo) {
    mentionableUsers(first: 100, query: $query) {
      nodes { login name avatarUrl }
    }
  }
}
`;

async function runGhJson(args: string[]): Promise<any> {
  const { stdout } = await execFileAsync('gh', args, {
    timeout: 12_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

/**
 * Pobiera listę użytkowników GitHub możliwych do oznaczenia (`@login`) w danym repozytorium / PR.
 * Priorytet: autor PR -> reviewerzy -> uczestnicy dyskusji -> pozostali mentionableUsers w repo.
 */
export async function fetchGitHubMentionUsers(
  owner: string,
  repo: string,
  prNumber?: number,
  query?: string,
): Promise<GitHubMentionsResponse> {
  const cleanOwner = owner.trim();
  const cleanRepo = repo.trim();
  const cleanQuery = query?.trim() ?? '';
  const repoSlug = `${cleanOwner}/${cleanRepo}`;

  if (dcEnv('ENGINE') === 'fake') {
    return {
      repo: repoSlug,
      prNumber,
      users: sortAndFilter(FAKE_USERS, cleanQuery),
      fetchedAt: new Date().toISOString(),
    };
  }

  const baseKey = `${repoSlug.toLowerCase()}#${prNumber ?? 0}`;
  const now = Date.now();
  const baseCached = cache.get(baseKey);

  // Gdy mamy bazową listę w cache i albo nie ma query, albo mamy wystarczająco trafień lokalnie — zwracamy natychmiast
  if (baseCached && baseCached.expiresAt > now) {
    const localHits = sortAndFilter(baseCached.data.users, cleanQuery);
    if (!cleanQuery || localHits.length >= 6 || baseCached.data.users.length < 95) {
      return { ...baseCached.data, users: localHits.slice(0, 30) };
    }
  }

  const queryKey = cleanQuery ? `${baseKey}?q=${cleanQuery.toLowerCase()}` : baseKey;
  const queryCached = cache.get(queryKey);
  if (queryCached && queryCached.expiresAt > now) {
    return queryCached.data;
  }

  const usersMap = new Map<string, GitHubMentionUser>();
  if (baseCached && baseCached.expiresAt > now) {
    for (const u of baseCached.data.users) {
      usersMap.set(u.login.toLowerCase(), u);
    }
  }

  try {
    const args = [
      'api',
      'graphql',
      '-f',
      `query=${prNumber ? MENTIONS_WITH_PR_QUERY : MENTIONS_REPO_ONLY_QUERY}`,
      '-f',
      `owner=${cleanOwner}`,
      '-f',
      `repo=${cleanRepo}`,
    ];
    if (prNumber) args.push('-F', `pr=${prNumber}`);
    if (cleanQuery) args.push('-f', `query=${cleanQuery}`);

    const res = await runGhJson(args);
    const repoNode = res?.data?.repository;
    const pr = repoNode?.pullRequest;

    if (pr) {
      if (pr.author) mergeUser(usersMap, pr.author, 'author');
      for (const rr of pr.reviewRequests?.nodes ?? []) {
        if (rr?.requestedReviewer) mergeUser(usersMap, rr.requestedReviewer, 'reviewer');
      }
      for (const rv of pr.reviews?.nodes ?? []) {
        if (rv?.author) mergeUser(usersMap, rv.author, 'reviewer');
      }
      for (const a of pr.assignees?.nodes ?? []) mergeUser(usersMap, a, 'participant');
      for (const p of pr.participants?.nodes ?? []) mergeUser(usersMap, p, 'participant');
    }

    for (const u of repoNode?.mentionableUsers?.nodes ?? []) {
      mergeUser(usersMap, u, 'collaborator');
    }
  } catch {
    // Fallback do REST contributors, gdyby GraphQL mentionableUsers nie miał uprawnień
    try {
      const contribs = await runGhJson(['api', `repos/${cleanOwner}/${cleanRepo}/contributors?per_page=50`]);
      if (Array.isArray(contribs)) {
        for (const c of contribs) {
          mergeUser(usersMap, { login: c?.login, avatarUrl: c?.avatar_url }, 'collaborator');
        }
      }
    } catch {
      /* brak sieci lub gh — zwrócimy pustą/częściową listę bez blokowania edytora */
    }
  }

  const allSorted = sortAndFilter([...usersMap.values()], cleanQuery);
  const response: GitHubMentionsResponse = {
    repo: repoSlug,
    prNumber,
    users: allSorted.slice(0, 40),
    fetchedAt: new Date().toISOString(),
  };

  cache.set(queryKey, {
    expiresAt: now + CACHE_TTL_MS,
    data: cleanQuery ? response : { ...response, users: sortAndFilter([...usersMap.values()]) },
  });

  return response;
}
