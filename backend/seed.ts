import { hashPassword } from './auth';
import {
  DatabaseSchema,
  EventItem,
  EventStatus,
  EventType,
  NotificationItem,
  Registration,
  StoredUser,
  UserRole,
} from './types';

export const POSTER_TECH = '/src/assets/images/poster_tecnologia_ifce_1794858693692.jpg';
export const POSTER_HEALTH = '/src/assets/images/poster_saude_bemestar_1794858693824.jpg';
export const POSTER_VOZES = '/src/assets/images/poster_vozes_cultura_1794858693933.jpg';
export const POSTER_ROBOTICA = '/src/assets/images/poster_oficina_robotica_1794858694324.jpg';
export const POSTER_EXTENSAO = '/src/assets/images/poster_extensao_pesquisa_1794858694286.jpg';

export function parseMinutes(timeStr: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec((timeStr || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function isValidCalendarDate(dateStr: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 2024 || year > 2035 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

export function parseCampusDateTimeMs(dateStr: string, timeStr: string): number | null {
  const cleanDate = (dateStr || '').trim();
  const cleanTime = (timeStr || '').trim();
  if (!isValidCalendarDate(cleanDate)) return null;
  if (parseMinutes(cleanTime) === null) return null;
  const ms = new Date(`${cleanDate}T${cleanTime}:00-03:00`).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export const ATTENDANCE_CODE_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isWithinAttendanceCodeWindow(
  evt: {
    startDate: string;
    endDate?: string;
    startTime: string;
    endTime: string;
    status?: EventStatus;
  },
  nowMs = Date.now()
): { allowed: boolean; reason?: 'cancelled' | 'not_started' | 'expired' } {
  if (evt.status === EventStatus.Cancelado) {
    return { allowed: false, reason: 'cancelled' };
  }
  const startMs = parseCampusDateTimeMs(evt.startDate, evt.startTime);
  if (startMs !== null && nowMs < startMs) {
    return { allowed: false, reason: 'not_started' };
  }
  const endMs = parseCampusDateTimeMs(evt.endDate || evt.startDate, evt.endTime);
  if (endMs !== null && nowMs > endMs + ATTENDANCE_CODE_WINDOW_MS) {
    return { allowed: false, reason: 'expired' };
  }
  return { allowed: true };
}

export function hasInvalidEventSchedule(
  evt: Pick<EventItem, 'startDate' | 'endDate' | 'startTime' | 'endTime'> & {
    createdAt?: string;
  }
): boolean {
  const sDate = (evt.startDate || '').trim();
  const eDate = (evt.endDate || evt.startDate || '').trim();
  if (!isValidCalendarDate(sDate) || !isValidCalendarDate(eDate)) {
    return true;
  }
  if (eDate < sDate) {
    return true;
  }
  const startMs = parseCampusDateTimeMs(sDate, evt.startTime);
  const endMs = parseCampusDateTimeMs(eDate, evt.endTime);
  if (startMs === null || endMs === null || endMs <= startMs) {
    return true;
  }
  if (evt.createdAt) {
    const createdMs = Date.parse(evt.createdAt);
    if (!Number.isNaN(createdMs) && startMs < createdMs - 15 * 60 * 1000) {
      return true;
    }
  }
  return false;
}

export function computeAutomaticEventStatus(
  evt: Pick<EventItem, 'startDate' | 'endDate' | 'startTime' | 'endTime' | 'status'> & {
    createdAt?: string;
  },
  nowMs = Date.now()
): EventStatus {
  if (evt.status === EventStatus.Cancelado) {
    return EventStatus.Cancelado;
  }
  const sDate = (evt.startDate || '').trim();
  const eDate = (evt.endDate || evt.startDate || '').trim();
  const startMs = parseCampusDateTimeMs(sDate, evt.startTime);
  const endMs = parseCampusDateTimeMs(eDate, evt.endTime);

  if (endMs !== null && nowMs >= endMs) {
    return EventStatus.Finalizado;
  }
  if (hasInvalidEventSchedule(evt)) {
    return EventStatus.Cancelado;
  }
  if (startMs !== null && nowMs >= startMs) {
    return EventStatus.EmAndamento;
  }
  return EventStatus.EmBreve;
}

export function validateAndComputeEventWorkload(params: {
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  requireFutureStart?: boolean;
}): { error?: string; computedHours: number } {
  const sDate = (params.startDate || '').trim();
  const eDate = (params.endDate || params.startDate || '').trim();
  if (!isValidCalendarDate(sDate) || !isValidCalendarDate(eDate)) {
    return { error: 'Informe datas válidas para o evento.', computedHours: 0 };
  }
  if (eDate < sDate) {
    return { error: 'A data final não pode ser anterior à data inicial.', computedHours: 0 };
  }

  const startMins = parseMinutes(params.startTime);
  const endMins = parseMinutes(params.endTime);
  if (startMins === null || endMins === null) {
    return { error: 'Informe horários válidos de início e término.', computedHours: 0 };
  }
  const isSameDay = sDate === eDate;
  if (isSameDay && endMins <= startMins) {
    return {
      error:
        'Quando o evento inicia e termina no mesmo dia, a hora final deve ser posterior à hora inicial.',
      computedHours: 0,
    };
  }

  if (params.requireFutureStart) {
    const startMs = parseCampusDateTimeMs(sDate, params.startTime);
    if (startMs === null) {
      return { error: 'Informe uma data inicial válida.', computedHours: 0 };
    }
    if (startMs < Date.now() - 60_000) {
      return {
        error: 'Não é possível criar um evento em data ou horário que já passou.',
        computedHours: 0,
      };
    }
  }

  let days = 1;
  if (sDate && eDate) {
    const d1 = new Date(`${sDate}T00:00:00Z`).getTime();
    const d2 = new Date(`${eDate}T00:00:00Z`).getTime();
    if (!Number.isNaN(d1) && !Number.isNaN(d2) && d2 >= d1) {
      days = Math.max(1, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1);
    }
  }

  let totalHours: number;
  if (endMins > startMins) {
    totalHours = Math.max(1, Math.round((((endMins - startMins) * days) / 60) * 10) / 10);
  } else {
    const startMs = parseCampusDateTimeMs(sDate, params.startTime);
    const endMs = parseCampusDateTimeMs(eDate, params.endTime);
    const elapsedHours =
      startMs !== null && endMs !== null && endMs > startMs
        ? (endMs - startMs) / (1000 * 60 * 60)
        : (24 * 60 - startMins + endMins) / 60;
    totalHours = Math.max(1, Math.round(elapsedHours * 10) / 10);
  }
  return { computedHours: totalHours };
}

export function createInitialDb(): DatabaseSchema {
  const users: StoredUser[] = [
    {
      id: 'usr-admin-1',
      name: 'Admin',
      email: 'admin@gmail.com',
      password: hashPassword('1989'),
      matriculaOrCpf: 'ADMIN-IFCE-01',
      birthDate: '1989-01-01',
      role: UserRole.Admin,
      roleTitle: 'Admin',
      bio: 'Administrador geral do Sistema de Eventos Acadêmicos (SEA) do IFCE Campus Cedro. Responsável pela moderação de usuários, eventos e avisos oficiais.',
      blocked: false,
      followers: ['usr-docente-1', 'usr-estudante-1'],
      following: ['usr-docente-1', 'usr-docente-2'],
      showCreatedEventsOnProfile: true,
      notificationPrefs: {
        receiveNotifications: true,
        eventCreated: true,
        eventReminder: true,
      },
    },
    {
      id: 'usr-docente-1',
      name: 'Prof. Dr. Carlos Eduardo Lima',
      email: 'carlos.lima@gmail.com',
      password: hashPassword('123'),
      matriculaOrCpf: '1849201',
      birthDate: '1984-05-14',
      role: UserRole.Docente,
      roleTitle: 'Servidor — Sistemas de Informação',
      bio: 'Coordenador de projetos de pesquisa e extensão no IFCE Campus Cedro. Foco em Engenharia de Software, Computação Aplicada e Inclusão Digital no Centro-Sul Cearense.',
      blocked: false,
      followers: ['usr-estudante-1', 'usr-externo-1'],
      following: ['usr-docente-2'],
      showCreatedEventsOnProfile: true,
      notificationPrefs: {
        receiveNotifications: true,
        eventCreated: true,
        eventReminder: true,
      },
    },
    {
      id: 'usr-docente-2',
      name: 'Profa. Ma. Mariana Albuquerque',
      email: 'mariana.albuquerque@gmail.com',
      password: hashPassword('123'),
      matriculaOrCpf: '2190443',
      birthDate: '1989-11-02',
      role: UserRole.Docente,
      roleTitle: 'Servidor — Núcleo de Saúde e Humanidades',
      bio: 'Pesquisadora em Saúde Coletiva, Bem-Estar Estudantil e Ações Afirmativas no IFCE Campus Cedro.',
      blocked: false,
      followers: ['usr-docente-1', 'usr-estudante-1'],
      following: ['usr-docente-1'],
      showCreatedEventsOnProfile: true,
      notificationPrefs: {
        receiveNotifications: true,
        eventCreated: true,
        eventReminder: true,
      },
    },
    {
      id: 'usr-estudante-1',
      name: 'Ana Beatriz Ferreira',
      email: 'ana.ferreira@gmail.com',
      password: hashPassword('123'),
      matriculaOrCpf: '20241030400125',
      birthDate: '2004-03-22',
      role: UserRole.Estudante,
      roleTitle: 'Estudante — Bacharelado em Sistemas de Informação',
      bio: 'Graduanda em Sistemas de Informação e bolsista de Iniciação Científica (PIBIC/IFCE). Entusiasta de IA aplicada à educação.',
      blocked: false,
      followers: [],
      following: ['usr-docente-1', 'usr-docente-2'],
      showCreatedEventsOnProfile: true,
      notificationPrefs: {
        receiveNotifications: true,
        eventCreated: true,
        eventReminder: true,
      },
    },
    {
      id: 'usr-externo-1',
      name: 'João Pedro Vasconcelos',
      email: 'joao.vasconcelos@gmail.com',
      password: hashPassword('123'),
      matriculaOrCpf: '',
      role: UserRole.Externo,
      roleTitle: 'Participante — Não sou do campus',
      bio: 'Desenvolvedor full-stack egresso e participante ativo dos minicursos e eventos abertos à comunidade no Campus Cedro.',
      blocked: false,
      followers: [],
      following: ['usr-docente-1'],
      showCreatedEventsOnProfile: false,
      notificationPrefs: {
        receiveNotifications: true,
        eventCreated: false,
        eventReminder: true,
      },
    },
  ];

  const events: EventItem[] = [
    {
      id: 'evt-1',
      organizerId: 'usr-docente-1',
      organizerName: 'Prof. Dr. Carlos Eduardo Lima',
      organizerRoleTitle: 'Servidor — Sistemas de Informação',
      title: 'XI Semana de Tecnologia e Inovação do IFCE Cedro',
      description:
        'Encontro acadêmico anual reunindo palestras, sessões técnicas de artigos científicos e oficinas práticas de prototipagem eletrônica, inteligência artificial e desenvolvimento web sustentável.',
      bannerUrl: POSTER_TECH,
      location: 'Auditório Principal — Bloco A',
      startDate: '2026-12-03',
      endDate: '2026-12-05',
      startTime: '08:30',
      endTime: '22:00',
      maxSlots: 120,
      registeredCount: 84,
      eventType: EventType.Palestra,
      status: EventStatus.EmAndamento,
      institutionalOnly: false,
      generateCertificate: true,
      workloadHours: 20,
      eventCode: 'Q87OP',
      createdAt: '2026-10-15T10:00:00.000Z',
      subevents: [
        {
          id: 'sub-101',
          title: 'Oficina de Prototipagem com Arduino e IoT',
          description: 'Sessão prática de sensores ambientais conectados à nuvem.',
          bannerUrl: POSTER_ROBOTICA,
          location: 'Laboratório de Hardware 02',
          startDate: '2026-12-04',
          endDate: '2026-12-04',
          startTime: '14:00',
          endTime: '17:00',
          maxSlots: 30,
          registeredCount: 24,
          eventType: EventType.Oficina,
          institutionalOnly: true,
          generateCertificate: true,
          workloadHours: 4,
        },
      ],
    },
    {
      id: 'evt-2',
      organizerId: 'usr-docente-2',
      organizerName: 'Profa. Ma. Mariana Albuquerque',
      organizerRoleTitle: 'Servidor — Núcleo de Saúde e Humanidades',
      title: 'Palestra de Higiene, Saúde Mental e Autocuidado Acadêmico',
      description:
        'Roda orientativa sobre prevenção à saúde no ambiente escolar, ergonomia nos estudos e estratégias práticas de equilíbrio emocional durante o semestre letivo.',
      bannerUrl: POSTER_HEALTH,
      location: 'Auditório Principal',
      startDate: '2026-12-10',
      endDate: '2026-12-10',
      startTime: '14:00',
      endTime: '16:00',
      maxSlots: 60,
      registeredCount: 48,
      eventType: EventType.Palestra,
      status: EventStatus.EmBreve,
      institutionalOnly: false,
      generateCertificate: true,
      workloadHours: 2,
      eventCode: null,
      createdAt: '2026-11-01T09:00:00.000Z',
      subevents: [],
    },
    {
      id: 'evt-3',
      organizerId: 'usr-docente-2',
      organizerName: 'Profa. Ma. Mariana Albuquerque',
      organizerRoleTitle: 'Servidor — Núcleo de Saúde e Humanidades',
      title: 'Vozes do Campus: Literatura, Diversidade e Cultura Regional',
      description:
        'Roda de conversa interdisciplinar com estudantes, servidores e escritores do Cariri e Centro-Sul sobre memória cultural, inclusão e produção literária contemporânea.',
      bannerUrl: POSTER_VOZES,
      location: 'Biblioteca Central — Sala Multimeios',
      startDate: '2026-12-12',
      endDate: '2026-12-12',
      startTime: '15:30',
      endTime: '17:30',
      maxSlots: 45,
      registeredCount: 31,
      eventType: EventType.RodaConversa,
      status: EventStatus.EmBreve,
      institutionalOnly: false,
      generateCertificate: true,
      workloadHours: 3,
      eventCode: null,
      createdAt: '2026-11-02T14:20:00.000Z',
      subevents: [],
    },
    {
      id: 'evt-4',
      organizerId: 'usr-docente-1',
      organizerName: 'Prof. Dr. Carlos Eduardo Lima',
      organizerRoleTitle: 'Servidor — Sistemas de Informação',
      title: 'Minicurso de Robótica Educacional e Automação Industrial',
      description:
        'Introdução à cinemática de manipuladores robóticos, controle PID embarcado e programação em C++ para sistemas mecatrônicos.',
      bannerUrl: POSTER_ROBOTICA,
      location: 'Laboratório de Automação — Bloco C',
      startDate: '2026-12-15',
      endDate: '2026-12-16',
      startTime: '08:00',
      endTime: '12:00',
      maxSlots: 25,
      registeredCount: 19,
      eventType: EventType.MiniCurso,
      status: EventStatus.EmBreve,
      institutionalOnly: true,
      generateCertificate: true,
      workloadHours: 8,
      eventCode: null,
      createdAt: '2026-11-04T11:10:00.000Z',
      subevents: [],
    },
    {
      id: 'evt-5',
      organizerId: 'usr-docente-1',
      organizerName: 'Prof. Dr. Carlos Eduardo Lima',
      organizerRoleTitle: 'Servidor — Sistemas de Informação',
      title: 'Seminário de Pesquisa, Extensão e Energias Renováveis',
      description:
        'Apresentação de artigos e relatórios de iniciação científica sobre sistemas fotovoltaicos, eficiência energética no semiárido e tecnologias sociais.',
      bannerUrl: POSTER_EXTENSAO,
      location: 'Auditório de Engenharia — Bloco B',
      startDate: '2026-10-12',
      endDate: '2026-10-13',
      startTime: '09:00',
      endTime: '18:00',
      maxSlots: 90,
      registeredCount: 88,
      eventType: EventType.Palestra,
      status: EventStatus.Finalizado,
      institutionalOnly: false,
      generateCertificate: true,
      workloadHours: 12,
      eventCode: 'CED26',
      createdAt: '2026-09-20T08:00:00.000Z',
      subevents: [],
    },
    {
      id: 'evt-6',
      organizerId: 'usr-docente-2',
      organizerName: 'Profa. Ma. Mariana Albuquerque',
      organizerRoleTitle: 'Servidor — Núcleo de Saúde e Humanidades',
      title: 'Oficina de Escrita Científica e Normas ABNT para Artigos',
      description:
        'Workshop prático para estruturar resumos expandidos, artigos completos e citações científicas para periódicos e anais de congressos.',
      bannerUrl: POSTER_EXTENSAO,
      location: 'Sala 04 — Pós-Graduação',
      startDate: '2026-12-18',
      endDate: '2026-12-18',
      startTime: '09:00',
      endTime: '12:00',
      maxSlots: 40,
      registeredCount: 27,
      eventType: EventType.Oficina,
      status: EventStatus.EmBreve,
      institutionalOnly: true,
      generateCertificate: true,
      workloadHours: 4,
      eventCode: null,
      createdAt: '2026-11-05T15:00:00.000Z',
      subevents: [],
    },
    {
      id: 'evt-7',
      organizerId: 'usr-docente-2',
      organizerName: 'Profa. Ma. Mariana Albuquerque',
      organizerRoleTitle: 'Servidor — Núcleo de Saúde e Humanidades',
      title: 'Mostra Integrada de Projetos Culturais e Esportivos',
      description:
        'Exposição aberta de grupos artísticos, projetos de extensão comunitária e torneios estudantis integrados ao calendário acadêmico.',
      bannerUrl: POSTER_VOZES,
      location: 'Ginásio Poliesportivo — IFCE Cedro',
      startDate: '2026-12-20',
      endDate: '2026-12-20',
      startTime: '13:30',
      endTime: '17:30',
      maxSlots: 150,
      registeredCount: 64,
      eventType: EventType.Outros,
      status: EventStatus.EmBreve,
      institutionalOnly: false,
      generateCertificate: true,
      workloadHours: 4,
      eventCode: null,
      createdAt: '2026-11-08T12:00:00.000Z',
      subevents: [],
    },
  ];

  const registrations: Registration[] = [
    {
      id: 'reg-1',
      eventId: 'evt-1',
      userId: 'usr-estudante-1',
      status: 'cadastrado',
      registeredAt: '2026-11-10T10:00:00.000Z',
    },
    {
      id: 'reg-2',
      eventId: 'evt-5',
      userId: 'usr-estudante-1',
      status: 'presente',
      checkedInCode: 'CED26',
      certificateCode: 'SEA-IFCE-2026-CED26-8410',
      registeredAt: '2026-10-01T08:30:00.000Z',
      checkedInAt: '2026-10-12T09:15:00.000Z',
    },
    {
      id: 'reg-3',
      eventId: 'evt-2',
      userId: 'usr-docente-1',
      status: 'cadastrado',
      registeredAt: '2026-11-11T14:00:00.000Z',
    },
    {
      id: 'reg-4',
      eventId: 'evt-5',
      userId: 'usr-docente-1',
      status: 'presente',
      checkedInCode: 'CED26',
      certificateCode: 'SEA-IFCE-2026-CED26-1102',
      registeredAt: '2026-10-01T11:00:00.000Z',
      checkedInAt: '2026-10-12T09:20:00.000Z',
    },
    {
      id: 'reg-5',
      eventId: 'evt-5',
      userId: 'usr-externo-1',
      status: 'presente',
      checkedInCode: 'CED26',
      certificateCode: 'SEA-IFCE-2026-CED26-5592',
      registeredAt: '2026-10-02T16:00:00.000Z',
      checkedInAt: '2026-10-12T09:25:00.000Z',
    },
  ];

  const notifications: NotificationItem[] = [
    {
      id: 'not-1',
      category: 'Docentes',
      senderName: 'Profa. Mariana Albuquerque',
      senderRole: 'Servidor',
      title: 'Palestra de Higiene e Autocuidado',
      message: 'haverá um atraso de 10 minutos na abertura do auditório, aguardem.',
      timestamp: '16 de Nov às 13:40',
      read: false,
      type: 'info',
    },
    {
      id: 'not-2',
      category: 'Eventos',
      senderName: 'Sistema SEA',
      title: 'Lembrete de início',
      message:
        'O evento "XI Semana de Tecnologia e Inovação" já está com credenciamento aberto no Auditório Principal.',
      timestamp: '16 de Nov às 13:10',
      read: false,
      type: 'reminder',
    },
  ];

  return {
    users,
    events,
    registrations,
    notifications,
    pendingVerifications: {},
    pendingEmailChanges: {},
  };
}
