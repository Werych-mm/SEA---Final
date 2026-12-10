import React, { useEffect, useState, useCallback, useRef } from 'react';
import { BellPlus, X, Trash2, Ban } from 'lucide-react';
import {
  AppSection,
  CertificateData,
  EventItem,
  EventType,
  NotificationItem,
  Registration,
  UserAccount,
  UserRole,
} from './types';
import { AuthFlow } from './components/AuthFlow';
import { AppShell } from './components/AppShell';
import { HomeView } from './components/HomeView';
import { CreateEventView } from './components/CreateEventView';
import { EventDetailView } from './components/EventDetailView';
import { MyRegistrationsView } from './components/MyRegistrationsView';
import { MyEventsView } from './components/MyEventsView';
import { ProfileView } from './components/ProfileView';
import { SettingsView } from './components/SettingsView';
import { HelpView } from './components/HelpView';
import { AdminManagementView } from './components/AdminManagementView';
import { CertificateModal } from './components/CertificateModal';
import { LoadingScreen } from './components/LoadingScreen';
import { apiFetch } from './lib/api';
import {
  buildRoutePath,
  DEFAULT_ROUTE_STATE,
  getRouteTitle,
  parseRoute,
  RouteState,
  SettingsTab,
} from './lib/router';

const AUTH_TOKEN_STORAGE_KEY = 'sea_ifce_auth_token';

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function persistToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota / privacy errors
  }
}

