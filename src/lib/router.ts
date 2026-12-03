import { AppSection, EventType } from '../types';

export type SettingsTab = 'perfil' | 'conta' | 'notificacoes' | 'sobre';

export interface RouteState {
  section: AppSection;
  categoryFilter: EventType | 'all';
  selectedEventId: string | null;
  selectedSubeventId: string | null;
  profileUserId: string | null;
  settingsTab: SettingsTab;
}

export const DEFAULT_ROUTE_STATE: RouteState = {
  section: 'home',
  categoryFilter: 'all',
  selectedEventId: null,
  selectedSubeventId: null,
  profileUserId: null,
  settingsTab: 'perfil',
};

const CATEGORY_TO_SLUG: Record<EventType, string> = {
  [EventType.Palestra]: 'palestras',
  [EventType.Oficina]: 'oficinas',
  [EventType.RodaConversa]: 'rodas-de-conversa',
  [EventType.MiniCurso]: 'mini-cursos',
  [EventType.Outros]: 'outros',
};

const SLUG_TO_CATEGORY: Record<string, EventType> = {
  palestra: EventType.Palestra,
  palestras: EventType.Palestra,
  oficina: EventType.Oficina,
  oficinas: EventType.Oficina,
  'roda-de-conversa': EventType.RodaConversa,
  'rodas-de-conversa': EventType.RodaConversa,
  'mini-curso': EventType.MiniCurso,
  'mini-cursos': EventType.MiniCurso,
  outros: EventType.Outros,
};

