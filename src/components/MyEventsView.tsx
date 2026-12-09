import React, { useState } from 'react';
import {
  Search,
  SlidersHorizontal,
  Calendar,
  Clock,
  MapPin,
  Users,
  ChevronRight,
  Edit3,
  Trash2,
  Share2,
  Copy,
  Check,
  X,
  CheckCircle2,
  ClipboardList,
  HelpCircle,
  Maximize2,
  BellPlus,
  Ban,
} from 'lucide-react';
import { EventItem, EventStatus, Registration, UserAccount } from '../types';
import { formatShortDate } from './EventCard';
import { AttendanceRosterModal } from './AttendanceRosterModal';

const ATTENDANCE_CODE_WINDOW_MS = 24 * 60 * 60 * 1000;

function canUseAttendanceCodeNow(evt: EventItem): boolean {
  if (evt.status === EventStatus.Cancelado || evt.status === EventStatus.EmBreve) {
    return false;
  }
  const endDateStr = (evt.endDate || evt.startDate || '').trim();
  const endTimeStr = (evt.endTime || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(endDateStr) && /^\d{2}:\d{2}$/.test(endTimeStr)) {
    const endMs = new Date(`${endDateStr}T${endTimeStr}:00-03:00`).getTime();
    if (!Number.isNaN(endMs) && Date.now() > endMs + ATTENDANCE_CODE_WINDOW_MS) {
      return false;
    }
  }
  return true;
}

interface MyEventsViewProps {
  user: UserAccount;
  events: EventItem[];
  registrations: Registration[];
  allUsers: UserAccount[];
  onOpenDetail: (eventId: string) => void;
  onEditEvent: (event: EventItem) => void;
  onCancelEvent: (eventId: string) => Promise<void>;
  onDeleteEventPermanently: (eventId: string) => Promise<void>;
  onSendAnnouncement: (event: EventItem) => void;
  onGenerateCode: (eventId: string, subeventId?: string) => Promise<void>;
  onTogglePresence: (registrationId: string) => Promise<void>;
}