export default function App() {
  const [initialParsedRoute] = useState(() => parseRoute(window.location.pathname));

  const [authToken, setAuthTokenState] = useState<string | null>(() => readStoredToken());
  const [user, setUser] = useState<UserAccount | null>(null);
  const [allUsers, setAllUsers] = useState<UserAccount[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [bootstrapped, setBootstrapped] = useState(false);

  const [section, setSection] = useState<AppSection>(initialParsedRoute.route.section);
  const [returnAfterEdit, setReturnAfterEdit] = useState<AppSection>('my-events');
  const [categoryFilter, setCategoryFilter] = useState<EventType | 'all'>(
    initialParsedRoute.route.categoryFilter
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(
    initialParsedRoute.route.selectedEventId
  );
  const [selectedSubeventId, setSelectedSubeventId] = useState<string | null>(
    initialParsedRoute.route.selectedSubeventId
  );
  const [returnAfterDetail, setReturnAfterDetail] = useState<AppSection>('home');
  const [returnAfterProfile, setReturnAfterProfile] = useState<RouteState | null>(null);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [profileUserId, setProfileUserId] = useState<string | null>(
    initialParsedRoute.route.profileUserId
  );
  const [settingsTab, setSettingsTab] = useState<SettingsTab>(
    initialParsedRoute.route.settingsTab
  );
  const [certificateModal, setCertificateModal] = useState<CertificateData | null>(null);
  const [announceEvent, setAnnounceEvent] = useState<EventItem | null>(null);
  const [announceMessage, setAnnounceMessage] = useState('');
  const [announceSubmitting, setAnnounceSubmitting] = useState(false);
  const [deleteEventTarget, setDeleteEventTarget] = useState<EventItem | null>(null);
  const [cancelEventTarget, setCancelEventTarget] = useState<EventItem | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null);

  const sessionEpochRef = useRef(0);
  const bootstrapControllersRef = useRef<Set<AbortController>>(new Set());

  const abortPendingBootstraps = useCallback(() => {
    for (const controller of bootstrapControllersRef.current) {
      controller.abort();
    }
    bootstrapControllersRef.current.clear();
  }, []);

  const setAuthToken = useCallback((next: string | null) => {
    persistToken(next);
    setAuthTokenState(next);
  }, []);

  const applyRouteState = useCallback(
    (
      next: RouteState,
      options?: {
        replace?: boolean;
        skipHistory?: boolean;
        editingEventValue?: EventItem | null;
        currentUserId?: string | null;
      }
    ) => {
      setSection(next.section);
      setCategoryFilter(next.categoryFilter);
      setSelectedEventId(next.selectedEventId);
      setSelectedSubeventId(next.selectedSubeventId);
      setProfileUserId(next.profileUserId);
      setSettingsTab(next.settingsTab);
      if (options && 'editingEventValue' in options) {
        setEditingEvent(options.editingEventValue ?? null);
      } else if (next.section !== 'create') {
        setEditingEvent(null);
      }

      if (!options?.skipHistory) {
        const uid =
          options && 'currentUserId' in options ? options.currentUserId : user?.id;
        const targetPath = buildRoutePath(next, uid);
        if (window.location.pathname !== targetPath) {
          if (options?.replace) {
            window.history.replaceState(null, '', targetPath);
          } else {
            window.history.pushState(null, '', targetPath);
          }
        }
      }
    },
    [user?.id]
  );

  function showToast(msg: string, kind: 'ok' | 'err' = 'ok') {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 3200);
  }

  function buildAuthHeaders(
    tokenOverride?: string | null,
    extra: Record<string, string> = {}
  ): Record<string, string> {
    const token = tokenOverride !== undefined ? tokenOverride : authToken;
    const headers: Record<string, string> = { ...extra };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }

  const loadBootstrap = useCallback(
    async (tokenOverride?: string | null, silent = false) => {
      const token = tokenOverride !== undefined ? tokenOverride : authToken;
      const requestEpoch = sessionEpochRef.current;
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const maxAttempts = !silent && token ? 3 : 1;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (requestEpoch !== sessionEpochRef.current) {
          return;
        }
        const controller = new AbortController();
        bootstrapControllersRef.current.add(controller);
        try {
          const res = await apiFetch('/api/bootstrap', {
            headers,
            signal: controller.signal,
          });
          if (controller.signal.aborted || requestEpoch !== sessionEpochRef.current) {
            return;
          }
          if (res.status === 401) {
            if (token) {
              setAuthToken(null);
            }
            setUser(null);
            setBootstrapped(true);
            return;
          }
          if (!res.ok) {
            if (attempt < maxAttempts - 1 && res.status >= 500) {
              await new Promise((r) => setTimeout(r, 1200));
              continue;
            }
            if (!silent) {
              setUser(null);
            }
            setBootstrapped(true);
            return;
          }
          const data = await res.json();
          if (
            controller.signal.aborted ||
            requestEpoch !== sessionEpochRef.current ||
            (token && readStoredToken() !== token)
          ) {
            return;
          }
          setAllUsers(data.users || []);
          setEvents(data.events || []);
          setRegistrations(data.registrations || []);
          setNotifications(data.notifications || []);
          if (data.user && token) {
            setUser(data.user);
          } else {
            setUser(null);
            if (token) {
              setAuthToken(null);
            }
          }
          setBootstrapped(true);
          return;
        } catch {
          if (controller.signal.aborted || requestEpoch !== sessionEpochRef.current) {
            return;
          }
          if (attempt < maxAttempts - 1) {
            await new Promise((r) => setTimeout(r, 1200));
            continue;
          }
          if (!silent) {
            setUser(null);
          }
          setBootstrapped(true);
        } finally {
          bootstrapControllersRef.current.delete(controller);
        }
      }
    },
    [authToken, setAuthToken]
  );

  useEffect(() => {
    loadBootstrap(readStoredToken());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const { route } = parseRoute(window.location.pathname);
      applyRouteState(route, { skipHistory: true });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [applyRouteState]);

  const isAuthenticated = Boolean(user && authToken);
  useEffect(() => {
    if (!isAuthenticated || !authToken) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        loadBootstrap(authToken, true);
      }
    };
    const timer = window.setInterval(() => {
      loadBootstrap(authToken, true);
    }, 5_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [isAuthenticated, authToken, loadBootstrap]);

  useEffect(() => {
    if (!bootstrapped) return;
    if (!user) {
      if (window.location.pathname === '/' || window.location.pathname === '/inicio') {
        window.history.replaceState(null, '', '/login');
      }
      document.title = 'SEA IFCE — Entrar';
      return;
    }

    const activeEventTitle = selectedEventId
      ? events.find((e) => e.id === selectedEventId)?.title
      : undefined;
    document.title = getRouteTitle(
      {
        section,
        categoryFilter,
        selectedEventId,
        selectedSubeventId,
        profileUserId,
        settingsTab,
      },
      activeEventTitle
    );
  }, [
    bootstrapped,
    user,
    section,
    categoryFilter,
    selectedEventId,
    selectedSubeventId,
    profileUserId,
    settingsTab,
    events,
  ]);

  useEffect(() => {
    if (!user) return;
    if (section === 'management' && user.role !== UserRole.Admin) {
      applyRouteState({ ...DEFAULT_ROUTE_STATE }, { replace: true });
      return;
    }
    if (
      (section === 'create' || section === 'my-events') &&
      user.role !== UserRole.Admin &&
      user.role !== UserRole.Docente
    ) {
      applyRouteState({ ...DEFAULT_ROUTE_STATE }, { replace: true });
      return;
    }
    if (section === 'create' && selectedEventId && events.length > 0) {
      const targetEvt = events.find((e) => e.id === selectedEventId);
      if (targetEvt && user.role !== UserRole.Admin && targetEvt.organizerId !== user.id) {
        applyRouteState(
          {
            ...DEFAULT_ROUTE_STATE,
            section: 'event-detail',
            selectedEventId: targetEvt.id,
          },
          { replace: true }
        );
      }
    }
  }, [user, section, selectedEventId, events, applyRouteState]);

  function handleAuthenticated(loggedInUser: UserAccount, token: string) {
    sessionEpochRef.current += 1;
    abortPendingBootstraps();
    setAuthToken(token);
    setUser(loggedInUser);
    const parsed = parseRoute(window.location.pathname);
    if (parsed.isAuthRoute) {
      applyRouteState(
        { ...DEFAULT_ROUTE_STATE },
        { replace: true, currentUserId: loggedInUser.id }
      );
    } else {
      applyRouteState(parsed.route, {
        replace: true,
        currentUserId: loggedInUser.id,
      });
    }
    loadBootstrap(token);
  }

  function handleLogout() {
    sessionEpochRef.current += 1;
    abortPendingBootstraps();
    setAuthToken(null);
    setUser(null);
    setAllUsers([]);
    setEvents([]);
    setRegistrations([]);
    setNotifications([]);
    setSection('home');
    setEditingEvent(null);
    setSelectedEventId(null);
    setSelectedSubeventId(null);
    setProfileUserId(null);
    setReturnAfterProfile(null);
    if (window.location.pathname !== '/login') {
      window.history.replaceState(null, '', '/login');
    }
  }

  function handleSessionError(status: number, errorMessage?: string) {
    if (status === 401) {
      sessionEpochRef.current += 1;
      abortPendingBootstraps();
      setAuthToken(null);
      setUser(null);
      setAllUsers([]);
      setEvents([]);
      setRegistrations([]);
      setNotifications([]);
      if (window.location.pathname !== '/login') {
        window.history.replaceState(null, '', '/login');
      }
      showToast(errorMessage || 'Sua sessão expirou. Entre novamente.', 'err');
      return true;
    }
    return false;
  }

  function openProfileWithReturn(targetProfileId: string) {
    if (section !== 'profile') {
      setReturnAfterProfile({
        section,
        categoryFilter,
        selectedEventId,
        selectedSubeventId,
        profileUserId,
        settingsTab,
      });
    }
    applyRouteState({
      ...DEFAULT_ROUTE_STATE,
      section: 'profile',
      profileUserId: targetProfileId,
    });
  }

  function handleNavigate(nextSection: AppSection, category: EventType | 'all' = 'all') {
    setReturnAfterProfile(null);
    applyRouteState({
      ...DEFAULT_ROUTE_STATE,
      section: nextSection,
      categoryFilter: category,
      profileUserId: nextSection === 'profile' ? user?.id ?? null : null,
    });
  }

  async function handleRegisterEvent(eventId: string, subeventId?: string) {
    if (!user || !authToken) return;
    const wasCancelled = registrations.some(
      (r) =>
        r.eventId === eventId &&
        r.userId === user.id &&
        (r.subeventId || undefined) === (subeventId || undefined) &&
        r.status === 'cancelado'
    );
    if (wasCancelled) {
      showToast(
        'Você já removeu seu cadastro e não é possível se inscrever novamente.',
        'err'
      );
      return;
    }
    abortPendingBootstraps();
    const res = await apiFetch(`/api/events/${eventId}/register`, {
      method: 'POST',
      headers: buildAuthHeaders(undefined, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ subeventId }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (!handleSessionError(res.status, data.error)) {
        showToast(data.error || 'Não foi possível concluir a inscrição.', 'err');
      }
      return;
    }
    showToast('Inscrição confirmada no evento!');
    await loadBootstrap();
  }

  async function handleUnregisterEvent(eventId: string, subeventId?: string) {
    if (!user || !authToken) return;
    abortPendingBootstraps();
    const q = subeventId ? `?subeventId=${encodeURIComponent(subeventId)}` : '';
    const res = await apiFetch(`/api/events/${eventId}/register${q}`, {
      method: 'DELETE',
      headers: buildAuthHeaders(),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setRegistrations((prev) => {
        let matched = false;
        const next = prev.map((r) => {
          if (
            r.eventId === eventId &&
            r.userId === user.id &&
            (r.subeventId || undefined) === (subeventId || undefined)
          ) {
            matched = true;
            return {
              ...r,
              status: 'cancelado' as const,
              checkedInCode: undefined,
              checkedInAt: undefined,
              certificateCode: undefined,
            };
          }
          return r;
        });
        if (!matched && data.registration) {
          return [data.registration, ...next];
        }
        return next;
      });
      if (data.event) {
        setEvents((prev) => prev.map((e) => (e.id === data.event.id ? data.event : e)));
      }
      showToast('Inscrição removida.');
      await loadBootstrap();
    } else {
      if (!handleSessionError(res.status, data.error)) {
        showToast(data.error || 'Não foi possível remover a inscrição.', 'err');
      }
    }
  }

  async function handleQuickCardRegister(evt: EventItem) {
    if (!user) return;
    const isRegistered = registrations.some(
      (r) =>
        r.eventId === evt.id &&
        r.userId === user.id &&
        !r.subeventId &&
        r.status !== 'cancelado'
    );
    if (isRegistered) {
      setReturnAfterDetail(section === 'category' ? 'category' : 'home');
      applyRouteState({
        ...DEFAULT_ROUTE_STATE,
        section: 'event-detail',
        selectedEventId: evt.id,
      });
      return;
    }
    const wasCancelled = registrations.some(
      (r) =>
        r.eventId === evt.id &&
        r.userId === user.id &&
        !r.subeventId &&
        r.status === 'cancelado'
    );
    if (wasCancelled) {
      showToast(
        'Você já removeu seu cadastro deste evento e não é possível se inscrever novamente.',
        'err'
      );
      return;
    }
    await handleRegisterEvent(evt.id);
  }

  async function handleSaveEvent(payload: Partial<EventItem>, isEdit: boolean) {
    if (!user || !authToken) return;
    const url = isEdit && payload.id ? `/api/events/${payload.id}` : '/api/events';
    const method = isEdit ? 'PUT' : 'POST';
    const res = await apiFetch(url, {
      method,
      headers: buildAuthHeaders(undefined, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const saved = await res.json().catch(() => null);
      if (saved?.event) {
        setEvents((prev) =>
          isEdit
            ? prev.map((e) => (e.id === saved.event.id ? saved.event : e))
            : [saved.event, ...prev]
        );
      }
      showToast(isEdit ? 'Evento atualizado com sucesso!' : 'Evento publicado com sucesso!');
      const targetSection = isEdit ? returnAfterEdit : 'my-events';
      setReturnAfterEdit('my-events');
      applyRouteState(
        {
          ...DEFAULT_ROUTE_STATE,
          section: targetSection,
          categoryFilter: targetSection === 'category' ? categoryFilter : 'all',
          selectedEventId: targetSection === 'event-detail' ? selectedEventId : null,
        },
        { editingEventValue: null }
      );
      await loadBootstrap(authToken, true);
    } else {
      const d = await res.json().catch(() => ({}));
      if (!handleSessionError(res.status, d.error)) {
        showToast(d.error || 'Erro ao salvar evento.', 'err');
      }
    }
  }

  async function handleCancelEvent(eventId: string) {
    if (!user || !authToken) return;
    const res = await apiFetch(`/api/events/${eventId}`, {
      method: 'DELETE',
      headers: buildAuthHeaders(),
    });
    if (res.ok) {
      showToast('Evento cancelado.');
      await loadBootstrap();
    } else {
      const d = await res.json().catch(() => ({}));
      if (!handleSessionError(res.status, d.error)) {
        showToast(d.error || 'Erro ao cancelar evento.', 'err');
      }
    }
  }

  async function handleDeleteEventPermanently(eventId: string) {
    if (!user || !authToken) return;
    const res = await apiFetch(`/api/events/${eventId}?hard=true`, {
      method: 'DELETE',
      headers: buildAuthHeaders(),
    });
    if (res.ok) {
      showToast('Evento excluído permanentemente.');
      await loadBootstrap();
    } else {
      const d = await res.json().catch(() => ({}));
      if (!handleSessionError(res.status, d.error)) {
        showToast(d.error || 'Erro ao excluir evento.', 'err');
      }
    }
  }

  async function handleSendAnnouncementSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !authToken || !announceEvent || !announceMessage.trim()) return;
    setAnnounceSubmitting(true);
    try {
      const res = await apiFetch(`/api/events/${announceEvent.id}/announce`, {
        method: 'POST',
        headers: buildAuthHeaders(undefined, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ message: announceMessage.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!handleSessionError(res.status, data.error)) {
          showToast(data.error || 'Não foi possível enviar o aviso.', 'err');
        }
        return;
      }
      showToast('Aviso enviado para as notificações dos participantes!');
      setAnnounceEvent(null);
      setAnnounceMessage('');
      await loadBootstrap();
    } finally {
      setAnnounceSubmitting(false);
    }
  }

  async function handleGenerateCode(eventId: string, subeventId?: string) {
    if (!user || !authToken) return;
    const res = await apiFetch(`/api/events/${eventId}/generate-code`, {
      method: 'POST',
      headers: buildAuthHeaders(undefined, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ subeventId }),
    });
    if (res.ok) {
      const data = await res.json();
      const generatedCode = data.generatedCode || data.event?.eventCode;
      showToast(`Código de presença gerado: ${generatedCode}`);
      await loadBootstrap();
    } else {
      const d = await res.json().catch(() => ({}));
      if (!handleSessionError(res.status, d.error)) {
        showToast(d.error || 'Erro ao gerar código.', 'err');
      }
    }
  }

  async function handleCheckIn(registrationId: string, code: string) {
    if (!user || !authToken) return;
    const res = await apiFetch(`/api/registrations/${registrationId}/checkin`, {
      method: 'POST',
      headers: buildAuthHeaders(undefined, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ code }),
    });
    const data = await res.json();
    if (!res.ok) {
      handleSessionError(res.status, data.error);
      throw new Error(data.error || 'Código inválido.');
    }
    showToast('Presença validada! Certificado liberado automaticamente.');
    await loadBootstrap();
  }

  async function handleTogglePresence(registrationId: string) {
    if (!user || !authToken) return;
    const res = await apiFetch(`/api/registrations/${registrationId}/toggle-presence`, {
      method: 'POST',
      headers: buildAuthHeaders(),
    });
    if (res.ok) {
      showToast('Lista de presença atualizada.');
      await loadBootstrap();
    } else {
      const d = await res.json().catch(() => ({}));
      if (!handleSessionError(res.status, d.error)) {
        showToast(d.error || 'Erro ao atualizar presença.', 'err');
      }
    }
  }

  async function handleToggleFollow(targetId: string) {
    if (!user || !authToken) return;
    const res = await apiFetch(`/api/users/${targetId}/follow`, {
      method: 'POST',
      headers: buildAuthHeaders(undefined, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const data = await res.json();
      showToast(data.following ? 'Você agora segue este organizador.' : 'Deixou de seguir.');
      await loadBootstrap();
    } else {
      const d = await res.json().catch(() => ({}));
      if (!handleSessionError(res.status, d.error)) {
        showToast(d.error || 'Erro ao atualizar seguidor.', 'err');
      }
    }
  }

  async function handleUpdateUser(
    updates: Partial<UserAccount> & { password?: string },
    targetUserId?: string
  ) {
    if (!user || !authToken) return;
    const uid = targetUserId || user.id;
    abortPendingBootstraps();
    const res = await apiFetch(`/api/users/${uid}`, {
      method: 'PUT',
      headers: buildAuthHeaders(undefined, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      const removedCount = Number(d.removedEventsCount) || 0;
      if (removedCount > 0) {
        setEvents((prev) => prev.filter((evt) => evt.organizerId !== uid));
      }
      showToast(
        removedCount > 0
          ? `Usuário atualizado e ${removedCount} ${
              removedCount === 1 ? 'evento criado removido' : 'eventos criados removidos'
            } do sistema.`
          : targetUserId
            ? 'Usuário atualizado com sucesso!'
            : 'Dados atualizados com sucesso!'
      );
      await loadBootstrap();
    } else {
      if (!handleSessionError(res.status, d.error)) {
        showToast(d.error || 'Não foi possível salvar as alterações.', 'err');
      }
    }
  }

  async function handleRequestEmailChange(currentPassword: string, newEmail: string) {
    if (!authToken) throw new Error('Sessão inválida.');
    const res = await apiFetch('/api/auth/request-email-change', {
      method: 'POST',
      headers: buildAuthHeaders(undefined, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ currentPassword, newEmail }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      handleSessionError(res.status, data.error);
      throw new Error(data.error || 'Não foi possível solicitar a alteração de e-mail.');
    }
    return { emailSent: data.emailSent as boolean | undefined, demoCode: data.demoCode as string | undefined };
  }

  async function handleConfirmEmailChange(code: string) {
    if (!authToken) throw new Error('Sessão inválida.');
    const res = await apiFetch('/api/auth/confirm-email-change', {
      method: 'POST',
      headers: buildAuthHeaders(undefined, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ code }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      handleSessionError(res.status, data.error);
      throw new Error(data.error || 'Código de verificação inválido.');
    }
    showToast('E-mail atualizado com sucesso!');
    await loadBootstrap();
  }

  async function handleChangePassword(
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ) {
    if (!authToken) throw new Error('Sessão inválida.');
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      headers: buildAuthHeaders(undefined, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      handleSessionError(res.status, data.error);
      throw new Error(data.error || 'Não foi possível alterar a senha.');
    }
    if (data.token) {
      setAuthToken(data.token);
      await loadBootstrap(data.token);
    } else {
      await loadBootstrap();
    }
    showToast('Senha atualizada com segurança!');
  }

  async function handleAdminDeleteUser(targetUserId: string) {
    if (!user || !authToken) return;
    const res = await apiFetch(`/api/users/${targetUserId}?adminAction=true`, {
      method: 'DELETE',
      headers: buildAuthHeaders(),
    });
    if (res.ok) {
      showToast('Usuário removido do sistema.');
      await loadBootstrap();
    } else {
      const d = await res.json().catch(() => ({}));
      if (!handleSessionError(res.status, d.error)) {
        showToast(d.error || 'Não foi possível excluir o usuário.', 'err');
      }
    }
  }

  async function handleDeleteAccount() {
    if (!user || !authToken) return;
    const res = await apiFetch(`/api/users/${user.id}`, {
      method: 'DELETE',
      headers: buildAuthHeaders(),
    });
    if (res.ok) {
      handleLogout();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Erro ao excluir conta.', 'err');
    }
  }

  async function handleMarkNotificationsRead() {
    if (!authToken) return;
    await apiFetch('/api/notifications/read', {
      method: 'POST',
      headers: buildAuthHeaders(),
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }

  if (!bootstrapped) {
    return <LoadingScreen />;
  }

  if (!user || !authToken) {
    return <AuthFlow onAuthenticated={handleAuthenticated} />;
  }

  const selectedEvent = selectedEventId
    ? events.find((e) => e.id === selectedEventId)
    : undefined;
  const activeEditingEvent =
    editingEvent ||
    (section === 'create' && selectedEventId
      ? events.find((e) => e.id === selectedEventId) || null
      : null);
  const viewedProfileUser = profileUserId
    ? allUsers.find((u) => u.id === profileUserId) || user
    : user;

  return (
    <>
      <AppShell
        user={user}
        users={allUsers}
        events={events}
        activeSection={section}
        activeCategoryFilter={categoryFilter}
        searchQuery={searchQuery}
        notifications={notifications}
        onNavigate={handleNavigate}
        onSearchChange={setSearchQuery}
        onMarkNotificationsRead={handleMarkNotificationsRead}
        onOpenOwnProfile={() => openProfileWithReturn(user.id)}
        onOpenUserProfile={(uid) => openProfileWithReturn(uid)}
        onOpenEventDetail={(id) => {
          setReturnAfterDetail(section === 'event-detail' ? returnAfterDetail : section);
          applyRouteState({
            ...DEFAULT_ROUTE_STATE,
            section: 'event-detail',
            selectedEventId: id,
            selectedSubeventId: null,
          });
        }}
      >
        {(section === 'home' || section === 'category') && (
          <HomeView
            user={user}
            events={events}
            registrations={registrations}
            searchQuery={searchQuery}
            categoryFilter={categoryFilter}
            isCategoryView={section === 'category'}
            onResetCategory={() => {
              applyRouteState({
                ...DEFAULT_ROUTE_STATE,
                section: 'home',
                categoryFilter: 'all',
              });
            }}
            onOpenCategory={(type) => {
              applyRouteState({
                ...DEFAULT_ROUTE_STATE,
                section: 'category',
                categoryFilter: type,
              });
            }}
            onOpenDetail={(id) => {
              setReturnAfterDetail(section === 'category' ? 'category' : 'home');
              applyRouteState({
                ...DEFAULT_ROUTE_STATE,
                section: 'event-detail',
                selectedEventId: id,
                selectedSubeventId: null,
              });
            }}
            onRegisterClick={handleQuickCardRegister}
            onEditEvent={(evt) => {
              setReturnAfterEdit(section === 'category' ? 'category' : 'home');
              applyRouteState(
                {
                  ...DEFAULT_ROUTE_STATE,
                  section: 'create',
                  selectedEventId: evt.id,
                },
                { editingEventValue: evt }
              );
            }}
            onSendAnnouncement={(evt) => {
              setAnnounceEvent(evt);
              setAnnounceMessage('');
            }}
            onCancelEvent={(evt) => setCancelEventTarget(evt)}
            onDeleteEvent={(evt) => setDeleteEventTarget(evt)}
          />
        )}

        {section === 'management' && user.role === UserRole.Admin && (
          <AdminManagementView
            currentUser={user}
            users={allUsers}
            events={events}
            onUpdateUser={(uid, updates) => handleUpdateUser(updates, uid)}
            onDeleteUser={handleAdminDeleteUser}
            onEditEvent={(evt) => {
              setReturnAfterEdit('management');
              applyRouteState(
                {
                  ...DEFAULT_ROUTE_STATE,
                  section: 'create',
                  selectedEventId: evt.id,
                },
                { editingEventValue: evt }
              );
            }}
            onCancelEvent={handleCancelEvent}
            onDeleteEventPermanently={handleDeleteEventPermanently}
            onOpenUserProfile={(uid) => openProfileWithReturn(uid)}
          />
        )}

        {section === 'create' && (
          <CreateEventView
            user={user}
            editingEvent={activeEditingEvent}
            onSaveEvent={handleSaveEvent}
            onCancel={() => {
              const target = returnAfterEdit;
              setReturnAfterEdit('my-events');
              applyRouteState(
                {
                  ...DEFAULT_ROUTE_STATE,
                  section: target,
                  categoryFilter: target === 'category' ? categoryFilter : 'all',
                },
                { editingEventValue: null }
              );
            }}
          />
        )}

        {section === 'event-detail' && selectedEvent && (
          <EventDetailView
            event={selectedEvent}
            selectedSubeventId={selectedSubeventId}
            currentUser={user}
            organizer={allUsers.find((u) => u.id === selectedEvent.organizerId)}
            allUsers={allUsers}
            registrations={registrations}
            onBack={() => {
              applyRouteState({
                ...DEFAULT_ROUTE_STATE,
                section: returnAfterDetail,
                categoryFilter: returnAfterDetail === 'category' ? categoryFilter : 'all',
                profileUserId: returnAfterDetail === 'profile' ? profileUserId : null,
              });
            }}
            onSelectSubevent={(subId) => {
              applyRouteState({
                ...DEFAULT_ROUTE_STATE,
                section: 'event-detail',
                selectedEventId: selectedEvent.id,
                selectedSubeventId: subId || null,
              });
            }}
            onRegister={handleRegisterEvent}
            onUnregister={handleUnregisterEvent}
            onToggleFollow={handleToggleFollow}
            onOpenOrganizerProfile={(orgId) => openProfileWithReturn(orgId)}
            onEditEvent={(evt) => {
              setReturnAfterEdit('event-detail');
              applyRouteState(
                {
                  ...DEFAULT_ROUTE_STATE,
                  section: 'create',
                  selectedEventId: evt.id,
                },
                { editingEventValue: evt }
              );
            }}
            onCancelEvent={handleCancelEvent}
            onDeleteEvent={handleDeleteEventPermanently}
            onTogglePresence={handleTogglePresence}
            onGenerateCode={handleGenerateCode}
          />
        )}

        {section === 'event-detail' && !selectedEvent && (
          <div className="max-w-xl mx-auto my-12 bg-white border border-slate-100 rounded-3xl p-8 text-center shadow-xs">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Evento não encontrado
            </h2>
            <p className="text-xs text-slate-500 mt-1.5">
              Este evento pode ter sido removido ou o link está incompleto.
            </p>
            <button
              type="button"
              onClick={() => applyRouteState({ ...DEFAULT_ROUTE_STATE })}
              className="mt-5 px-5 py-2.5 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] text-emerald-950 text-xs font-semibold cursor-pointer"
            >
              Voltar para o início
            </button>
          </div>
        )}

        {section === 'registrations' && (
          <MyRegistrationsView
            user={user}
            events={events}
            registrations={registrations}
            onOpenDetail={(id, subId) => {
              setReturnAfterDetail('registrations');
              applyRouteState({
                ...DEFAULT_ROUTE_STATE,
                section: 'event-detail',
                selectedEventId: id,
                selectedSubeventId: subId || null,
              });
            }}
            onCheckIn={handleCheckIn}
            onOpenCertificate={setCertificateModal}
          />
        )}

        {section === 'my-events' && (
          <MyEventsView
            user={user}
            events={events}
            registrations={registrations}
            allUsers={allUsers}
            onOpenDetail={(id) => {
              setReturnAfterDetail('my-events');
              applyRouteState({
                ...DEFAULT_ROUTE_STATE,
                section: 'event-detail',
                selectedEventId: id,
                selectedSubeventId: null,
              });
            }}
            onEditEvent={(evt) => {
              setReturnAfterEdit('my-events');
              applyRouteState(
                {
                  ...DEFAULT_ROUTE_STATE,
                  section: 'create',
                  selectedEventId: evt.id,
                },
                { editingEventValue: evt }
              );
            }}
            onCancelEvent={handleCancelEvent}
            onDeleteEventPermanently={handleDeleteEventPermanently}
            onSendAnnouncement={(evt) => {
              setAnnounceEvent(evt);
              setAnnounceMessage('');
            }}
            onGenerateCode={handleGenerateCode}
            onTogglePresence={handleTogglePresence}
          />
        )}

        {section === 'profile' && (
          <ProfileView
            profileUser={viewedProfileUser}
            currentUser={user}
            allUsers={allUsers}
            events={events}
            onBack={() => {
              const target = returnAfterProfile || { ...DEFAULT_ROUTE_STATE };
              setReturnAfterProfile(null);
              applyRouteState(target);
            }}
            onEditProfile={() => {
              applyRouteState({
                ...DEFAULT_ROUTE_STATE,
                section: 'settings',
                settingsTab: 'perfil',
              });
            }}
            onSaveOwnProfile={async (updates) => {
              await handleUpdateUser(updates);
            }}
            onToggleFollow={handleToggleFollow}
            onOpenEventDetail={(id) => {
              setReturnAfterDetail('profile');
              applyRouteState({
                ...DEFAULT_ROUTE_STATE,
                section: 'event-detail',
                selectedEventId: id,
                selectedSubeventId: null,
              });
            }}
          />
        )}

        {section === 'settings' && (
          <SettingsView
            user={user}
            initialTab={settingsTab}
            onTabChange={(tab) => {
              applyRouteState({
                ...DEFAULT_ROUTE_STATE,
                section: 'settings',
                settingsTab: tab,
              });
            }}
            onUpdateUser={(updates) => handleUpdateUser(updates)}
            onRequestEmailChange={handleRequestEmailChange}
            onConfirmEmailChange={handleConfirmEmailChange}
            onChangePassword={handleChangePassword}
            onLogout={handleLogout}
            onDeleteAccount={handleDeleteAccount}
          />
        )}

        {section === 'help' && <HelpView />}
      </AppShell>

      {certificateModal && (
        <CertificateModal
          certificate={certificateModal}
          onClose={() => setCertificateModal(null)}
        />
      )}

      {/* Enviar aviso modal (three-dots menu) */}
      {announceEvent && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSendAnnouncementSubmit}
            className="bg-white rounded-3xl shadow-2xl max-w-lg sm:max-w-xl w-full p-7 sm:p-8 space-y-5 border border-slate-100"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-full bg-[#EBF9EF] text-emerald-700 flex items-center justify-center shrink-0">
                  <BellPlus className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                    Enviar aviso
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 truncate max-w-[360px]">
                    {announceEvent.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAnnounceEvent(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 hover:scale-105 transition-all duration-150 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">
                Mensagem aos participantes
              </label>
              <textarea
                rows={4}
                required
                value={announceMessage}
                onChange={(e) => setAnnounceMessage(e.target.value)}
                placeholder="Ex.: O evento começará com 10 minutos de atraso no Auditório Principal..."
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 text-sm sm:text-base focus:outline-none focus:border-emerald-400 resize-none"
              />
            </div>

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setAnnounceEvent(null)}
                className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-all duration-150 hover:shadow-sm cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={announceSubmitting || !announceMessage.trim()}
                className="px-6 py-2.5 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] disabled:opacity-60 text-emerald-950 text-sm font-semibold transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
              >
                {announceSubmitting ? 'Enviando...' : 'Enviar aviso'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cancelar evento modal (three-dots menu on HomeView) */}
      {cancelEventTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md sm:max-w-lg w-full p-7 sm:p-8 text-center border border-slate-100 relative">
            <button
              type="button"
              onClick={() => setCancelEventTarget(null)}
              className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 hover:scale-105 transition-all duration-150 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="w-13 h-13 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
              <Ban className="w-6 h-6" />
            </div>
            <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Cancelar evento?
            </h3>
            <p className="text-sm sm:text-base text-slate-500 mt-2.5 leading-relaxed">
              &ldquo;{cancelEventTarget.title}&rdquo; será marcado como Cancelado e todos os
              participantes inscritos receberão uma notificação.
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setCancelEventTarget(null)}
                className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-all duration-150 hover:shadow-sm cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={async () => {
                  setDeleteSubmitting(true);
                  try {
                    await handleCancelEvent(cancelEventTarget.id);
                    setCancelEventTarget(null);
                  } finally {
                    setDeleteSubmitting(false);
                  }
                }}
                className="flex-1 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
              >
                {deleteSubmitting ? 'Cancelando...' : 'Confirmar cancelamento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Excluir evento modal (three-dots menu on HomeView) */}
      {deleteEventTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md sm:max-w-lg w-full p-7 sm:p-8 text-center border border-slate-100 relative">
            <button
              type="button"
              onClick={() => setDeleteEventTarget(null)}
              className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 hover:scale-105 transition-all duration-150 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="w-13 h-13 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center mx-auto mb-4">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Excluir evento?
            </h3>
            <p className="text-sm sm:text-base text-slate-500 mt-2.5 leading-relaxed">
              &ldquo;{deleteEventTarget.title}&rdquo; será removido permanentemente do sistema. Você
              também pode apenas cancelar para manter o histórico.
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={async () => {
                  setDeleteSubmitting(true);
                  try {
                    await handleDeleteEventPermanently(deleteEventTarget.id);
                    setDeleteEventTarget(null);
                  } finally {
                    setDeleteSubmitting(false);
                  }
                }}
                className="w-full py-3 rounded-xl bg-[#FF7A7A] hover:bg-[#f46464] text-white text-sm font-semibold transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
              >
                {deleteSubmitting ? 'Excluindo...' : 'Excluir permanentemente'}
              </button>
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={async () => {
                  setDeleteSubmitting(true);
                  try {
                    await handleCancelEvent(deleteEventTarget.id);
                    setDeleteEventTarget(null);
                  } finally {
                    setDeleteSubmitting(false);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-sm font-semibold transition-all duration-150 hover:shadow-sm cursor-pointer"
              >
                Apenas cancelar evento
              </button>
              <button
                type="button"
                onClick={() => setDeleteEventTarget(null)}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-all duration-150 hover:shadow-sm cursor-pointer"
              >
                Voltar
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50">
          <div
            className={`px-5 py-3 rounded-xl shadow-lg text-sm font-semibold border ${
              toast.kind === 'err'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-[#EBF9EF] border-[#7BE495] text-emerald-950'
            }`}
          >
            {toast.msg}
          </div>
        </div>
      )}
    </>
  );
}
