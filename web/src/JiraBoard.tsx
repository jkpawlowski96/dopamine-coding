import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  JiraBoardItem,
  JiraBoardItemsResponse,
  JiraCliStatus,
  JiraIssueDetail,
  JiraIssueItem,
  JiraIssueScope,
  JiraIssuesResponse,
  JiraProjectItem,
  JiraStatusCategory,
} from '@dr/shared';
import { api, IS_DEMO } from './api';
import { toast } from './fx';
import { JiraIcon } from './icons';
import { useLang } from './i18n';
import { useVibe } from './theme';
import './jira.css';

const OFFICIAL_INSTALL_URL = 'https://developer.atlassian.com/cloud/acli/guides/install-acli/';
const ATLASSIAN_TOKEN_URL = 'https://id.atlassian.com/manage-profile/security/api-tokens';
const JIRA_CACHE_TTL_MS = 5 * 60_000;
const JIRA_CACHE_PREFIX = 'dr.jira.cache.';

interface LocalCacheEntry<T> {
  cachedAt: number;
  data: T;
}

function readJiraCache<T>(key: string): { data: T; fresh: boolean; cachedAt: number } | null {
  try {
    const raw = localStorage.getItem(JIRA_CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalCacheEntry<T>;
    if (typeof parsed?.cachedAt !== 'number' || parsed.data === undefined) return null;
    return {
      data: parsed.data,
      fresh: Date.now() - parsed.cachedAt < JIRA_CACHE_TTL_MS,
      cachedAt: parsed.cachedAt,
    };
  } catch {
    return null;
  }
}

function writeJiraCache<T>(key: string, data: T): void {
  try {
    const entry: LocalCacheEntry<T> = { cachedAt: Date.now(), data };
    localStorage.setItem(JIRA_CACHE_PREFIX + key, JSON.stringify(entry));
  } catch {
    /* ignore storage quota errors */
  }
}

type JiraSubTab = 'tasks' | 'sprints' | 'backlog' | 'epics' | 'boards' | 'setup';
type ViewLayout = 'table' | 'kanban';
type InstallOs = 'macos_brew' | 'macos_curl' | 'linux' | 'windows';
type StatusFilter = 'all' | JiraStatusCategory | 'high';
type JiraSortBy = 'updated' | 'priority' | 'created' | 'status' | 'key';
type JiraGroupBy = 'none' | 'status' | 'assignee' | 'priority' | 'type' | 'epic';

function priorityRank(priority: string): number {
  const p = priority.toLowerCase().trim();
  if (p.includes('highest') || p.includes('blocker') || p.includes('critical') || p === 'p0') return 0;
  if (p.includes('high') || p === 'p1') return 1;
  if (p.includes('medium') || p.includes('normal') || p === 'p2') return 2;
  if (p.includes('low') || p === 'p3') return 3;
  if (p.includes('lowest') || p.includes('trivial') || p === 'p4') return 4;
  return 5;
}

function isAssignedToMe(item: JiraIssueItem, myEmail?: string): boolean {
  if (!item.assignee) return false;
  if (!myEmail) return false;
  const email = myEmail.trim().toLowerCase();
  if (item.assignee.email && item.assignee.email.trim().toLowerCase() === email) return true;
  // Gdy Jira ukrywa emailAddress w odpowiedzi wyszukiwania, dopasuj po części przed '@' (np. alex.dev)
  const local = email.split('@')[0] ?? '';
  const tokens = local.split(/[._-]+/).filter((t) => t.length >= 2);
  if (tokens.length === 0) return false;
  const name = item.assignee.displayName.toLowerCase();
  return tokens.every((tok) => name.includes(tok));
}

export async function prefetchJiraOpenCount(): Promise<number | null> {
  try {
    const cachedIssues = readJiraCache<JiraIssuesResponse>('issues.open.');
    if (cachedIssues?.fresh) return cachedIssues.data.counts.total;
    const cachedStatus = readJiraCache<JiraCliStatus>('status');
    const status = cachedStatus?.fresh ? cachedStatus.data : await api.jiraStatus(false);
    writeJiraCache('status', status);
    if (!status.installed || !status.authenticated) return null;
    const issues = await api.jiraIssues({ scope: 'open', limit: 30 });
    writeJiraCache('issues.open.', issues);
    return issues.counts.total;
  } catch {
    return null;
  }
}

function relativeTime(iso?: string, lang: 'en' | 'pl' | 'es' = 'en'): string {
  if (!iso) return '—';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs)) return '—';
  const mins = Math.max(0, Math.floor(diffMs / 60_000));
  if (mins < 1) return lang === 'pl' ? 'przed chwilą' : lang === 'es' ? 'ahora' : 'just now';
  if (mins < 60) return lang === 'pl' ? `${mins} min temu` : lang === 'es' ? `hace ${mins}m` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return lang === 'pl' ? `${hrs} godz. temu` : lang === 'es' ? `hace ${hrs}h` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return lang === 'pl' ? `${days} dn. temu` : lang === 'es' ? `hace ${days}d` : `${days}d ago`;
}

function issueTypeEmoji(type: string, isHacker: boolean): string {
  const t = type.toLowerCase();
  if (isHacker) {
    if (t.includes('bug')) return '[BUG]';
    if (t.includes('story')) return '[STR]';
    if (t.includes('epic')) return '[EPC]';
    if (t.includes('sub')) return '[SUB]';
    return '[TSK]';
  }
  if (t.includes('bug')) return '🐛';
  if (t.includes('story')) return '📗';
  if (t.includes('epic')) return '⚡';
  if (t.includes('sub')) return '↳';
  return '☑️';
}

function priorityMeta(priority: string): { cls: string; icon: string } {
  const p = priority.toLowerCase();
  if (p.includes('highest') || p.includes('blocker') || p.includes('critical') || p === 'p0') {
    return { cls: 'prio-highest', icon: '⏫' };
  }
  if (p.includes('high') || p === 'p1') {
    return { cls: 'prio-high', icon: '🔼' };
  }
  if (p.includes('low') || p.includes('trivial') || p === 'p3' || p === 'p4') {
    return { cls: 'prio-low', icon: '🔽' };
  }
  return { cls: 'prio-medium', icon: '➖' };
}

function statusCategoryClass(cat: JiraStatusCategory): string {
  if (cat === 'done') return 'cat-done';
  if (cat === 'in_progress') return 'cat-progress';
  if (cat === 'todo') return 'cat-todo';
  return 'cat-unknown';
}

function sortStatusColumns(items: JiraIssueItem[]): Array<{ status: string; category: JiraStatusCategory; items: JiraIssueItem[] }> {
  const map = new Map<string, { status: string; category: JiraStatusCategory; items: JiraIssueItem[] }>();
  for (const item of items) {
    const existing = map.get(item.status);
    if (existing) {
      existing.items.push(item);
    } else {
      map.set(item.status, { status: item.status, category: item.statusCategory, items: [item] });
    }
  }
  const order: Record<JiraStatusCategory, number> = { todo: 0, in_progress: 1, unknown: 2, done: 3 };
  return [...map.values()].sort((a, b) => {
    const diff = order[a.category] - order[b.category];
    if (diff !== 0) return diff;
    return a.status.localeCompare(b.status);
  });
}

function detectInitialOs(platform?: string): InstallOs {
  if (platform === 'win32') return 'windows';
  if (platform === 'linux') return 'linux';
  return 'macos_brew';
}

export interface JiraBoardProps {
  onOpenCountChange?: (count: number | null) => void;
}