export function parseRoute(pathname: string): {
  route: RouteState;
  isAuthRoute: boolean;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const lower = clean.toLowerCase();

  if (lower === '/login' || lower === '/cadastro') {
    return { route: { ...DEFAULT_ROUTE_STATE }, isAuthRoute: true };
  }

  if (lower === '/' || lower === '/inicio') {
    return { route: { ...DEFAULT_ROUTE_STATE }, isAuthRoute: false };
  }

  if (lower === '/gerenciamento') {
    return { route: { ...DEFAULT_ROUTE_STATE, section: 'management' }, isAuthRoute: false };
  }

  if (lower === '/inscricoes') {
    return { route: { ...DEFAULT_ROUTE_STATE, section: 'registrations' }, isAuthRoute: false };
  }

  if (lower === '/meus-eventos') {
    return { route: { ...DEFAULT_ROUTE_STATE, section: 'my-events' }, isAuthRoute: false };
  }

  if (lower === '/ajuda') {
    return { route: { ...DEFAULT_ROUTE_STATE, section: 'help' }, isAuthRoute: false };
  }

  if (lower === '/perfil') {
    return {
      route: { ...DEFAULT_ROUTE_STATE, section: 'profile', profileUserId: null },
      isAuthRoute: false,
    };
  }

  if (clean.startsWith('/perfil/')) {
    const rawId = clean.slice('/perfil/'.length).split('/')[0];
    if (rawId) {
      return {
        route: {
          ...DEFAULT_ROUTE_STATE,
          section: 'profile',
          profileUserId: safeDecode(rawId),
        },
        isAuthRoute: false,
      };
    }
  }

  if (lower === '/configuracoes' || lower.startsWith('/configuracoes/')) {
    const rawTab = lower.slice('/configuracoes'.length).replace(/^\//, '').split('/')[0];
    const validTabs: SettingsTab[] = ['perfil', 'conta', 'notificacoes', 'sobre'];
    const settingsTab = validTabs.includes(rawTab as SettingsTab)
      ? (rawTab as SettingsTab)
      : 'perfil';
    return {
      route: { ...DEFAULT_ROUTE_STATE, section: 'settings', settingsTab },
      isAuthRoute: false,
    };
  }

  if (lower === '/eventos') {
    return {
      route: { ...DEFAULT_ROUTE_STATE, section: 'category', categoryFilter: 'all' },
      isAuthRoute: false,
    };
  }

  if (lower === '/eventos/novo') {
    return {
      route: { ...DEFAULT_ROUTE_STATE, section: 'create', selectedEventId: null },
      isAuthRoute: false,
    };
  }

  if (lower.startsWith('/eventos/categoria/')) {
    const slug = lower.slice('/eventos/categoria/'.length).split('/')[0];
    const matched = SLUG_TO_CATEGORY[slug] || 'all';
    return {
      route: { ...DEFAULT_ROUTE_STATE, section: 'category', categoryFilter: matched },
      isAuthRoute: false,
    };
  }

  if (clean.startsWith('/eventos/')) {
    const parts = clean.slice('/eventos/'.length).split('/').filter(Boolean);
    if (parts.length === 1) {
      return {
        route: {
          ...DEFAULT_ROUTE_STATE,
          section: 'event-detail',
          selectedEventId: safeDecode(parts[0]),
          selectedSubeventId: null,
        },
        isAuthRoute: false,
      };
    }
    if (parts.length === 2 && parts[1].toLowerCase() === 'editar') {
      return {
        route: {
          ...DEFAULT_ROUTE_STATE,
          section: 'create',
          selectedEventId: safeDecode(parts[0]),
        },
        isAuthRoute: false,
      };
    }
    if (parts.length >= 3 && parts[1].toLowerCase() === 'subeventos') {
      return {
        route: {
          ...DEFAULT_ROUTE_STATE,
          section: 'event-detail',
          selectedEventId: safeDecode(parts[0]),
          selectedSubeventId: safeDecode(parts[2]),
        },
        isAuthRoute: false,
      };
    }
  }

  return { route: { ...DEFAULT_ROUTE_STATE }, isAuthRoute: false };
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function buildRoutePath(
  route: RouteState,
  currentUserId?: string | null
): string {
  switch (route.section) {
    case 'home':
      return '/';
    case 'category':
      if (route.categoryFilter === 'all') {
        return '/eventos';
      }
      return `/eventos/categoria/${CATEGORY_TO_SLUG[route.categoryFilter]}`;
    case 'create':
      if (route.selectedEventId) {
        return `/eventos/${encodeURIComponent(route.selectedEventId)}/editar`;
      }
      return '/eventos/novo';
    case 'event-detail':
      if (!route.selectedEventId) {
        return '/eventos';
      }
      if (route.selectedSubeventId) {
        return `/eventos/${encodeURIComponent(route.selectedEventId)}/subeventos/${encodeURIComponent(route.selectedSubeventId)}`;
      }
      return `/eventos/${encodeURIComponent(route.selectedEventId)}`;
    case 'registrations':
      return '/inscricoes';
    case 'my-events':
      return '/meus-eventos';
    case 'management':
      return '/gerenciamento';
    case 'profile':
      if (!route.profileUserId || (currentUserId && route.profileUserId === currentUserId)) {
        return '/perfil';
      }
      return `/perfil/${encodeURIComponent(route.profileUserId)}`;
    case 'settings':
      return route.settingsTab === 'perfil'
        ? '/configuracoes'
        : `/configuracoes/${route.settingsTab}`;
    case 'help':
      return '/ajuda';
    default:
      return '/';
  }
}

export function getRouteTitle(route: RouteState, eventTitle?: string): string {
  const base = 'SEA IFCE';
  switch (route.section) {
    case 'home':
      return `${base} — Início`;
    case 'category':
      return route.categoryFilter === 'all'
        ? `${base} — Eventos`
        : `${base} — ${route.categoryFilter}`;
    case 'create':
      return route.selectedEventId ? `${base} — Editar evento` : `${base} — Criar evento`;
    case 'event-detail':
      return eventTitle ? `${base} — ${eventTitle}` : `${base} — Evento`;
    case 'registrations':
      return `${base} — Suas inscrições`;
    case 'my-events':
      return `${base} — Seus eventos`;
    case 'management':
      return `${base} — Gerenciamento`;
    case 'profile':
      return `${base} — Perfil`;
    case 'settings':
      return `${base} — Configurações`;
    case 'help':
      return `${base} — Ajuda`;
    default:
      return base;
  }
}