export function MyEventsView({
  user,
  events,
  registrations,
  allUsers,
  onOpenDetail,
  onEditEvent,
  onCancelEvent,
  onDeleteEventPermanently,
  onSendAnnouncement,
  onGenerateCode,
  onTogglePresence,
}: MyEventsViewProps) {
  const [tab, setTab] = useState<'ongoing' | 'finished'>('ongoing');
  const [query, setQuery] = useState('');
  const [rosterTarget, setRosterTarget] = useState<{
    eventId: string;
    subeventId: string | null;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [maximizedCode, setMaximizedCode] = useState<string | null>(null);
  const [confirmEventAction, setConfirmEventAction] = useState<{
    kind: 'cancel' | 'delete';
    event: EventItem;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const createdEvents = events.filter((e) => e.organizerId === user.id);

  const filtered = createdEvents.filter((e) => {
    if (query.trim() && !e.title.toLowerCase().includes(query.toLowerCase())) return false;
    const isFinished =
      e.status === EventStatus.Finalizado || e.status === EventStatus.Cancelado;
    return tab === 'finished' ? isFinished : !isFinished;
  });

  const rosterEvent = rosterTarget
    ? createdEvents.find((e) => e.id === rosterTarget.eventId)
    : null;

  function handleCopyCode(eventId: string, code: string) {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedId(eventId);
    setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <div className="max-w-5xl 2xl:max-w-7xl mx-auto space-y-6">
      {/* Search Bar */}
      <div className="relative max-w-2xl">
        <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Pesquisar meus eventos..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
        />
      </div>

      {/* Tabs (Screenshot 3 bottom row) */}
      <div className="flex items-center justify-center gap-8 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab('ongoing')}
          className={`pb-3 text-sm font-semibold inline-flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
            tab === 'ongoing'
              ? 'border-sky-500 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Clock className="w-4 h-4 text-sky-600" />
          Eventos em andamento
        </button>

        <button
          type="button"
          onClick={() => setTab('finished')}
          className={`pb-3 text-sm font-semibold inline-flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
            tab === 'finished'
              ? 'border-sky-500 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          Eventos finalizados
        </button>
      </div>

      {/* Filter & Counter */}
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-slate-200 bg-white">
          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
          Filtrar
        </span>
        <span className="tabular-nums font-medium">
          Total de eventos criados: <strong>{filtered.length}</strong>
        </span>
      </div>

      {/* Event Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 p-12 text-center text-sm text-slate-500">
          Nenhum evento criado nesta aba.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((evt) => {
            const isCancelled = evt.status === EventStatus.Cancelado;
            return (
              <div
                key={evt.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs"
              >
                <div className="flex flex-col lg:flex-row gap-4 items-stretch">
                {/* Left Poster + Details */}
                <div className="flex-1 flex gap-4 min-w-0">
                  <div className="relative w-24 h-28 rounded-xl overflow-hidden bg-slate-100 shrink-0">
                    <img
                      src={evt.bannerUrl}
                      alt={evt.title}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover ${
                        isCancelled ? 'grayscale opacity-50' : ''
                      }`}
                    />
                    <span className="absolute top-1.5 left-1.5 bg-[#B7F2C7] text-emerald-950 text-[10px] font-semibold px-2 py-0.5 rounded-md">
                      {evt.eventType}
                    </span>
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                            isCancelled
                              ? 'bg-rose-50 text-rose-700'
                              : evt.status === EventStatus.Finalizado
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-sky-50 text-sky-700'
                          }`}
                        >
                          {evt.status}
                        </span>

                        {!isCancelled ? (
                          <div className="flex items-center gap-1.5 relative">
                            <button
                              type="button"
                              onClick={() => onEditEvent(evt)}
                              title="Editar evento"
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {evt.status !== EventStatus.Finalizado && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmEventAction({ kind: 'cancel', event: evt })
                                }
                                title="Cancelar evento"
                                className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 cursor-pointer"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmEventAction({ kind: 'delete', event: evt })
                              }
                              title="Excluir evento"
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(window.location.href).catch(() => {});
                              }}
                              title="Compartilhar"
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                            >
                              <Share2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onSendAnnouncement(evt)}
                              title="Enviar aviso"
                              className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            >
                              <BellPlus className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmEventAction({ kind: 'delete', event: evt })
                            }
                            title="Excluir evento permanentemente"
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <h3 className="font-display font-bold text-base text-slate-900 truncate">
                        {evt.title}
                      </h3>

                      <div className="mt-1.5 space-y-1 text-xs text-slate-600 tabular-nums">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>{formatShortDate(evt.startDate)}</span>
                          <span className="text-sky-500">—</span>
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{evt.startTime}</span>
                        </div>
                        <div className="flex items-center gap-1.5 truncate">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{evt.location}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500 tabular-nums">
                        <Users className="w-3.5 h-3.5" />
                        vagas: {evt.registeredCount}/{evt.maxSlots}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(evt.id)}
                        className="inline-flex items-center gap-0.5 text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
                      >
                        {evt.subevents.length > 0 ? 'Detalhes e subeventos' : 'Mais informações'}
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Organizer Management Panel */}
                <div className="lg:w-64 shrink-0 lg:border-l lg:border-slate-200 lg:pl-5 flex flex-col justify-center gap-2">
                  <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 text-center">
                    <span>Código de presença:</span>
                    <button
                      type="button"
                      onClick={() => setInfoModalOpen(true)}
                      title="Como funciona o código de presença"
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isCancelled ? (
                    <div className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium text-center">
                      Evento cancelado
                    </div>
                  ) : evt.eventCode ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-emerald-200 bg-[#EEFBF2] font-mono text-sm font-bold text-emerald-950">
                      <button
                        type="button"
                        onClick={() => setMaximizedCode(evt.eventCode!)}
                        className="flex-1 text-center tracking-wider hover:text-emerald-700 cursor-pointer"
                        title="Ampliar código na tela"
                      >
                        {evt.eventCode}
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setMaximizedCode(evt.eventCode!)}
                          className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                          title="Maximizar código"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(evt.id, evt.eventCode!)}
                          className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                          title="Copiar código"
                        >
                          {copiedId === evt.id ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  ) : evt.status === EventStatus.EmBreve ? (
                    <div className="px-3 py-2 rounded-xl border border-dashed border-sky-200 bg-sky-50/60 text-sky-800 text-[11px] font-medium text-center">
                      Disponível após o início do evento ({evt.startTime})
                    </div>
                  ) : !canUseAttendanceCodeNow(evt) ? (
                    <div className="px-3 py-2 rounded-xl bg-slate-100 text-slate-600 text-[11px] font-medium text-center">
                      Prazo de 24h para gerar código encerrado
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onGenerateCode(evt.id)}
                      className="w-full py-2 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] text-emerald-950 font-semibold text-xs transition-colors cursor-pointer"
                    >
                      Gerar código
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setRosterTarget({ eventId: evt.id, subeventId: null })
                    }
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-sky-300 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                  >
                    <ClipboardList className="w-3.5 h-3.5 text-sky-600" />
                    Lista de participantes
                  </button>
                </div>
                </div>

                {evt.subevents.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Listas de presença dos subeventos ({evt.subevents.length})
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {evt.subevents.map((sub) => {
                        const subRegsCount = registrations.filter(
                          (r) =>
                            r.eventId === evt.id &&
                            r.subeventId === sub.id &&
                            r.status !== 'cancelado'
                        ).length;
                        return (
                          <div
                            key={sub.id}
                            className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border border-sky-100 bg-sky-50/40 hover:bg-sky-50/80 transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {sub.title}
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                {formatShortDate(sub.startDate)} · {sub.startTime} ·{' '}
                                {subRegsCount}/{sub.maxSlots} inscritos
                                {sub.eventCode ? ` · Código: ${sub.eventCode}` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setRosterTarget({ eventId: evt.id, subeventId: sub.id })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-200 bg-white hover:bg-sky-100 text-[11px] font-semibold text-sky-800 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                            >
                              <ClipboardList className="w-3.5 h-3.5 text-sky-600" />
                              Lista de presença
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Registro de Presença Modal (Event & Subevents) */}
      {rosterEvent && rosterTarget && (
        <AttendanceRosterModal
          event={rosterEvent}
          initialSubeventId={rosterTarget.subeventId}
          registrations={registrations}
          allUsers={allUsers}
          onClose={() => setRosterTarget(null)}
          onTogglePresence={onTogglePresence}
          onGenerateCode={onGenerateCode}
        />
      )}

      {/* "infor. codigo de presença" Modal */}
      {infoModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg sm:max-w-xl w-full p-7 sm:p-8 relative border border-slate-100 hover:border-slate-200 transition-all">
            <button
              type="button"
              onClick={() => setInfoModalOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 hover:scale-105 transition-all duration-150 cursor-pointer"
              aria-label="Fechar instruções"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="font-display font-bold text-xl sm:text-2xl text-slate-900 pr-8">
              Código de presença
            </h3>
            <p className="text-sm sm:text-base text-slate-600 mt-3 leading-relaxed">
              O código de presença é um código único gerado para este evento, que os participantes
              devem informar para confirmar sua presença.
            </p>

            <div className="mt-5 pt-5 border-t border-emerald-100">
              <div className="text-sm sm:text-base font-bold text-slate-900 mb-3.5">
                Como funciona?
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-center">
                {[
                  {
                    step: '1',
                    text: 'Gere o código e visualize aos participantes.',
                  },
                  {
                    step: '2',
                    text: 'Os participantes devem entrar no próprio dispositivo e depois no evento.',
                  },
                  {
                    step: '3',
                    text: 'Os participantes devem adicionar o código mostrado e confirmar a presença.',
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="space-y-2.5 rounded-2xl p-3 bg-slate-50/70 hover:bg-[#F3FCF5] transition-colors"
                  >
                    <div className="w-8 h-8 rounded-full bg-[#C1F4CC] text-emerald-950 font-bold text-sm flex items-center justify-center mx-auto">
                      {item.step}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 leading-snug">{item.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* "Maximizar código" Modal */}
      {maximizedCode && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg sm:max-w-xl w-full p-8 sm:p-10 text-center relative border border-slate-200 hover:border-emerald-200 transition-all">
            <button
              type="button"
              onClick={() => setMaximizedCode(null)}
              className="absolute top-4 right-4 p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 hover:scale-105 transition-all duration-150 cursor-pointer"
              aria-label="Fechar código ampliado"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="border border-slate-200 hover:border-emerald-300 hover:bg-[#EEFBF2]/70 rounded-2xl py-10 px-6 mt-3 bg-slate-50/50 transition-colors">
              <div className="font-mono font-extrabold text-5xl sm:text-6xl tracking-[0.28em] text-slate-900 pl-3">
                {maximizedCode}
              </div>
            </div>
            <p className="text-sm sm:text-base text-slate-500 mt-4">
              Apresente este código aos participantes para validação de presença.
            </p>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Cancelling or Deleting Event */}
      {confirmEventAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md sm:max-w-lg w-full p-7 sm:p-8 text-center border border-slate-100 hover:border-slate-200 transition-all relative">
            <button
              type="button"
              onClick={() => setConfirmEventAction(null)}
              className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 hover:scale-105 transition-all duration-150 cursor-pointer"
              aria-label="Fechar confirmação"
            >
              <X className="w-5 h-5" />
            </button>
            <div
              className={`w-13 h-13 rounded-full flex items-center justify-center mx-auto mb-4 ${
                confirmEventAction.kind === 'cancel'
                  ? 'bg-amber-50 text-amber-600'
                  : 'bg-rose-50 text-rose-500'
              }`}
            >
              {confirmEventAction.kind === 'cancel' ? (
                <Ban className="w-6 h-6" />
              ) : (
                <Trash2 className="w-6 h-6" />
              )}
            </div>
            <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              {confirmEventAction.kind === 'cancel'
                ? 'Cancelar este evento?'
                : 'Excluir evento permanentemente?'}
            </h3>
            <p className="text-sm sm:text-base text-slate-500 mt-2.5 leading-relaxed">
              {confirmEventAction.kind === 'cancel'
                ? `"${confirmEventAction.event.title}" será marcado como Cancelado e todos os participantes inscritos receberão uma notificação.`
                : `"${confirmEventAction.event.title}" e todas as suas inscrições serão removidos permanentemente do sistema.`}
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmEventAction(null)}
                className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-all duration-150 cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    if (confirmEventAction.kind === 'cancel') {
                      await onCancelEvent(confirmEventAction.event.id);
                    } else {
                      await onDeleteEventPermanently(confirmEventAction.event.id);
                    }
                    setConfirmEventAction(null);
                  } finally {
                    setConfirmBusy(false);
                  }
                }}
                className={`flex-1 py-3 rounded-xl text-white text-sm font-semibold transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 cursor-pointer ${
                  confirmEventAction.kind === 'cancel'
                    ? 'bg-amber-500 hover:bg-amber-600'
                    : 'bg-[#FF7A7A] hover:bg-[#f46464]'
                }`}
              >
                {confirmBusy
                  ? 'Processando...'
                  : confirmEventAction.kind === 'cancel'
                    ? 'Confirmar cancelamento'
                    : 'Excluir evento'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