export function JiraBoard({ onOpenCountChange }: JiraBoardProps) {
  const { lang } = useLang();
  const { isHacker } = useVibe();

  const copy = useMemo(() => {
    if (lang === 'pl') {
      return {
        title: 'Jira Cockpit',
        subtitle: 'Podgląd zadań, boardów i statusów przez Atlassian CLI (acli) — tryb tylko do odczytu z przekierowaniem do Jiry.',
        readOnlyBadge: 'Tylko do odczytu · acli',
        tabTasks: 'Tasks',
        tabSprints: 'Sprints',
        tabBacklog: 'Backlog',
        tabEpics: 'Epics',
        tabBoards: 'Boards',
        tabSetup: 'Instalacja CLI',
        noSprints: 'Wybrany board nie ma aktywnych ani przyszłych sprintów (wybierz board Scrum).',
        sprintGoal: 'Cel sprintu',
        refresh: 'Odśwież',
        refreshing: 'Ładowanie…',
        openJiraSite: 'Otwórz Jirę',
        openInJira: 'Otwórz w Jirze',
        openBoardInJira: 'Otwórz board w Jirze',
        focusExpand: 'Pełna szerokość',
        focusCollapse: 'Standardowa szerokość',
        scopeOpen: 'Moje aktywne',
        scopeAssigned: 'Wszystkie moje',
        scopeReported: 'Zgłoszone przeze mnie',
        scopeRecent: 'Ostatnie 14 dni',
        scopeCustom: 'Własne JQL',
        runJql: 'Szukaj JQL',
        jqlPlaceholder: 'np. project = PAY AND statusCategory != Done ORDER BY priority DESC',
        searchPlaceholder: 'Filtruj po kluczu, tytule, etykiecie, osobie…',
        allProjects: 'Wszystkie projekty',
        allStatuses: 'Wszystkie statusy',
        layoutTable: 'Lista',
        layoutKanban: 'Kolumny (Kanban)',
        kpiAll: 'Wszystkie',
        kpiTodo: 'Do zrobienia',
        kpiProgress: 'W trakcie',
        kpiDone: 'Gotowe',
        kpiHigh: 'Wysoki priorytet',
        colKey: 'Klucz',
        colSummary: 'Zadanie',
        colStatus: 'Status',
        colPriority: 'Priorytet',
        colAssignee: 'Przypisane',
        colUpdated: 'Aktualizacja',
        colAction: 'Jira',
        unassigned: 'Nieprzypisane',
        emptyTasks: 'Brak zadań spełniających wybrane filtry.',
        emptyBoards: 'Nie znaleziono żadnych boardów dla tego konta Jira.',
        selectBoard: 'Wybierz board',
        sprintLabel: 'Sprint',
        kanbanFallbackNote: 'Board Kanban / projektowy (zadania pobrane przez JQL projektu)',
        sprintSourceNote: 'Zadania z wybranego sprintu',
        detailsTitle: 'Szczegóły zadania (tylko do odczytu)',
        description: 'Opis',
        noDescription: 'Brak opisu w tym zadaniu.',
        comments: 'Komentarze',
        noComments: 'Brak komentarzy.',
        copyKey: 'Kopiuj klucz',
        copyLink: 'Kopiuj link',
        copied: 'Skopiowano do schowka',
        close: 'Zamknij',
        loadingDetails: 'Pobieram szczegóły z acli…',
        setupBannerTitle: 'Połącz lokalne Atlassian CLI (acli), aby zobaczyć swoje zadania z Jiry',
        setupBannerNotInstalled: 'Nie wykryto polecenia `acli` w systemowym PATH. Postępuj według kroków poniżej.',
        setupBannerNotAuth: 'CLI `acli` jest zainstalowane, ale nie jesteś jeszcze zalogowany do Jira Cloud.',
        setupBannerReady: 'Atlassian CLI jest zainstalowane i połączone z Jira Cloud!',
        step1Title: '1. Zainstaluj Atlassian CLI (acli)',
        step1Desc: 'Zainstaluj oficjalne narzędzie `acli` w terminalu. Pełną dokumentację znajdziesz na stronie Atlassian.',
        officialDocsBtn: 'Oficjalna instrukcja Atlassian ↗',
        step2Title: '2. Zaloguj się do swojej Jiry Cloud',
        step2Desc: 'Uruchom logowanie w terminalu — przez przeglądarkę (OAuth, najprostsze) albo tokenem API.',
        authWebLabel: 'Opcja A · Logowanie w przeglądarce (Zalecane)',
        authTokenLabel: 'Opcja B · Logowanie tokenem API',
        createTokenLink: 'Utwórz token API Atlassian ↗',
        step3Title: '3. Zweryfikuj połączenie',
        step3Desc: 'Sprawdź w terminalu status konta, a następnie kliknij przycisk poniżej, aby odświeżyć wykrywanie w aplikacji.',
        recheckBtn: 'Sprawdź połączenie ponownie',
        checkingBtn: 'Sprawdzam acli…',
        goToTasksBtn: 'Przejdź do Moich zadań →',
        statusInstalled: 'Zainstalowane',
        statusMissing: 'Brak acli',
        statusAuthOk: 'Zalogowano',
        statusAuthNo: 'Niezalogowano',
        copyCmd: 'Kopiuj',
        diagLabel: 'Ostatni wynik `acli jira auth status`:',
        boardTypeScrum: 'Scrum',
        boardTypeKanban: 'Kanban',
        boardTypeSimple: 'Simple',
        parentEpic: 'Rodzic / Epic',
        reporter: 'Zgłaszający',
      };
    }
    if (lang === 'es') {
      return {
        title: 'Jira Cockpit',
        subtitle: 'Vista de solo lectura de tus tareas, tableros y estados mediante Atlassian CLI (acli) con enlace directo a Jira.',
        readOnlyBadge: 'Solo lectura · acli',
        tabTasks: 'Tasks',
        tabSprints: 'Sprints',
        tabBacklog: 'Backlog',
        tabEpics: 'Epics',
        tabBoards: 'Boards',
        tabSetup: 'Instalación CLI',
        noSprints: 'Este tablero no tiene sprints activos o futuros (elige un tablero Scrum).',
        sprintGoal: 'Objetivo del sprint',
        refresh: 'Actualizar',
        refreshing: 'Cargando…',
        openJiraSite: 'Abrir Jira',
        openInJira: 'Abrir en Jira',
        openBoardInJira: 'Abrir tablero en Jira',
        focusExpand: 'Ancho completo',
        focusCollapse: 'Ancho estándar',
        scopeOpen: 'Mis activas',
        scopeAssigned: 'Todas asignadas',
        scopeReported: 'Reportadas por mí',
        scopeRecent: 'Últimos 14 días',
        scopeCustom: 'JQL personalizado',
        runJql: 'Ejecutar JQL',
        jqlPlaceholder: 'ej. project = PAY AND statusCategory != Done ORDER BY priority DESC',
        searchPlaceholder: 'Filtrar por clave, título, etiqueta, persona…',
        allProjects: 'Todos los proyectos',
        allStatuses: 'Todos los estados',
        layoutTable: 'Lista',
        layoutKanban: 'Columnas (Kanban)',
        kpiAll: 'Todas',
        kpiTodo: 'Por hacer',
        kpiProgress: 'En curso',
        kpiDone: 'Hechas',
        kpiHigh: 'Alta prioridad',
        colKey: 'Clave',
        colSummary: 'Tarea',
        colStatus: 'Estado',
        colPriority: 'Prioridad',
        colAssignee: 'Asignado',
        colUpdated: 'Actualizado',
        colAction: 'Jira',
        unassigned: 'Sin asignar',
        emptyTasks: 'No hay tareas que coincidan con los filtros.',
        emptyBoards: 'No se encontraron tableros para esta cuenta de Jira.',
        selectBoard: 'Seleccionar tablero',
        sprintLabel: 'Sprint',
        kanbanFallbackNote: 'Tablero Kanban / proyecto (tareas cargadas vía JQL del proyecto)',
        sprintSourceNote: 'Tareas del sprint seleccionado',
        detailsTitle: 'Detalles de la tarea (solo lectura)',
        description: 'Descripción',
        noDescription: 'Sin descripción.',
        comments: 'Comentarios',
        noComments: 'Sin comentarios.',
        copyKey: 'Copiar clave',
        copyLink: 'Copiar enlace',
        copied: 'Copiado al portapapeles',
        close: 'Cerrar',
        loadingDetails: 'Cargando detalles desde acli…',
        setupBannerTitle: 'Conecta Atlassian CLI (acli) local para ver tus tareas de Jira',
        setupBannerNotInstalled: 'No se encontró `acli` en tu PATH. Sigue los pasos de instalación abajo.',
        setupBannerNotAuth: '`acli` está instalado, pero aún no has iniciado sesión en Jira Cloud.',
        setupBannerReady: '¡Atlassian CLI está instalado y conectado a Jira Cloud!',
        step1Title: '1. Instala Atlassian CLI (acli)',
        step1Desc: 'Instala la herramienta oficial `acli` en tu terminal. Consulta la guía oficial de Atlassian.',
        officialDocsBtn: 'Guía oficial de Atlassian ↗',
        step2Title: '2. Inicia sesión en Jira Cloud',
        step2Desc: 'Autentícate en la terminal con OAuth en navegador (recomendado) o con API Token.',
        authWebLabel: 'Opción A · Login por navegador (Recomendado)',
        authTokenLabel: 'Opción B · Login con API Token',
        createTokenLink: 'Crear API Token de Atlassian ↗',
        step3Title: '3. Verifica la conexión',
        step3Desc: 'Comprueba el estado en tu terminal y pulsa el botón para refrescar la detección.',
        recheckBtn: 'Comprobar conexión de nuevo',
        checkingBtn: 'Comprobando acli…',
        goToTasksBtn: 'Ir a Mis tareas →',
        statusInstalled: 'Instalado',
        statusMissing: 'Falta acli',
        statusAuthOk: 'Conectado',
        statusAuthNo: 'Sin sesión',
        copyCmd: 'Copiar',
        diagLabel: 'Última salida de `acli jira auth status`:',
        boardTypeScrum: 'Scrum',
        boardTypeKanban: 'Kanban',
        boardTypeSimple: 'Simple',
        parentEpic: 'Padre / Epic',
        reporter: 'Informador',
      };
    }
    return {
      title: 'Jira Cockpit',
      subtitle: 'Read-only view of your Jira tasks, boards & statuses powered by Atlassian CLI (acli) with 1-click redirect to Jira.',
      readOnlyBadge: 'Read-only · acli',
      tabTasks: 'Tasks',
      tabSprints: 'Sprints',
      tabBacklog: 'Backlog',
      tabEpics: 'Epics',
      tabBoards: 'Boards',
      tabSetup: 'CLI Setup',
      noSprints: 'The selected board has no active or future sprints (pick a Scrum board).',
      sprintGoal: 'Sprint goal',
      refresh: 'Refresh',
      refreshing: 'Loading…',
      openJiraSite: 'Open Jira',
      openInJira: 'Open in Jira',
      openBoardInJira: 'Open Board in Jira',
      focusExpand: 'Full width',
      focusCollapse: 'Standard width',
      scopeOpen: 'My Active',
      scopeAssigned: 'All Assigned',
      scopeReported: 'Reported by Me',
      scopeRecent: 'Recent (14d)',
      scopeCustom: 'Custom JQL',
      runJql: 'Run JQL',
      jqlPlaceholder: 'e.g. project = PAY AND statusCategory != Done ORDER BY priority DESC',
      searchPlaceholder: 'Filter by key, summary, label, assignee…',
      allProjects: 'All projects',
      allStatuses: 'All statuses',
      layoutTable: 'List',
      layoutKanban: 'Columns (Kanban)',
      kpiAll: 'All',
      kpiTodo: 'To Do',
      kpiProgress: 'In Progress',
      kpiDone: 'Done',
      kpiHigh: 'High Priority',
      colKey: 'Key',
      colSummary: 'Summary',
      colStatus: 'Status',
      colPriority: 'Priority',
      colAssignee: 'Assignee',
      colUpdated: 'Updated',
      colAction: 'Jira',
      unassigned: 'Unassigned',
      emptyTasks: 'No issues match the current filters.',
      emptyBoards: 'No Jira boards found for this account.',
      selectBoard: 'Select a board',
      sprintLabel: 'Sprint',
      kanbanFallbackNote: 'Kanban / Project board (issues loaded via project JQL)',
      sprintSourceNote: 'Issues in selected sprint',
      detailsTitle: 'Work Item Details (Read-Only)',
      description: 'Description',
      noDescription: 'No description provided.',
      comments: 'Comments',
      noComments: 'No comments yet.',
      copyKey: 'Copy Key',
      copyLink: 'Copy Link',
      copied: 'Copied to clipboard',
      close: 'Close',
      loadingDetails: 'Loading details via acli…',
      setupBannerTitle: 'Connect local Atlassian CLI (acli) to view your Jira tasks',
      setupBannerNotInstalled: '`acli` binary was not found in your PATH. Follow the installation steps below.',
      setupBannerNotAuth: '`acli` is installed, but you are not authenticated with Jira Cloud yet.',
      setupBannerReady: 'Atlassian CLI is installed and authenticated with Jira Cloud!',
      step1Title: '1. Install Atlassian CLI (acli)',
      step1Desc: 'Install the official `acli` tool in your terminal. Full documentation is available on Atlassian Developer.',
      officialDocsBtn: 'Official Atlassian Install Guide ↗',
      step2Title: '2. Authenticate with Jira Cloud',
      step2Desc: 'Log in from your terminal via browser OAuth (recommended) or an Atlassian API token.',
      authWebLabel: 'Option A · Browser OAuth Login (Recommended)',
      authTokenLabel: 'Option B · API Token Login',
      createTokenLink: 'Create Atlassian API Token ↗',
      step3Title: '3. Verify Connection',
      step3Desc: 'Verify your account status in the terminal, then click the button below to re-check.',
      recheckBtn: 'Re-check connection',
      checkingBtn: 'Checking acli…',
      goToTasksBtn: 'Go to My Tasks →',
      statusInstalled: 'Installed',
      statusMissing: 'Not installed',
      statusAuthOk: 'Authenticated',
      statusAuthNo: 'Not logged in',
      copyCmd: 'Copy',
      diagLabel: 'Latest `acli jira auth status` output:',
      boardTypeScrum: 'Scrum',
      boardTypeKanban: 'Kanban',
      boardTypeSimple: 'Simple',
      parentEpic: 'Parent / Epic',
      reporter: 'Reporter',
    };
  }, [lang]);

  const [subTab, setSubTab] = useState<JiraSubTab>('tasks');
  const [focused, setFocused] = useState(false);
  const [, setClockTick] = useState(0);

  // Odświeżanie etykiety licznika cache (5m) co 5s — identycznie jak na zakładkach GitHub
  useEffect(() => {
    const id = window.setInterval(() => setClockTick((v) => v + 1), 5_000);
    return () => window.clearInterval(id);
  }, []);

  // Layer 1: Spaces (Jira Projects) — przypięte zakładki od lewej do prawej + "+ Add Space"
  const [availableSpaces, setAvailableSpaces] = useState<JiraProjectItem[]>([]);
  const [loadingSpaces, setLoadingSpaces] = useState(false);
  const [pinnedSpaces, setPinnedSpaces] = useState<JiraProjectItem[]>(() => {
    try {
      const raw = localStorage.getItem('dr.jira.spaces');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr as JiraProjectItem[];
      }
    } catch {
      /* ignore */
    }
    if (IS_DEMO) {
      return [
        {
          id: '10001',
          key: 'PAY',
          name: 'Payments API',
          projectTypeKey: 'software',
          url: 'https://acme-engineering.atlassian.net/jira/software/c/projects/PAY/boards',
        },
        {
          id: '10002',
          key: 'WEB',
          name: 'Web Checkout',
          projectTypeKey: 'software',
          url: 'https://acme-engineering.atlassian.net/jira/software/c/projects/WEB/boards',
        },
      ];
    }
    return [];
  });
  const [activeSpace, setActiveSpace] = useState<string>(() => {
    try {
      const rawSpaces = localStorage.getItem('dr.jira.spaces');
      const parsed: JiraProjectItem[] = rawSpaces ? JSON.parse(rawSpaces) : [];
      const saved = localStorage.getItem('dr.jira.activeSpace') || '';
      if (saved && saved !== 'ALL' && parsed.some((p) => p.key === saved)) return saved;
      if (parsed[0]?.key) return parsed[0].key;
    } catch {
      /* ignore */
    }
    return IS_DEMO ? 'PAY' : '';
  });
  const [spaceMenuOpen, setSpaceMenuOpen] = useState(false);
  const [spaceMenuQuery, setSpaceMenuQuery] = useState('');
  const spaceMenuRef = useRef<HTMLDivElement>(null);

  // CLI status
  const [status, setStatus] = useState<JiraCliStatus | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [installOs, setInstallOs] = useState<InstallOs>('macos_brew');

  // Unified Filters, Sort & Group state (shared across Tasks, Boards, Sprints, Backlog, Epics)
  const [scope, setScope] = useState<JiraIssueScope>('space_all');
  const [customJql, setCustomJql] = useState('assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC');
  const [issuesData, setIssuesData] = useState<JiraIssuesResponse | null>(null);
  const [loadingIssues, setLoadingIssues] = useState(false);
  const [issuesErr, setIssuesErr] = useState('');
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('ALL');
  const [statusNameFilter, setStatusNameFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [epicFilter, setEpicFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<JiraSortBy>('updated');
  const [groupBy, setGroupBy] = useState<JiraGroupBy>('none');
  const [statusCatFilter, setStatusCatFilter] = useState<StatusFilter>('all');
  const [taskLayout, setTaskLayout] = useState<ViewLayout>('table');

  // Boards state
  const [boards, setBoards] = useState<JiraBoardItem[]>([]);
  const [loadingBoards, setLoadingBoards] = useState(false);
  const [boardsErr, setBoardsErr] = useState('');
  const [selectedBoardId, setSelectedBoardId] = useState<number | null>(() => {
    try {
      const saved = Number(localStorage.getItem('dr.jira.lastBoardId'));
      return Number.isFinite(saved) && saved > 0 ? saved : null;
    } catch {
      return null;
    }
  });
  const [boardMenuOpen, setBoardMenuOpen] = useState(false);
  const [boardMenuQuery, setBoardMenuQuery] = useState('');
  const [remoteBoards, setRemoteBoards] = useState<JiraBoardItem[]>([]);
  const [searchingRemoteBoards, setSearchingRemoteBoards] = useState(false);
  const boardMenuRef = useRef<HTMLDivElement>(null);
  const [boardItemsData, setBoardItemsData] = useState<JiraBoardItemsResponse | null>(null);
  const [loadingBoardItems, setLoadingBoardItems] = useState(false);
  const [boardItemsErr, setBoardItemsErr] = useState('');
  const boardReqSeqRef = useRef(0);
  const [boardLayout, setBoardLayout] = useState<ViewLayout>('kanban');
  const [boardSearch, setBoardSearch] = useState('');

  // Issue Preview Modal state
  const [previewBase, setPreviewBase] = useState<JiraIssueItem | null>(null);
  const [previewDetail, setPreviewDetail] = useState<JiraIssueDetail | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewErr, setPreviewErr] = useState('');

  const isConnected = Boolean(status?.installed && status?.authenticated);

  const checkStatus = useCallback(async (refresh = false) => {
    const cached = !refresh ? readJiraCache<JiraCliStatus>('status') : null;
    if (cached) {
      setStatus(cached.data);
      setInstallOs((prev) => (prev === 'macos_brew' ? detectInitialOs(cached.data.platform) : prev));
      if (cached.fresh) {
        if (!cached.data.installed || !cached.data.authenticated) {
          setSubTab('setup');
          onOpenCountChange?.(null);
        }
        setCheckingStatus(false);
        return cached.data;
      }
    }
    setCheckingStatus(true);
    try {
      const s = await api.jiraStatus(refresh);
      writeJiraCache('status', s);
      setStatus(s);
      setInstallOs((prev) => (prev === 'macos_brew' ? detectInitialOs(s.platform) : prev));
      if (!s.installed || !s.authenticated) {
        setSubTab('setup');
        onOpenCountChange?.(null);
      }
      return s;
    } catch (ex) {
      const msg = ex instanceof Error ? ex.message : String(ex);
      setStatus({
        installed: false,
        authenticated: false,
        platform: 'darwin',
        error: msg,
        checkedAt: new Date().toISOString(),
      });
      setSubTab('setup');
      return null;
    } finally {
      setCheckingStatus(false);
    }
  }, [onOpenCountChange]);

  const loadIssues = useCallback(
    async (opts?: { nextScope?: JiraIssueScope; jql?: string; spaceKey?: string; refresh?: boolean }) => {
      const targetScope = opts?.nextScope ?? scope;
      const targetJql = opts?.jql ?? customJql;
      const targetSpace = opts?.spaceKey ?? activeSpace;
      if (!targetSpace) return;
      const projectParam = targetSpace;
      const cacheKey = `issues.${targetSpace}.${targetScope}.${targetScope === 'custom' ? targetJql.trim() : ''}`;
      const cached = !opts?.refresh ? readJiraCache<JiraIssuesResponse>(cacheKey) : null;
      if (cached) {
        setIssuesData(cached.data);
        if (targetScope === 'open' && !projectParam) onOpenCountChange?.(cached.data.counts.total);
        if (cached.fresh) return;
      }
      setLoadingIssues(true);
      setIssuesErr('');
      try {
        const res = await api.jiraIssues({
          scope: targetScope,
          jql: targetScope === 'custom' ? targetJql : undefined,
          project: projectParam,
          limit: 30,
          refresh: opts?.refresh,
        });
        writeJiraCache(cacheKey, res);
        setIssuesData(res);
        if (targetScope === 'open' && !projectParam) {
          onOpenCountChange?.(res.counts.total);
        }
      } catch (ex) {
        setIssuesErr(ex instanceof Error ? ex.message : String(ex));
      } finally {
        setLoadingIssues(false);
      }
    },
    [scope, customJql, activeSpace, onOpenCountChange],
  );

  const loadBoardItems = useCallback(
    async (board: JiraBoardItem, sprintId?: number, refresh = false) => {
      const reqSeq = ++boardReqSeqRef.current;
      const cacheKey = `boardItems.v2.${board.id}.${sprintId ?? 'default'}`;
      const cached = !refresh ? readJiraCache<JiraBoardItemsResponse>(cacheKey) : null;
      if (cached) {
        setBoardItemsData(cached.data);
        setBoardItemsErr('');
        if (cached.fresh) {
          setLoadingBoardItems(false);
          return;
        }
      } else {
        setBoardItemsData(null);
      }
      setLoadingBoardItems(true);
      setBoardItemsErr('');
      try {
        const res = await api.jiraBoardItems(board.id, {
          sprintId,
          projectKey: board.projectKey || activeSpace || undefined,
          boardName: board.name,
          boardType: board.type,
          refresh,
        });
        writeJiraCache(cacheKey, res);
        if (boardReqSeqRef.current === reqSeq) {
          setBoardItemsData(res);
        }
      } catch (ex) {
        if (boardReqSeqRef.current === reqSeq) {
          setBoardItemsErr(ex instanceof Error ? ex.message : String(ex));
        }
      } finally {
        if (boardReqSeqRef.current === reqSeq) {
          setLoadingBoardItems(false);
        }
      }
    },
    [activeSpace],
  );

  const loadAvailableSpaces = useCallback(async (refresh = false) => {
    const cached = !refresh ? readJiraCache<JiraProjectItem[]>('projects.v2') : null;
    if (cached && cached.data.length > 0) {
      setAvailableSpaces(cached.data);
      if (cached.fresh) return;
    }
    setLoadingSpaces(true);
    try {
      const res = await api.jiraProjects(refresh);
      writeJiraCache('projects.v2', res.projects);
      setAvailableSpaces(res.projects);
    } catch {
      /* ignore */
    } finally {
      setLoadingSpaces(false);
    }
  }, []);

  const loadBoards = useCallback(
    async (refresh = false, spaceOverride?: string) => {
      const targetSpace = spaceOverride ?? activeSpace;
      if (!targetSpace) return;
      const spaceProject = targetSpace;
      const cacheKey = `boards.${targetSpace}`;

      const readPinned = (): JiraBoardItem[] => {
        try {
          const raw = localStorage.getItem('dr.jira.pinnedBoards');
          const arr = raw ? JSON.parse(raw) : [];
          const list = Array.isArray(arr) ? (arr as JiraBoardItem[]) : [];
          return list.filter((b) => b.projectKey?.toUpperCase() === spaceProject.toUpperCase());
        } catch {
          return [];
        }
      };
      const mergePinned = (list: JiraBoardItem[]): JiraBoardItem[] => {
        const pinned = readPinned();
        const seen = new Set(pinned.map((b) => b.id));
        return [...pinned, ...list.filter((b) => !seen.has(b.id))];
      };

      const cached = !refresh ? readJiraCache<JiraBoardItem[]>(cacheKey) : null;
      if (cached && cached.data.length > 0) {
        const merged = mergePinned(cached.data);
        setBoards(merged);
        const current = merged.find((b) => b.id === selectedBoardId) ?? merged[0];
        setSelectedBoardId(current.id);
        void loadBoardItems(current, undefined, false);
        if (cached.fresh) return;
      }
      setLoadingBoards(true);
      setBoardsErr('');
      try {
        const res = await api.jiraBoards(
          spaceProject
            ? { project: spaceProject, refresh }
            : { projects: issuesData?.projects, refresh },
        );
        writeJiraCache(cacheKey, res.boards);
        const merged = mergePinned(res.boards);
        setBoards(merged);
        if (merged.length > 0) {
          const current = merged.find((b) => b.id === selectedBoardId) ?? merged[0];
          setSelectedBoardId(current.id);
          void loadBoardItems(current, undefined, refresh);
        } else {
          setBoardItemsData(null);
        }
      } catch (ex) {
        setBoardsErr(ex instanceof Error ? ex.message : String(ex));
      } finally {
        setLoadingBoards(false);
      }
    },
    [activeSpace, selectedBoardId, issuesData?.projects, loadBoardItems],
  );

  useEffect(() => {
    void checkStatus(false).then((s) => {
      if (s?.installed && s.authenticated) {
        if (activeSpace) {
          void loadIssues({ nextScope: 'space_all', spaceKey: activeSpace, refresh: false });
        }
        void loadAvailableSpaces(false);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!spaceMenuOpen) return;
    if (availableSpaces.length === 0 && isConnected) void loadAvailableSpaces(false);
    const onDocDown = (e: MouseEvent) => {
      if (spaceMenuRef.current && !spaceMenuRef.current.contains(e.target as Node)) {
        setSpaceMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSpaceMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [spaceMenuOpen, availableSpaces.length, isConnected, loadAvailableSpaces]);

  const selectSpace = (nextSpaceKey: string) => {
    setActiveSpace(nextSpaceKey);
    setProjectFilter('ALL');
    setStatusNameFilter('ALL');
    setStatusCatFilter('all');
    setIssuesData(null);
    setBoards([]);
    setBoardItemsData(null);
    setSelectedBoardId(null);
    setRemoteBoards([]);
    try {
      localStorage.setItem('dr.jira.activeSpace', nextSpaceKey);
    } catch {
      /* ignore */
    }
    if (!nextSpaceKey) return;
    if (subTab === 'boards' || subTab === 'sprints') {
      void loadBoards(false, nextSpaceKey);
    } else if (subTab === 'backlog') {
      void loadIssues({ nextScope: 'backlog', spaceKey: nextSpaceKey, refresh: false });
    } else if (subTab === 'epics') {
      void loadIssues({ nextScope: 'epics', spaceKey: nextSpaceKey, refresh: false });
    } else if (subTab === 'tasks') {
      const targetScope: JiraIssueScope = scope === 'epics' || scope === 'backlog' ? 'open' : scope;
      void loadIssues({ nextScope: targetScope, spaceKey: nextSpaceKey, refresh: false });
    }
  };

  const addSpace = (proj: JiraProjectItem) => {
    setPinnedSpaces((prev) => {
      const next = prev.some((p) => p.key === proj.key) ? prev : [...prev, proj];
      try {
        localStorage.setItem('dr.jira.spaces', JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    setSpaceMenuOpen(false);
    setSpaceMenuQuery('');
    selectSpace(proj.key);
  };

  const removeSpace = (key: string) => {
    setPinnedSpaces((prev) => {
      const next = prev.filter((p) => p.key !== key);
      try {
        localStorage.setItem('dr.jira.spaces', JSON.stringify(next));
      } catch {
        /* ignore */
      }
      if (activeSpace === key) {
        const fallback = next[next.length - 1]?.key ?? '';
        selectSpace(fallback);
      }
      return next;
    });
  };

  const filteredAvailableSpaces = useMemo(() => {
    const q = spaceMenuQuery.trim().toLowerCase();
    if (!q) return availableSpaces;
    return availableSpaces.filter(
      (p) => p.key.toLowerCase().includes(q) || p.name.toLowerCase().includes(q),
    );
  }, [availableSpaces, spaceMenuQuery]);

  // Automatyczne odświeżanie w tle co 5 minut (zgodnie z TTL lokalnego cache)
  useEffect(() => {
    if (!isConnected) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (subTab === 'boards' || subTab === 'sprints') {
        void loadBoards(true);
      } else if (subTab === 'backlog') {
        void loadIssues({ nextScope: 'backlog', refresh: true });
      } else if (subTab === 'epics') {
        void loadIssues({ nextScope: 'epics', refresh: true });
      } else if (subTab === 'tasks') {
        void loadIssues({ refresh: true });
      }
    }, JIRA_CACHE_TTL_MS);
    return () => window.clearInterval(timer);
  }, [isConnected, subTab, loadBoards, loadIssues]);

  useEffect(() => {
    if ((subTab === 'boards' || subTab === 'sprints') && isConnected && boards.length === 0 && !loadingBoards) {
      void loadBoards(false);
    }
  }, [subTab, isConnected, boards.length, loadingBoards, loadBoards]);

  const switchSubTab = (next: JiraSubTab) => {
    setSubTab(next);
    setProjectFilter('ALL');
    setStatusNameFilter('ALL');
    setStatusCatFilter('all');
    if (!activeSpace) return;
    if (next === 'tasks') {
      const targetScope: JiraIssueScope = scope === 'epics' || scope === 'backlog' ? 'open' : scope;
      setScope(targetScope);
      void loadIssues({ nextScope: targetScope, spaceKey: activeSpace, refresh: false });
    } else if (next === 'backlog') {
      void loadIssues({ nextScope: 'backlog', spaceKey: activeSpace, refresh: false });
    } else if (next === 'epics') {
      void loadIssues({ nextScope: 'epics', spaceKey: activeSpace, refresh: false });
    } else if (next === 'boards' || next === 'sprints') {
      void loadBoards(false, activeSpace);
    }
  };

  useEffect(() => {
    if (!previewBase) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewBase(null);
        setPreviewDetail(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewBase]);

  const openIssuePreview = async (item: JiraIssueItem) => {
    setPreviewBase(item);
    setPreviewErr('');
    const cached = readJiraCache<JiraIssueDetail>(`issue.${item.key}`);
    if (cached) {
      setPreviewDetail(cached.data);
      if (cached.fresh) {
        setLoadingPreview(false);
        return;
      }
    } else {
      setPreviewDetail(null);
    }
    setLoadingPreview(true);
    try {
      const detail = await api.jiraIssueDetail(item.key);
      writeJiraCache(`issue.${item.key}`, detail);
      setPreviewDetail(detail);
    } catch (ex) {
      setPreviewErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setLoadingPreview(false);
    }
  };

  const copyText = (text: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast(`📋 ${copy.copied}`, 'ok'),
      () => toast(text, 'info'),
    );
  };

  const resetFilters = () => {
    setSearch('');
    setBoardSearch('');
    setProjectFilter('ALL');
    setAssigneeFilter('ALL');
    setStatusNameFilter('ALL');
    setPriorityFilter('ALL');
    setTypeFilter('ALL');
    setEpicFilter('ALL');
    setStatusCatFilter('all');
  };

  const applyFiltersAndSort = useCallback(
    (rawItems: JiraIssueItem[], opts: { query: string; hideEpics?: boolean; enforceSpace?: boolean }) => {
      const q = opts.query.trim().toLowerCase();
      const filtered = rawItems.filter((item) => {
        if (opts.enforceSpace && activeSpace && scope !== 'custom' && item.projectKey.toUpperCase() !== activeSpace.toUpperCase()) {
          return false;
        }
        if (opts.hideEpics && scope !== 'custom' && item.issueType.toLowerCase() === 'epic') {
          return false;
        }
        if (projectFilter !== 'ALL' && item.projectKey !== projectFilter) return false;
        if (assigneeFilter === 'ME') {
          if (!isAssignedToMe(item, status?.email)) return false;
        } else if (assigneeFilter === 'UNASSIGNED') {
          if (item.assignee) return false;
        } else if (assigneeFilter !== 'ALL') {
          if ((item.assignee?.displayName ?? '') !== assigneeFilter) return false;
        }
        if (statusNameFilter !== 'ALL' && item.status !== statusNameFilter) return false;
        if (priorityFilter !== 'ALL' && item.priority !== priorityFilter) return false;
        if (typeFilter !== 'ALL' && item.issueType !== typeFilter) return false;
        if (epicFilter === 'NONE') {
          if (item.parentKey) return false;
        } else if (epicFilter !== 'ALL') {
          if (item.parentKey !== epicFilter) return false;
        }
        if (statusCatFilter === 'high') {
          if (!/^(highest|high|critical|blocker|p0|p1)$/i.test(item.priority.trim())) return false;
        } else if (statusCatFilter !== 'all' && item.statusCategory !== statusCatFilter) {
          return false;
        }
        if (!q) return true;
        return (
          item.key.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q) ||
          item.status.toLowerCase().includes(q) ||
          item.projectKey.toLowerCase().includes(q) ||
          (item.parentKey?.toLowerCase().includes(q) ?? false) ||
          (item.assignee?.displayName.toLowerCase().includes(q) ?? false) ||
          item.labels.some((l) => l.toLowerCase().includes(q))
        );
      });

      const catRank: Record<JiraStatusCategory, number> = { todo: 0, in_progress: 1, unknown: 2, done: 3 };
      return filtered.slice().sort((a, b) => {
        if (sortBy === 'priority') {
          const d = priorityRank(a.priority) - priorityRank(b.priority);
          if (d !== 0) return d;
        } else if (sortBy === 'created') {
          const at = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const bt = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          if (bt !== at) return bt - at;
        } else if (sortBy === 'status') {
          const d = catRank[a.statusCategory] - catRank[b.statusCategory];
          if (d !== 0) return d;
          const s = a.status.localeCompare(b.status);
          if (s !== 0) return s;
        } else if (sortBy === 'key') {
          return a.key.localeCompare(b.key, undefined, { numeric: true });
        }
        const au = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const bu = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        if (bu !== au) return bu - au;
        return a.key.localeCompare(b.key, undefined, { numeric: true });
      });
    },
    [
      activeSpace,
      scope,
      projectFilter,
      assigneeFilter,
      status?.email,
      statusNameFilter,
      priorityFilter,
      typeFilter,
      epicFilter,
      statusCatFilter,
      sortBy,
    ],
  );

  const filteredIssues = useMemo(
    () =>
      applyFiltersAndSort(issuesData?.items ?? [], {
        query: search,
        hideEpics: subTab === 'tasks',
        enforceSpace: true,
      }),
    [applyFiltersAndSort, issuesData, search, subTab],
  );

  const filteredBoardItems = useMemo(
    () =>
      applyFiltersAndSort(boardItemsData?.items ?? [], {
        query: boardSearch,
        hideEpics: false,
        enforceSpace: false,
      }),
    [applyFiltersAndSort, boardItemsData, boardSearch],
  );

  const hasActiveFilters =
    assigneeFilter !== 'ALL' ||
    statusNameFilter !== 'ALL' ||
    priorityFilter !== 'ALL' ||
    typeFilter !== 'ALL' ||
    epicFilter !== 'ALL' ||
    statusCatFilter !== 'all' ||
    Boolean(search.trim()) ||
    Boolean(boardSearch.trim());

  const taskKanbanColumns = useMemo(() => sortStatusColumns(filteredIssues), [filteredIssues]);
  const boardKanbanColumns = useMemo(() => sortStatusColumns(filteredBoardItems), [filteredBoardItems]);

  useEffect(() => {
    if (!boardMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (boardMenuRef.current && !boardMenuRef.current.contains(e.target as Node)) {
        setBoardMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBoardMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [boardMenuOpen]);

  // Wyszukiwanie boardów po stronie Jira (acli --name), gdy organizacja ma więcej niż 250 boardów
  useEffect(() => {
    const q = boardMenuQuery.trim();
    if (!boardMenuOpen || q.length < 2) {
      setRemoteBoards([]);
      setSearchingRemoteBoards(false);
      return;
    }
    let cancelled = false;
    setSearchingRemoteBoards(true);
    const timer = window.setTimeout(() => {
      api
        .jiraBoards({ name: q, project: activeSpace || undefined, refresh: true })
        .then((res) => {
          if (!cancelled) setRemoteBoards(res.boards);
        })
        .catch(() => {
          if (!cancelled) setRemoteBoards([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingRemoteBoards(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [boardMenuOpen, boardMenuQuery, activeSpace]);

  const selectBoard = (b: JiraBoardItem) => {
    const normalizedBoard: JiraBoardItem =
      !b.projectKey && activeSpace ? { ...b, projectKey: activeSpace } : b;
    setBoards((prev) => (prev.some((x) => x.id === normalizedBoard.id) ? prev : [normalizedBoard, ...prev]));
    setSelectedBoardId(normalizedBoard.id);
    setBoardMenuOpen(false);
    setBoardMenuQuery('');
    setBoardSearch('');
    setRemoteBoards([]);
    setBoardItemsData(null);
    setBoardItemsErr('');
    try {
      localStorage.setItem('dr.jira.lastBoardId', String(normalizedBoard.id));
      const raw = localStorage.getItem('dr.jira.pinnedBoards');
      const existing: JiraBoardItem[] = raw ? JSON.parse(raw) : [];
      const nextPinned = [normalizedBoard, ...existing.filter((x) => x.id !== normalizedBoard.id)].slice(0, 12);
      localStorage.setItem('dr.jira.pinnedBoards', JSON.stringify(nextPinned));
    } catch {
      /* ignore */
    }
    void loadBoardItems(normalizedBoard, undefined, true);
  };

  const filteredBoardsList = useMemo(() => {
    const q = boardMenuQuery.trim().toLowerCase();
    if (!q) return boards;
    const localMatches = boards.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        (b.projectKey?.toLowerCase().includes(q) ?? false) ||
        (b.projectName?.toLowerCase().includes(q) ?? false) ||
        b.type.toLowerCase().includes(q),
    );
    if (remoteBoards.length === 0) return localMatches;
    const seen = new Set(localMatches.map((b) => b.id));
    return [...localMatches, ...remoteBoards.filter((b) => !seen.has(b.id))];
  }, [boards, remoteBoards, boardMenuQuery]);

  const selectedBoard = boards.find((b) => b.id === selectedBoardId) ?? null;

  const installCommands: Record<InstallOs, { label: string; commands: string[] }> = {
    macos_brew: {
      label: 'macOS (Homebrew)',
      commands: ['brew tap atlassian/homebrew-acli\nbrew install acli', 'acli --version'],
    },
    macos_curl: {
      label: 'macOS (curl)',
      commands: [
        '# Apple Silicon (M1/M2/M3/M4):\ncurl -LO "https://acli.atlassian.com/darwin/latest/acli_darwin_arm64/acli"\nchmod +x ./acli && sudo mv ./acli /usr/local/bin/acli',
        '# Intel Mac:\ncurl -LO "https://acli.atlassian.com/darwin/latest/acli_darwin_amd64/acli"\nchmod +x ./acli && sudo mv ./acli /usr/local/bin/acli',
      ],
    },
    linux: {
      label: 'Linux',
      commands: [
        'curl -LO "https://acli.atlassian.com/linux/latest/acli_linux_amd64/acli"\nchmod +x ./acli && sudo mv ./acli /usr/local/bin/acli',
        'acli --version',
      ],
    },
    windows: {
      label: 'Windows (PowerShell)',
      commands: [
        'Invoke-WebRequest -Uri https://acli.atlassian.com/windows/latest/acli_windows_amd64/acli.exe -OutFile acli.exe',
        '.\\acli.exe --version',
      ],
    },
  };

  const renderFilterBar = (opts: {
    rawItems: JiraIssueItem[];
    query: string;
    onQueryChange: (v: string) => void;
    layout?: ViewLayout;
    onLayoutChange?: (v: ViewLayout) => void;
    allowKanban: boolean;
    isEpicsTab?: boolean;
  }) => {
    const assignees = [...new Set(opts.rawItems.map((i) => i.assignee?.displayName).filter((x): x is string => Boolean(x)))].sort();
    const statuses = [...new Set(opts.rawItems.map((i) => i.status).filter(Boolean))];
    const priorities = [...new Set(opts.rawItems.map((i) => i.priority).filter(Boolean))].sort(
      (a, b) => priorityRank(a) - priorityRank(b),
    );
    const types = [...new Set(opts.rawItems.map((i) => i.issueType).filter(Boolean))].sort();
    const epicsMap = new Map<string, string>();
    for (const i of opts.rawItems) {
      if (i.parentKey && !epicsMap.has(i.parentKey)) {
        epicsMap.set(i.parentKey, i.parentSummary ? `${i.parentKey} · ${i.parentSummary}` : i.parentKey);
      }
    }
    const epics = [...epicsMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const isListView = !opts.allowKanban || opts.layout === 'table';

    const toggleMy = () => {
      const next = assigneeFilter === 'ME' ? 'ALL' : 'ME';
      setAssigneeFilter(next);
      // Jeśli na zakładce Tasks jesteśmy w scope='open' (tylko moje z serwera) i odznaczamy 'My', przełącz na wszystkie w Space
      if (subTab === 'tasks' && next === 'ALL' && scope === 'open') {
        setScope('space_all');
        void loadIssues({ nextScope: 'space_all', spaceKey: activeSpace, refresh: false });
      }
    };

    return (
      <div className="jira-toolbar">
        <button
          type="button"
          className={`jira-my-btn ${assigneeFilter === 'ME' ? 'on' : ''}`}
          aria-pressed={assigneeFilter === 'ME'}
          onClick={toggleMy}
          title={
            lang === 'pl'
              ? 'Szybki filtr: przypisane do mnie (synchronizuje się z filtrem Assigned to)'
              : lang === 'es'
                ? 'Filtro rápido: asignadas a mí (sincronizado con Assigned to)'
                : 'Quick filter: assigned to me (syncs with Assigned to filter)'
          }
        >
          {isHacker ? '[MY]' : '👤'} {lang === 'pl' ? 'Moje' : lang === 'es' ? 'Mías' : 'My'}
        </button>

        <input
          type="search"
          className="jira-search-input"
          value={opts.query}
          onChange={(e) => opts.onQueryChange(e.target.value)}
          placeholder={copy.searchPlaceholder}
        />

        <select
          className="jira-select"
          aria-label="Assigned to"
          value={assigneeFilter}
          onChange={(e) => {
            const val = e.target.value;
            setAssigneeFilter(val);
            if (subTab === 'tasks' && val !== 'ME' && scope === 'open') {
              setScope('space_all');
              void loadIssues({ nextScope: 'space_all', spaceKey: activeSpace, refresh: false });
            }
          }}
        >
          <option value="ALL">
            {lang === 'pl' ? 'Przypisane: Wszyscy' : lang === 'es' ? 'Asignado: Todos' : 'Assigned: All'}
          </option>
          <option value="ME">
            {lang === 'pl' ? '👤 Przypisane do mnie (My)' : lang === 'es' ? '👤 Asignado a mí (My)' : '👤 Assigned to me (My)'}
          </option>
          <option value="UNASSIGNED">{copy.unassigned}</option>
          {assignees.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>

        {statuses.length > 1 && (
          <select
            className="jira-select"
            aria-label="Status"
            value={statusNameFilter}
            onChange={(e) => setStatusNameFilter(e.target.value)}
          >
            <option value="ALL">{copy.allStatuses}</option>
            {statuses.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        )}

        {priorities.length > 1 && (
          <select
            className="jira-select"
            aria-label="Priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="ALL">
              {lang === 'pl' ? 'Priorytet: Wszystkie' : lang === 'es' ? 'Prioridad: Todas' : 'Priority: All'}
            </option>
            {priorities.map((pr) => (
              <option key={pr} value={pr}>
                {pr}
              </option>
            ))}
          </select>
        )}

        {!opts.isEpicsTab && types.length > 1 && (
          <select
            className="jira-select"
            aria-label="Type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="ALL">
              {lang === 'pl' ? 'Typ: Wszystkie' : lang === 'es' ? 'Tipo: Todos' : 'Type: All'}
            </option>
            {types.map((tp) => (
              <option key={tp} value={tp}>
                {tp}
              </option>
            ))}
          </select>
        )}

        {!opts.isEpicsTab && epics.length > 0 && (
          <select
            className="jira-select"
            aria-label="Epic"
            value={epicFilter}
            onChange={(e) => setEpicFilter(e.target.value)}
          >
            <option value="ALL">
              {lang === 'pl' ? 'Epic: Wszystkie' : lang === 'es' ? 'Epic: Todos' : 'Epic: All'}
            </option>
            <option value="NONE">
              {lang === 'pl' ? 'Bez Epika' : lang === 'es' ? 'Sin Epic' : 'No Epic'}
            </option>
            {epics.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        )}

        <select
          className="jira-select"
          aria-label="Order by"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as JiraSortBy)}
        >
          <option value="updated">
            {lang === 'pl' ? 'Sortuj: Aktualizacja ↓' : lang === 'es' ? 'Orden: Actualizado ↓' : 'Order: Updated ↓'}
          </option>
          <option value="priority">
            {lang === 'pl' ? 'Sortuj: Priorytet ↑' : lang === 'es' ? 'Orden: Prioridad ↑' : 'Order: Priority ↑'}
          </option>
          <option value="created">
            {lang === 'pl' ? 'Sortuj: Utworzono ↓' : lang === 'es' ? 'Orden: Creado ↓' : 'Order: Created ↓'}
          </option>
          <option value="status">
            {lang === 'pl' ? 'Sortuj: Status' : lang === 'es' ? 'Orden: Estado' : 'Order: Status'}
          </option>
          <option value="key">
            {lang === 'pl' ? 'Sortuj: Klucz' : lang === 'es' ? 'Orden: Clave' : 'Order: Key'}
          </option>
        </select>

        {isListView && (
          <select
            className="jira-select"
            aria-label="Group by"
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as JiraGroupBy)}
          >
            <option value="none">
              {lang === 'pl' ? 'Grupuj: Brak' : lang === 'es' ? 'Agrupar: Ninguno' : 'Group: None'}
            </option>
            <option value="status">
              {lang === 'pl' ? 'Grupuj: Status' : lang === 'es' ? 'Agrupar: Estado' : 'Group: Status'}
            </option>
            <option value="assignee">
              {lang === 'pl' ? 'Grupuj: Przypisane' : lang === 'es' ? 'Agrupar: Asignado' : 'Group: Assignee'}
            </option>
            <option value="priority">
              {lang === 'pl' ? 'Grupuj: Priorytet' : lang === 'es' ? 'Agrupar: Prioridad' : 'Group: Priority'}
            </option>
            {!opts.isEpicsTab && (
              <option value="type">
                {lang === 'pl' ? 'Grupuj: Typ' : lang === 'es' ? 'Agrupar: Tipo' : 'Group: Type'}
              </option>
            )}
            {!opts.isEpicsTab && (
              <option value="epic">
                {lang === 'pl' ? 'Grupuj: Epic' : lang === 'es' ? 'Agrupar: Epic' : 'Group: Epic'}
              </option>
            )}
          </select>
        )}

        {hasActiveFilters && (
          <button type="button" className="jira-copy-btn" onClick={resetFilters}>
            ✕ {lang === 'pl' ? 'Wyczyść' : lang === 'es' ? 'Limpiar' : 'Reset'}
          </button>
        )}

        {opts.allowKanban && opts.onLayoutChange && (
          <div className="jira-layout-toggle">
            <button
              type="button"
              className={opts.layout === 'table' ? 'on' : ''}
              onClick={() => opts.onLayoutChange?.('table')}
            >
              ☰ {copy.layoutTable}
            </button>
            <button
              type="button"
              className={opts.layout === 'kanban' ? 'on' : ''}
              onClick={() => opts.onLayoutChange?.('kanban')}
            >
              ▥ {copy.layoutKanban}
            </button>
          </div>
        )}
      </div>
    );
  };

  const resolveIssueUrl = (item: JiraIssueItem): string => {
    if (status?.siteUrl && (!item.url || item.url.includes('atl-paas.net') || item.url.includes('api.atlassian.com'))) {
      return `${status.siteUrl}/browse/${encodeURIComponent(item.key)}`;
    }
    return item.url || (status?.siteUrl ? `${status.siteUrl}/browse/${encodeURIComponent(item.key)}` : '');
  };

  const resolveBoardUrl = (board: JiraBoardItem): string => {
    const pk = board.projectKey || activeSpace;
    if (status?.siteUrl && (!board.url || board.url.includes('atl-paas.net') || board.url.includes('api.atlassian.com'))) {
      return pk
        ? `${status.siteUrl}/jira/software/c/projects/${encodeURIComponent(pk)}/boards/${board.id}`
        : `${status.siteUrl}/secure/RapidBoard.jspa?rapidView=${board.id}`;
    }
    return board.url;
  };

  const renderIssueRows = (items: JiraIssueItem[]) =>
    items.map((item) => {
      const prio = priorityMeta(item.priority);
      return (
        <tr key={item.key} className="jira-row" onClick={() => void openIssuePreview(item)}>
          <td className="jira-cell-key">
            <span className="jira-type-ico" title={item.issueType}>
              {issueTypeEmoji(item.issueType, isHacker)}
            </span>
            <span className="jira-key-code">{item.key}</span>
          </td>
          <td className="jira-cell-summary">
            <div className="jira-summary-text">{item.summary}</div>
            {(item.labels.length > 0 || item.parentKey) && (
              <div className="jira-meta-chips">
                {item.parentKey && (
                  <span className="jira-parent-chip" title={item.parentSummary}>
                    {isHacker ? '[EPC]' : '⚡'} {item.parentKey}
                  </span>
                )}
                {item.labels.slice(0, 4).map((lb) => (
                  <span key={lb} className="jira-label-chip">
                    {lb}
                  </span>
                ))}
              </div>
            )}
          </td>
          <td>
            <span className={`jira-status-pill ${statusCategoryClass(item.statusCategory)}`}>{item.status}</span>
          </td>
          <td>
            <span className={`jira-prio-pill ${prio.cls}`}>
              {!isHacker && <span aria-hidden>{prio.icon}</span>} {item.priority}
            </span>
          </td>
          <td className="jira-cell-assignee">
            {item.assignee ? (
              <span className="jira-assignee-pill">
                {item.assignee.avatarUrl && <img src={item.assignee.avatarUrl} alt="" className="jira-avatar" />}
                <span>{item.assignee.displayName}</span>
              </span>
            ) : (
              <span className="jira-muted">{copy.unassigned}</span>
            )}
          </td>
          <td className="jira-cell-updated">{relativeTime(item.updatedAt, lang)}</td>
          <td className="jira-col-action" onClick={(e) => e.stopPropagation()}>
            {resolveIssueUrl(item) && (
              <a
                href={resolveIssueUrl(item)}
                target="_blank"
                rel="noopener noreferrer"
                className="jira-ext-btn"
                title={`${copy.openInJira} (${item.key})`}
              >
                ↗
              </a>
            )}
          </td>
        </tr>
      );
    });

  const renderIssueTable = (items: JiraIssueItem[]) => {
    const visible = items.slice(0, 30);
    if (visible.length === 0) {
      return <div className="jira-empty">{copy.emptyTasks}</div>;
    }

    if (groupBy !== 'none') {
      const groups = new Map<string, JiraIssueItem[]>();
      for (const item of visible) {
        const key =
          groupBy === 'status'
            ? item.status
            : groupBy === 'assignee'
              ? item.assignee?.displayName ?? copy.unassigned
              : groupBy === 'priority'
                ? item.priority
                : groupBy === 'type'
                  ? item.issueType
                  : item.parentKey
                    ? item.parentSummary
                      ? `${item.parentKey} · ${item.parentSummary}`
                      : item.parentKey
                    : lang === 'pl'
                      ? 'Bez Epika'
                      : lang === 'es'
                        ? 'Sin Epic'
                        : 'No Epic';
        const bucket = groups.get(key);
        if (bucket) bucket.push(item);
        else groups.set(key, [item]);
      }

      return (
        <div className="jira-grouped-lists">
          {[...groups.entries()].map(([groupTitle, groupItems]) => (
            <div key={groupTitle} className="jira-group-section">
              <div className="jira-group-head">
                <strong>{groupTitle}</strong>
                <span className="jira-kanban-col-count">{groupItems.length}</span>
              </div>
              <div className="jira-table-wrap">
                <table className="jira-table">
                  <thead>
                    <tr>
                      <th>{copy.colKey}</th>
                      <th>{copy.colSummary}</th>
                      <th>{copy.colStatus}</th>
                      <th>{copy.colPriority}</th>
                      <th>{copy.colAssignee}</th>
                      <th>{copy.colUpdated}</th>
                      <th className="jira-col-action">{copy.colAction}</th>
                    </tr>
                  </thead>
                  <tbody>{renderIssueRows(groupItems)}</tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="jira-table-wrap">
        <table className="jira-table">
          <thead>
            <tr>
              <th>{copy.colKey}</th>
              <th>{copy.colSummary}</th>
              <th>{copy.colStatus}</th>
              <th>{copy.colPriority}</th>
              <th>{copy.colAssignee}</th>
              <th>{copy.colUpdated}</th>
              <th className="jira-col-action">{copy.colAction}</th>
            </tr>
          </thead>
          <tbody>{renderIssueRows(visible)}</tbody>
        </table>
      </div>
    );
  };

  const renderKanban = (columns: Array<{ status: string; category: JiraStatusCategory; items: JiraIssueItem[] }>) => {
    if (columns.length === 0) {
      return <div className="jira-empty">{copy.emptyTasks}</div>;
    }
    return (
      <div className="jira-kanban">
        {columns.map((col) => (
          <div key={col.status} className={`jira-kanban-col ${statusCategoryClass(col.category)}`}>
            <div className="jira-kanban-col-head">
              <span className={`jira-status-dot ${statusCategoryClass(col.category)}`} />
              <span className="jira-kanban-col-title">{col.status}</span>
              <span className="jira-kanban-col-count">{col.items.length}</span>
            </div>
            <div className="jira-kanban-cards">
              {col.items.map((item) => {
                const prio = priorityMeta(item.priority);
                return (
                  <div
                    key={item.key}
                    className="jira-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => void openIssuePreview(item)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void openIssuePreview(item);
                      }
                    }}
                  >
                    <div className="jira-card-top">
                      <span className="jira-card-key">
                        <span title={item.issueType}>{issueTypeEmoji(item.issueType, isHacker)}</span>{' '}
                        {item.key}
                      </span>
                      {resolveIssueUrl(item) && (
                        <a
                          href={resolveIssueUrl(item)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="jira-card-ext"
                          title={copy.openInJira}
                          onClick={(e) => e.stopPropagation()}
                        >
                          ↗
                        </a>
                      )}
                    </div>
                    <div className="jira-card-summary">{item.summary}</div>
                    {item.labels.length > 0 && (
                      <div className="jira-meta-chips">
                        {item.labels.slice(0, 3).map((lb) => (
                          <span key={lb} className="jira-label-chip">
                            {lb}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="jira-card-foot">
                      <span className={`jira-prio-pill ${prio.cls}`}>
                        {!isHacker && <span aria-hidden>{prio.icon}</span>} {item.priority}
                      </span>
                      <span className="jira-card-assignee">
                        {item.assignee?.displayName ?? copy.unassigned}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <section className={`my-prs-board jira-board ${focused ? 'focused' : ''}`}>
      <div className="my-prs-shell jira-shell">
        <header className="my-prs-head jira-head">
          <div className="my-prs-head-left">
            <div className="my-prs-title-row">
              <h2>
                {isHacker ? '[JIRA] ' : <JiraIcon size={22} />}
                {copy.title}
              </h2>
              <span className="jira-readonly-badge">{copy.readOnlyBadge}</span>
              {status?.site && status.siteUrl && (
                <a
                  href={status.siteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="jira-site-pill"
                  title={copy.openJiraSite}
                >
                  <span className="jira-live-dot" />
                  {status.site} ↗
                </a>
              )}
              {status?.email && <span className="viewer-pill">{status.email}</span>}
            </div>
            <p className="my-prs-sub">{copy.subtitle}</p>
          </div>

          <div className="my-prs-head-actions jira-head-actions">
            {(() => {
              const activeFetchedAt =
                subTab === 'boards' || subTab === 'sprints'
                  ? boardItemsData?.fetchedAt
                  : subTab === 'setup'
                    ? status?.checkedAt
                    : issuesData?.fetchedAt;
              if (!activeFetchedAt) return null;
              const ageMs = Date.now() - new Date(activeFetchedAt).getTime();
              const leftSec = Math.max(0, Math.ceil((JIRA_CACHE_TTL_MS - ageMs) / 1000));
              const fmtLeft =
                leftSec >= 60 ? `${Math.floor(leftSec / 60)}m ${leftSec % 60}s` : `${leftSec}s`;
              return (
                <span
                  className={`my-prs-synced ${leftSec > 0 ? 'cached' : ''}`}
                  title={new Date(activeFetchedAt).toLocaleString()}
                >
                  {leftSec > 0 ? `⚡ cache ${fmtLeft}` : relativeTime(activeFetchedAt, lang)}
                </span>
              );
            })()}
            <button
              type="button"
              className="my-prs-btn refresh"
              disabled={checkingStatus || loadingIssues || loadingBoards || loadingBoardItems}
              onClick={() => {
                if (subTab === 'setup') {
                  void checkStatus(true);
                } else if (subTab === 'boards' || subTab === 'sprints') {
                  void loadBoards(true);
                } else if (subTab === 'backlog') {
                  void loadIssues({ nextScope: 'backlog', refresh: true });
                } else if (subTab === 'epics') {
                  void loadIssues({ nextScope: 'epics', refresh: true });
                } else {
                  void loadIssues({ refresh: true });
                }
              }}
            >
              <span
                className={checkingStatus || loadingIssues || loadingBoards || loadingBoardItems ? 'spin-inline' : ''}
                aria-hidden
              >
                ↻
              </span>
              {checkingStatus || loadingIssues || loadingBoards || loadingBoardItems
                ? copy.refreshing
                : copy.refresh}
            </button>
            {status?.siteUrl && (
              <a
                href={status.siteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="jira-btn secondary"
              >
                <JiraIcon size={14} />
                {copy.openJiraSite} ↗
              </a>
            )}
            <button
              type="button"
              className={`jira-btn secondary ${subTab === 'setup' ? 'on' : ''}`}
              aria-pressed={subTab === 'setup'}
              onClick={() => setSubTab((cur) => (cur === 'setup' && isConnected ? 'tasks' : 'setup'))}
              title={copy.tabSetup}
            >
              {isHacker ? '[CLI]' : '🛠️'} {copy.tabSetup}
              <span className={`jira-setup-dot ${isConnected ? 'ok' : 'warn'}`} />
            </button>
            <button
              type="button"
              className="jira-btn secondary"
              onClick={() => setFocused((v) => !v)}
              title={focused ? copy.focusCollapse : copy.focusExpand}
            >
              {focused ? '⤡' : '⤢'}
            </button>
          </div>
        </header>

        {/* ===== LAYER 1: SPACE BAR (Pinned Spaces od lewej do prawej + "+ Add Space") ===== */}
        {isConnected && (
          <div className="jira-space-bar" role="tablist" aria-label="Jira Spaces">
            {pinnedSpaces.map((sp) => (
              <div
                key={sp.key}
                className={`jira-space-tab-wrap ${activeSpace === sp.key ? 'on' : ''}`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSpace === sp.key}
                  className={`jira-space-tab ${activeSpace === sp.key ? 'on' : ''}`}
                  onClick={() => selectSpace(sp.key)}
                  title={`${sp.key} · ${sp.name}`}
                >
                  <span className="jira-space-key">{sp.key}</span>
                  {sp.name && sp.name !== sp.key && (
                    <span className="jira-space-name">{sp.name}</span>
                  )}
                </button>
                <button
                  type="button"
                  className="jira-space-remove"
                  aria-label={`Remove ${sp.key}`}
                  title={lang === 'pl' ? 'Odepnij space' : lang === 'es' ? 'Quitar space' : 'Unpin space'}
                  onClick={() => removeSpace(sp.key)}
                >
                  ×
                </button>
              </div>
            ))}

            <div className="jira-add-space-wrap" ref={spaceMenuRef}>
              <button
                type="button"
                className={`jira-add-space-btn ${spaceMenuOpen ? 'open' : ''}`}
                onClick={() => setSpaceMenuOpen((v) => !v)}
              >
                + {lang === 'pl' ? 'Dodaj Space' : lang === 'es' ? 'Añadir Space' : 'Add Space'}
              </button>

              {spaceMenuOpen && (
                <div className="jira-board-dropdown-menu jira-space-dropdown" role="listbox">
                  <div className="jira-board-dropdown-search" style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="search"
                      autoFocus
                      value={spaceMenuQuery}
                      onChange={(e) => setSpaceMenuQuery(e.target.value)}
                      placeholder={
                        lang === 'pl'
                          ? 'Szukaj space (np. PAY, Payments)…'
                          : lang === 'es'
                            ? 'Buscar space (ej. PAY, Payments)…'
                            : 'Search space (e.g. PAY, Payments)…'
                      }
                    />
                    <button
                      type="button"
                      className="jira-copy-btn"
                      disabled={loadingSpaces}
                      title={copy.refresh}
                      onClick={() => void loadAvailableSpaces(true)}
                    >
                      {loadingSpaces ? '…' : '↻'}
                    </button>
                  </div>
                  <div className="jira-board-dropdown-list">
                    {loadingSpaces && availableSpaces.length === 0 && (
                      <div className="jira-board-dropdown-empty">{copy.refreshing}</div>
                    )}
                    {!loadingSpaces && filteredAvailableSpaces.length === 0 && (
                      <div className="jira-board-dropdown-empty">
                        {lang === 'pl' ? 'Brak pasujących spaces' : lang === 'es' ? 'Sin resultados' : 'No matching spaces'}
                      </div>
                    )}
                    {filteredAvailableSpaces.map((p) => {
                      const already = pinnedSpaces.some((x) => x.key === p.key);
                      return (
                        <button
                          key={p.key}
                          type="button"
                          role="option"
                          aria-selected={activeSpace === p.key}
                          className={`jira-board-dropdown-item ${activeSpace === p.key ? 'on' : ''}`}
                          onClick={() => addSpace(p)}
                        >
                          <span className="jira-board-dropdown-item-name">
                            <strong className="jira-board-proj">{p.key}</strong> · {p.name}
                          </span>
                          {already && <span className="jira-board-type">✓</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ===== LAYER 2: TABS W RAMACH WYBRANEGO SPACE ===== */}
        {isConnected && Boolean(activeSpace) && (
          <div className="jira-subnav" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'tasks'}
              className={`jira-sub-btn ${subTab === 'tasks' ? 'on' : ''}`}
              onClick={() => switchSubTab('tasks')}
            >
              {isHacker ? '[TSK] ' : '☑️ '}
              {copy.tabTasks}
              {subTab === 'tasks' && issuesData && <span className="jira-sub-badge">{issuesData.counts.total}</span>}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'boards'}
              className={`jira-sub-btn ${subTab === 'boards' ? 'on' : ''}`}
              onClick={() => switchSubTab('boards')}
            >
              {isHacker ? '[BRD] ' : '🗂️ '}
              {copy.tabBoards}
              {boards.length > 0 && <span className="jira-sub-badge">{boards.length}</span>}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'sprints'}
              className={`jira-sub-btn ${subTab === 'sprints' ? 'on' : ''}`}
              onClick={() => switchSubTab('sprints')}
            >
              {isHacker ? '[SPR] ' : '🏃 '}
              {copy.tabSprints}
              {boardItemsData && boardItemsData.sprints.length > 0 && (
                <span className="jira-sub-badge">{boardItemsData.sprints.length}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'backlog'}
              className={`jira-sub-btn ${subTab === 'backlog' ? 'on' : ''}`}
              onClick={() => switchSubTab('backlog')}
            >
              {isHacker ? '[BKL] ' : '📥 '}
              {copy.tabBacklog}
              {subTab === 'backlog' && issuesData && <span className="jira-sub-badge">{issuesData.counts.total}</span>}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'epics'}
              className={`jira-sub-btn ${subTab === 'epics' ? 'on' : ''}`}
              onClick={() => switchSubTab('epics')}
            >
              {isHacker ? '[EPC] ' : '⚡ '}
              {copy.tabEpics}
              {subTab === 'epics' && issuesData && <span className="jira-sub-badge">{issuesData.counts.total}</span>}
            </button>
          </div>
        )}

        {/* ===== EMPTY STATE GDY NIE DODANO JESZCZE ŻADNEGO SPACE ===== */}
        {isConnected && subTab !== 'setup' && !activeSpace && (
          <div className="jira-empty">
            <p style={{ margin: '0 0 12px' }}>
              {lang === 'pl'
                ? 'Dodaj swój pierwszy Space (projekt Jira), aby zobaczyć Tasks, Sprints, Backlog, Epics i Boards.'
                : lang === 'es'
                  ? 'Añade tu primer Space (proyecto de Jira) para ver Tasks, Sprints, Backlog, Epics y Boards.'
                  : 'Add your first Space (Jira project) to view Tasks, Sprints, Backlog, Epics & Boards.'}
            </p>
            <button
              type="button"
              className="jira-btn primary"
              onClick={() => setSpaceMenuOpen(true)}
            >
              + {lang === 'pl' ? 'Dodaj Space' : lang === 'es' ? 'Añadir Space' : 'Add Space'}
            </button>
          </div>
        )}

        {/* ===== TAB: CLI SETUP GUIDE ===== */}
        {subTab === 'setup' && (
          <div className="jira-setup-wrap">
            <div className={`jira-setup-banner ${isConnected ? 'ok' : 'warn'}`}>
              <div className="jira-setup-banner-text">
                <strong>
                  {isConnected ? `✅ ${copy.setupBannerReady}` : `🛠️ ${copy.setupBannerTitle}`}
                </strong>
                <p>
                  {isConnected
                    ? `${status?.site ?? 'Jira Cloud'}${status?.email ? ` · ${status.email}` : ''}${status?.version ? ` · acli ${status.version}` : ''}`
                    : !status?.installed
                      ? copy.setupBannerNotInstalled
                      : copy.setupBannerNotAuth}
                </p>
              </div>
              <div className="jira-setup-banner-actions">
                <button
                  type="button"
                  className="jira-btn primary"
                  disabled={checkingStatus}
                  onClick={() => {
                    void checkStatus(true).then((s) => {
                      if (s?.installed && s.authenticated) {
                        toast(`✅ ${copy.setupBannerReady}`, 'ok');
                        void loadIssues({ nextScope: 'open', refresh: true });
                      }
                    });
                  }}
                >
                  {checkingStatus ? copy.checkingBtn : `↻ ${copy.recheckBtn}`}
                </button>
                {isConnected && (
                  <button
                    type="button"
                    className="jira-btn secondary"
                    onClick={() => {
                      setSubTab('tasks');
                      if (!issuesData) void loadIssues({ nextScope: 'open', refresh: false });
                    }}
                  >
                    {copy.goToTasksBtn}
                  </button>
                )}
              </div>
            </div>

            <div className="jira-setup-steps">
              {/* STEP 1 */}
              <div className={`jira-step-card ${status?.installed ? 'done' : ''}`}>
                <div className="jira-step-head">
                  <h3>{copy.step1Title}</h3>
                  <span className={`jira-step-pill ${status?.installed ? 'ok' : 'pending'}`}>
                    {status?.installed
                      ? `✓ ${copy.statusInstalled}${status.version ? ` (${status.version})` : ''}`
                      : `○ ${copy.statusMissing}`}
                  </span>
                </div>
                <p className="jira-step-desc">{copy.step1Desc}</p>

                <div className="jira-os-tabs">
                  {(Object.keys(installCommands) as InstallOs[]).map((osKey) => (
                    <button
                      key={osKey}
                      type="button"
                      className={`jira-os-btn ${installOs === osKey ? 'on' : ''}`}
                      onClick={() => setInstallOs(osKey)}
                    >
                      {installCommands[osKey].label}
                    </button>
                  ))}
                  <a
                    href={OFFICIAL_INSTALL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="jira-docs-link"
                  >
                    {copy.officialDocsBtn}
                  </a>
                </div>

                <div className="jira-cmd-list">
                  {installCommands[installOs].commands.map((cmd, idx) => (
                    <div key={idx} className="jira-cmd-box">
                      <pre>
                        <code>{cmd}</code>
                      </pre>
                      <button type="button" className="jira-copy-btn" onClick={() => copyText(cmd)}>
                        {copy.copyCmd}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* STEP 2 */}
              <div className={`jira-step-card ${status?.authenticated ? 'done' : ''}`}>
                <div className="jira-step-head">
                  <h3>{copy.step2Title}</h3>
                  <span className={`jira-step-pill ${status?.authenticated ? 'ok' : 'pending'}`}>
                    {status?.authenticated ? `✓ ${copy.statusAuthOk}` : `○ ${copy.statusAuthNo}`}
                  </span>
                </div>
                <p className="jira-step-desc">{copy.step2Desc}</p>

                <div className="jira-auth-option">
                  <div className="jira-auth-option-head">
                    <strong>{copy.authWebLabel}</strong>
                  </div>
                  <div className="jira-cmd-box">
                    <pre>
                      <code>acli jira auth login --web</code>
                    </pre>
                    <button
                      type="button"
                      className="jira-copy-btn"
                      onClick={() => copyText('acli jira auth login --web')}
                    >
                      {copy.copyCmd}
                    </button>
                  </div>
                </div>

                <div className="jira-auth-option">
                  <div className="jira-auth-option-head">
                    <strong>{copy.authTokenLabel}</strong>
                    <a
                      href={ATLASSIAN_TOKEN_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="jira-docs-link"
                    >
                      {copy.createTokenLink}
                    </a>
                  </div>
                  <div className="jira-cmd-box">
                    <pre>
                      <code>
                        {'echo "<API_TOKEN>" | acli jira auth login --site "your-site.atlassian.net" --email "you@company.com" --token'}
                      </code>
                    </pre>
                    <button
                      type="button"
                      className="jira-copy-btn"
                      onClick={() =>
                        copyText(
                          'echo "<API_TOKEN>" | acli jira auth login --site "your-site.atlassian.net" --email "you@company.com" --token',
                        )
                      }
                    >
                      {copy.copyCmd}
                    </button>
                  </div>
                </div>
              </div>

              {/* STEP 3 */}
              <div className={`jira-step-card ${isConnected ? 'done' : ''}`}>
                <div className="jira-step-head">
                  <h3>{copy.step3Title}</h3>
                </div>
                <p className="jira-step-desc">{copy.step3Desc}</p>
                <div className="jira-cmd-box">
                  <pre>
                    <code>acli jira auth status</code>
                  </pre>
                  <button
                    type="button"
                    className="jira-copy-btn"
                    onClick={() => copyText('acli jira auth status')}
                  >
                    {copy.copyCmd}
                  </button>
                </div>
                {(status?.rawStatus || status?.error) && (
                  <div className="jira-diag-box">
                    <div className="jira-diag-label">{copy.diagLabel}</div>
                    <pre>{status.rawStatus || status.error}</pre>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ===== TABS: TASKS / BACKLOG / EPICS ===== */}
        {Boolean(activeSpace) && (subTab === 'tasks' || subTab === 'backlog' || subTab === 'epics') && isConnected && (
          <div className="jira-tasks-wrap">
            {renderFilterBar({
              rawItems: issuesData?.items ?? [],
              query: search,
              onQueryChange: setSearch,
              layout: taskLayout,
              onLayoutChange: setTaskLayout,
              allowKanban: true,
              isEpicsTab: subTab === 'epics',
            })}

            {issuesErr && <div className="jira-error-box">⚠️ {issuesErr}</div>}

            {loadingIssues && !issuesData ? (
              <div className="jira-loading">{copy.refreshing}</div>
            ) : taskLayout === 'kanban' ? (
              renderKanban(taskKanbanColumns)
            ) : (
              renderIssueTable(filteredIssues)
            )}
          </div>
        )}

        {/* ===== TABS: SPRINTS & BOARDS ===== */}
        {Boolean(activeSpace) && (subTab === 'sprints' || subTab === 'boards') && isConnected && (
          <div className="jira-boards-wrap">
            {boardsErr && <div className="jira-error-box">⚠️ {boardsErr}</div>}

            {loadingBoards && boards.length === 0 ? (
              <div className="jira-loading">{copy.refreshing}</div>
            ) : boards.length === 0 ? (
              <div className="jira-empty">{copy.emptyBoards}</div>
            ) : (
              <>
                <div className="jira-board-header-bar">
                  <div className="jira-board-dropdown-wrap" ref={boardMenuRef}>
                    <button
                      type="button"
                      className={`jira-board-dropdown-trigger ${boardMenuOpen ? 'open' : ''}`}
                      aria-haspopup="listbox"
                      aria-expanded={boardMenuOpen}
                      onClick={() => setBoardMenuOpen((v) => !v)}
                    >
                      <span className="jira-board-dropdown-label">
                        <span className="jira-board-dropdown-k">
                          {lang === 'pl' ? 'Board' : lang === 'es' ? 'Tablero' : 'Board'} ({boards.length})
                        </span>
                        <span className="jira-board-dropdown-val">
                          <strong>{selectedBoard?.name ?? copy.selectBoard}</strong>
                          {selectedBoard && (
                            <span className={`jira-board-type type-${selectedBoard.type}`}>
                              {selectedBoard.type === 'scrum'
                                ? copy.boardTypeScrum
                                : selectedBoard.type === 'kanban'
                                  ? copy.boardTypeKanban
                                  : copy.boardTypeSimple}
                            </span>
                          )}
                          {selectedBoard?.projectKey && (
                            <span className="jira-board-proj">{selectedBoard.projectKey}</span>
                          )}
                        </span>
                      </span>
                      <span className="jira-board-dropdown-caret" aria-hidden>
                        {boardMenuOpen ? '▴' : '▾'}
                      </span>
                    </button>

                    {boardMenuOpen && (
                      <div className="jira-board-dropdown-menu" role="listbox">
                        <div className="jira-board-dropdown-search">
                          <input
                            type="search"
                            autoFocus
                            value={boardMenuQuery}
                            onChange={(e) => setBoardMenuQuery(e.target.value)}
                            placeholder={
                              lang === 'pl'
                                ? 'Nazwa, klucz projektu (np. PAY), ID (42) lub URL boardu…'
                                : lang === 'es'
                                  ? 'Nombre, proyecto (ej. PAY), ID (42) o URL del tablero…'
                                  : 'Name, project key (e.g. PAY), ID (42) or board URL…'
                            }
                          />
                        </div>
                        <div className="jira-board-dropdown-list">
                          {searchingRemoteBoards && (
                            <div className="jira-board-dropdown-empty">
                              {lang === 'pl' ? 'Szukam w Jira…' : lang === 'es' ? 'Buscando en Jira…' : 'Searching Jira…'}
                            </div>
                          )}
                          {!searchingRemoteBoards && filteredBoardsList.length === 0 ? (
                            <div className="jira-board-dropdown-empty">
                              {lang === 'pl' ? 'Brak pasujących boardów' : lang === 'es' ? 'Sin resultados' : 'No matching boards'}
                            </div>
                          ) : (
                            filteredBoardsList.map((b) => (
                              <button
                                key={b.id}
                                type="button"
                                role="option"
                                aria-selected={selectedBoardId === b.id}
                                className={`jira-board-dropdown-item ${selectedBoardId === b.id ? 'on' : ''}`}
                                onClick={() => selectBoard(b)}
                              >
                                <span className="jira-board-dropdown-item-name">{b.name}</span>
                                <span className="jira-board-dropdown-item-meta">
                                  {b.projectKey && <span className="jira-board-proj">{b.projectKey}</span>}
                                  <span className={`jira-board-type type-${b.type}`}>
                                    {b.type === 'scrum'
                                      ? copy.boardTypeScrum
                                      : b.type === 'kanban'
                                        ? copy.boardTypeKanban
                                        : copy.boardTypeSimple}
                                  </span>
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {selectedBoard && (
                    <div className="jira-board-header-controls">
                      {subTab === 'boards' && (
                        <span className="jira-board-source-note">
                          {boardItemsData?.source === 'sprint'
                            ? copy.sprintSourceNote
                            : copy.kanbanFallbackNote}
                        </span>
                      )}
                      {subTab === 'boards' && boardItemsData && boardItemsData.sprints.length > 0 && (
                        <label className="jira-sprint-picker">
                          <span>{copy.sprintLabel}:</span>
                          <select
                            className="jira-select"
                            value={boardItemsData.selectedSprintId ?? ''}
                            onChange={(e) => {
                              const spId = Number(e.target.value);
                              if (spId > 0) void loadBoardItems(selectedBoard, spId, false);
                            }}
                          >
                            {boardItemsData.sprints.map((sp) => (
                              <option key={sp.id} value={sp.id}>
                                {sp.state === 'active' ? '● ' : ''}
                                {sp.name} ({sp.state})
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {resolveBoardUrl(selectedBoard) && (
                        <a
                          href={resolveBoardUrl(selectedBoard)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="jira-btn secondary"
                        >
                          <JiraIcon size={14} />
                          {copy.openBoardInJira} ↗
                        </a>
                      )}
                    </div>
                  )}
                </div>

                {subTab === 'sprints' && boardItemsData && (
                  boardItemsData.sprints.length > 0 ? (
                    <>
                      <div className="jira-sprint-history">
                        <div className="jira-sprint-history-head">
                          <strong>
                            {lang === 'pl'
                              ? `Historia sprintów (${boardItemsData.sprints.length})`
                              : lang === 'es'
                                ? `Historial de sprints (${boardItemsData.sprints.length})`
                                : `Sprint History (${boardItemsData.sprints.length})`}
                          </strong>
                          <span className="jira-board-source-note">
                            {lang === 'pl'
                              ? 'Aktywny na górze · od najnowszych do najstarszych'
                              : lang === 'es'
                                ? 'Activo arriba · del más reciente al más antiguo'
                                : 'Active on top · newest to oldest'}
                          </span>
                        </div>
                        <div className="jira-sprint-history-list" role="listbox" aria-label="Sprint History">
                          {boardItemsData.sprints.map((sp) => {
                            const isSelected = boardItemsData.selectedSprintId === sp.id;
                            const stateCls =
                              sp.state === 'active'
                                ? 'st-active'
                                : sp.state === 'closed'
                                  ? 'st-closed'
                                  : 'st-future';
                            const stateLabel =
                              sp.state === 'active'
                                ? lang === 'pl'
                                  ? 'Aktywny'
                                  : lang === 'es'
                                    ? 'Activo'
                                    : 'Active'
                                : sp.state === 'closed'
                                  ? lang === 'pl'
                                    ? 'Zakończony'
                                    : lang === 'es'
                                      ? 'Cerrado'
                                      : 'Closed'
                                  : lang === 'pl'
                                    ? 'Planowany'
                                    : lang === 'es'
                                      ? 'Futuro'
                                      : 'Future';
                            return (
                              <button
                                key={sp.id}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                className={`jira-sprint-row compact ${stateCls} ${isSelected ? 'on' : ''}`}
                                onClick={() => selectedBoard && void loadBoardItems(selectedBoard, sp.id, false)}
                              >
                                <div className="jira-sprint-row-main">
                                  <span className={`jira-sprint-badge ${stateCls}`}>
                                    {sp.state === 'active' ? '● ' : ''}
                                    {stateLabel}
                                  </span>
                                  <span className="jira-sprint-row-name">{sp.name}</span>
                                  {sp.startDate && sp.endDate && (
                                    <span className="jira-sprint-row-dates">
                                      {sp.startDate.slice(0, 10)} → {sp.endDate.slice(0, 10)}
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {(() => {
                        const sp = boardItemsData.sprints.find((s) => s.id === boardItemsData.selectedSprintId);
                        if (!sp) return null;
                        const stateCls =
                          sp.state === 'active'
                            ? 'st-active'
                            : sp.state === 'closed'
                              ? 'st-closed'
                              : 'st-future';
                        const stateLabel =
                          sp.state === 'active'
                            ? lang === 'pl'
                              ? 'Aktywny'
                              : lang === 'es'
                                ? 'Activo'
                                : 'Active'
                            : sp.state === 'closed'
                              ? lang === 'pl'
                                ? 'Zakończony'
                                : lang === 'es'
                                  ? 'Cerrado'
                                  : 'Closed'
                              : lang === 'pl'
                                ? 'Planowany'
                                : lang === 'es'
                                  ? 'Futuro'
                                  : 'Future';
                        const goalLines = (sp.goal ?? '')
                          .split(/\r?\n/)
                          .map((l) => l.trim())
                          .filter(Boolean);
                        return (
                          <div className="jira-sprint-summary-card">
                            <div className="jira-sprint-summary-top">
                              <div className="jira-sprint-summary-title">
                                <span className={`jira-sprint-badge ${stateCls}`}>
                                  {sp.state === 'active' ? '● ' : ''}
                                  {stateLabel}
                                </span>
                                <h3>{sp.name}</h3>
                                {sp.startDate && sp.endDate && (
                                  <span className="jira-sprint-row-dates">
                                    📅 {sp.startDate.slice(0, 10)} → {sp.endDate.slice(0, 10)}
                                  </span>
                                )}
                              </div>
                              <div className="jira-sprint-summary-stats">
                                <span className="jira-sprint-stat">
                                  {copy.kpiAll}: <strong>{boardItemsData.counts.total}</strong>
                                </span>
                                <span className="jira-sprint-stat cat-todo">
                                  {copy.kpiTodo}: <strong>{boardItemsData.counts.todo}</strong>
                                </span>
                                <span className="jira-sprint-stat cat-progress">
                                  {copy.kpiProgress}: <strong>{boardItemsData.counts.inProgress}</strong>
                                </span>
                                <span className="jira-sprint-stat cat-done">
                                  {copy.kpiDone}: <strong>{boardItemsData.counts.done}</strong>
                                </span>
                              </div>
                            </div>
                            {goalLines.length > 0 && (
                              <div className="jira-sprint-goal-box">
                                <div className="jira-sprint-goal-label">🎯 {copy.sprintGoal}</div>
                                {goalLines.length > 1 ? (
                                  <ul className="jira-sprint-goal-list">
                                    {goalLines.map((line, i) => (
                                      <li key={i}>{line.replace(/^[-*•]\s+/, '')}</li>
                                    ))}
                                  </ul>
                                ) : (
                                  <p className="jira-sprint-goal-text">{goalLines[0]}</p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    <div className="jira-board-source-note">{copy.noSprints}</div>
                  )
                )}

                {renderFilterBar({
                  rawItems: boardItemsData?.items ?? [],
                  query: boardSearch,
                  onQueryChange: setBoardSearch,
                  layout: boardLayout,
                  onLayoutChange: setBoardLayout,
                  allowKanban: subTab === 'boards',
                  isEpicsTab: false,
                })}

                {boardItemsErr && <div className="jira-error-box">⚠️ {boardItemsErr}</div>}

                {loadingBoardItems && !boardItemsData ? (
                  <div className="jira-loading">{copy.refreshing}</div>
                ) : subTab === 'sprints' ? (
                  renderIssueTable(filteredBoardItems)
                ) : boardLayout === 'kanban' ? (
                  renderKanban(boardKanbanColumns)
                ) : (
                  renderIssueTable(filteredBoardItems)
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* ===== READ-ONLY ISSUE PREVIEW MODAL ===== */}
      {previewBase && (
        <div
          className="jira-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={copy.detailsTitle}
          onClick={() => {
            setPreviewBase(null);
            setPreviewDetail(null);
          }}
        >
          <div className="jira-modal" onClick={(e) => e.stopPropagation()}>
            <div className="jira-modal-head">
              <div className="jira-modal-key-row">
                <span className="jira-type-ico">{issueTypeEmoji(previewBase.issueType, isHacker)}</span>
                <span className="jira-key-code">{previewBase.key}</span>
                <span className={`jira-status-pill ${statusCategoryClass(previewBase.statusCategory)}`}>
                  {previewBase.status}
                </span>
                <span className={`jira-prio-pill ${priorityMeta(previewBase.priority).cls}`}>
                  {previewBase.priority}
                </span>
              </div>
              <button
                type="button"
                className="jira-modal-close"
                aria-label={copy.close}
                onClick={() => {
                  setPreviewBase(null);
                  setPreviewDetail(null);
                }}
              >
                ✕
              </button>
            </div>

            <h3 className="jira-modal-title">{previewBase.summary}</h3>

            <div className="jira-modal-meta-grid">
              <div>
                <span className="jira-meta-k">{copy.colAssignee}</span>
                <span className="jira-meta-v">{previewBase.assignee?.displayName ?? copy.unassigned}</span>
              </div>
              <div>
                <span className="jira-meta-k">{copy.reporter}</span>
                <span className="jira-meta-v">
                  {(previewDetail?.reporter ?? previewBase.reporter)?.displayName ?? '—'}
                </span>
              </div>
              <div>
                <span className="jira-meta-k">{copy.colUpdated}</span>
                <span className="jira-meta-v">{relativeTime(previewBase.updatedAt, lang)}</span>
              </div>
              {previewBase.parentKey && (
                <div>
                  <span className="jira-meta-k">{copy.parentEpic}</span>
                  <span className="jira-meta-v">
                    {previewBase.parentKey}
                    {previewBase.parentSummary ? ` · ${previewBase.parentSummary}` : ''}
                  </span>
                </div>
              )}
            </div>

            {previewBase.labels.length > 0 && (
              <div className="jira-meta-chips jira-modal-labels">
                {previewBase.labels.map((lb) => (
                  <span key={lb} className="jira-label-chip">
                    {lb}
                  </span>
                ))}
              </div>
            )}

            <div className="jira-modal-actions">
              {resolveIssueUrl(previewBase) && (
                <a
                  href={resolveIssueUrl(previewBase)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="jira-btn primary"
                >
                  <JiraIcon size={14} />
                  {copy.openInJira} ↗
                </a>
              )}
              <button type="button" className="jira-btn secondary" onClick={() => copyText(previewBase.key)}>
                {copy.copyKey}
              </button>
              {resolveIssueUrl(previewBase) && (
                <button
                  type="button"
                  className="jira-btn secondary"
                  onClick={() => copyText(resolveIssueUrl(previewBase))}
                >
                  {copy.copyLink}
                </button>
              )}
            </div>

            <div className="jira-modal-body">
              {loadingPreview && <div className="jira-loading small">{copy.loadingDetails}</div>}
              {previewErr && <div className="jira-error-box">⚠️ {previewErr}</div>}

              {!loadingPreview && previewDetail && (
                <>
                  <div className="jira-modal-section">
                    <h4>{copy.description}</h4>
                    {previewDetail.description ? (
                      <pre className="jira-desc-pre">{previewDetail.description}</pre>
                    ) : (
                      <p className="jira-muted">{copy.noDescription}</p>
                    )}
                  </div>

                  <div className="jira-modal-section">
                    <h4>
                      {copy.comments} ({previewDetail.comments.length})
                    </h4>
                    {previewDetail.comments.length === 0 ? (
                      <p className="jira-muted">{copy.noComments}</p>
                    ) : (
                      <div className="jira-comments-list">
                        {previewDetail.comments.map((c, idx) => (
                          <div key={c.id ?? idx} className="jira-comment-card">
                            <div className="jira-comment-head">
                              <strong>{c.author}</strong>
                              <span>{relativeTime(c.createdAt, lang)}</span>
                            </div>
                            <pre className="jira-comment-body">{c.body}</pre>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
