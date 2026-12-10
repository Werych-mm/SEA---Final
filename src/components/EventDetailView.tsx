import React, { useState } from 'react';
import {
  ArrowLeft,
  Share2,
  Calendar,
  Clock,
  MapPin,
  Users,
  Award,
  Check,
  UserPlus,
  UserCheck,
  X,
  Edit3,
  Ban,
  Trash2,
  ClipboardList,
} from 'lucide-react';
import { EventItem, EventStatus, Registration, UserAccount, UserRole, canViewerFollowUser } from '../types';
import { formatShortDate } from './EventCard';
import { AttendanceRosterModal } from './AttendanceRosterModal';

interface EventDetailViewProps {
  event: EventItem;
  selectedSubeventId?: string | null;
  currentUser: UserAccount;
  organizer?: UserAccount;
  allUsers?: UserAccount[];
  registrations: Registration[];
  onBack: () => void;
  onSelectSubevent?: (subeventId?: string) => void;
  onRegister: (eventId: string, subeventId?: string) => Promise<void>;
  onUnregister: (eventId: string, subeventId?: string) => Promise<void>;
  onToggleFollow: (organizerId: string) => Promise<void>;
  onOpenOrganizerProfile: (organizerId: string) => void;
  onEditEvent?: (event: EventItem) => void;
  onCancelEvent?: (eventId: string) => Promise<void>;
  onDeleteEvent?: (eventId: string) => Promise<void>;
  onTogglePresence?: (registrationId: string) => Promise<void>;
  onGenerateCode?: (eventId: string, subeventId?: string) => Promise<void>;
}

export function EventDetailView({
  event,
  selectedSubeventId,
  currentUser,
  organizer,
  allUsers = [],
  registrations,
  onBack,
  onSelectSubevent,
  onRegister,
  onUnregister,
  onToggleFollow,
  onOpenOrganizerProfile,
  onEditEvent,
  onCancelEvent,
  onDeleteEvent,
  onTogglePresence,
  onGenerateCode,
}: EventDetailViewProps) {
  const [modal, setModal] = useState<
    null | 'follow' | 'register' | 'unregister' | 'cancel-event' | 'delete-event'
  >(null);
  const [rosterSubId, setRosterSubId] = useState<string | null | undefined>(undefined);
  const [subTargetId, setSubTargetId] = useState<string | undefined>(undefined);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const activeSub = selectedSubeventId
    ? event.subevents.find((s) => s.id === selectedSubeventId)
    : undefined;

  const isRegisteredMain = registrations.some(
    (r) =>
      r.eventId === event.id &&
      r.userId === currentUser.id &&
      !r.subeventId &&
      r.status !== 'cancelado'
  );

  const isRegisteredTarget = activeSub
    ? registrations.some(
        (r) =>
          r.eventId === event.id &&
          r.subeventId === activeSub.id &&
          r.userId === currentUser.id &&
          r.status !== 'cancelado'
      )
    : isRegisteredMain;

  const isCancelledMain = registrations.some(
    (r) =>
      r.eventId === event.id &&
      r.userId === currentUser.id &&
      !r.subeventId &&
      r.status === 'cancelado'
  );

  const isCancelledTarget = activeSub
    ? registrations.some(
        (r) =>
          r.eventId === event.id &&
          r.subeventId === activeSub.id &&
          r.userId === currentUser.id &&
          r.status === 'cancelado'
      )
    : isCancelledMain;

  const isFollowingOrganizer = Boolean(
    organizer && currentUser.following.includes(organizer.id)
  );

  const displayTitle = activeSub ? activeSub.title : event.title;
  const displayDescription = activeSub ? activeSub.description : event.description;
  const displayBanner = activeSub ? activeSub.bannerUrl : event.bannerUrl;
  const displayLocation = activeSub ? activeSub.location : event.location;
  const displayStartDate = activeSub ? activeSub.startDate : event.startDate;
  const displayStartTime = activeSub ? activeSub.startTime : event.startTime;
  const displayEndTime = activeSub ? activeSub.endTime : event.endTime;
  const displayType = activeSub ? activeSub.eventType : event.eventType;
  const displayCert = activeSub ? activeSub.generateCertificate : event.generateCertificate;
  const displayWorkload = activeSub ? activeSub.workloadHours : event.workloadHours;
  const displayRegistered = activeSub ? activeSub.registeredCount : event.registeredCount;
  const displayMaxSlots = activeSub ? activeSub.maxSlots : event.maxSlots;
  const displayInstitutionalOnly = activeSub
    ? activeSub.institutionalOnly || event.institutionalOnly
    : event.institutionalOnly;

  const isRestricted =
    displayInstitutionalOnly && currentUser.role === UserRole.Externo;
  const canManage =
    currentUser.role === UserRole.Admin || event.organizerId === currentUser.id;
  const canFollowOrganizer =
    organizer ? canViewerFollowUser(currentUser.role, organizer.role) : true;

  const organizerDisplayName = organizer?.name || event.organizerName;
  const organizerDisplayRoleTitle = organizer?.roleTitle || event.organizerRoleTitle;

  function handleShare() {
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setCopiedMsg(true);
    setTimeout(() => setCopiedMsg(false), 2200);
  }

  return (
    <div className="max-w-5xl 2xl:max-w-7xl mx-auto">
      <div className="bg-white border border-[#B7ECC6] rounded-3xl p-6 sm:p-8 shadow-xs">
        {/* Top Row: Back & Share */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {canManage && onTogglePresence && (
              <button
                type="button"
                onClick={() => setRosterSubId(activeSub ? activeSub.id : null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-xs font-semibold text-sky-900 transition-colors cursor-pointer"
              >
                <ClipboardList className="w-3.5 h-3.5 text-sky-600" />
                Lista de presença
              </button>
            )}
            {canManage && event.status !== EventStatus.Cancelado && onEditEvent && (
              <button
                type="button"
                onClick={() => onEditEvent(event)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Editar
              </button>
            )}
            {canManage &&
              !activeSub &&
              event.status !== EventStatus.Cancelado &&
              event.status !== EventStatus.Finalizado &&
              onCancelEvent && (
                <button
                  type="button"
                  onClick={() => setModal('cancel-event')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Cancelar evento
                </button>
              )}
            {canManage && !activeSub && onDeleteEvent && (
              <button
                type="button"
                onClick={() => setModal('delete-event')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir
              </button>
            )}
            {copiedMsg && (
              <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
                Link copiado!
              </span>
            )}
            <button
              type="button"
              onClick={handleShare}
              className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label="Compartilhar evento"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main 2-Column Split (Screenshot 5) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left: Poster + Organizer Box */}
          <div className="lg:col-span-4 space-y-5">
            <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[3/4]">
              <img
                src={displayBanner}
                alt={displayTitle}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onOpenOrganizerProfile(event.organizerId)}
                className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
              >
                <div className="w-11 h-11 rounded-full bg-[#EBF9EF] border border-[#8CE8A4] flex items-center justify-center font-bold text-emerald-800 shrink-0 overflow-hidden">
                  {organizer?.avatarUrl ? (
                    <img
                      src={organizer.avatarUrl}
                      alt={organizerDisplayName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    organizerDisplayName.charAt(0)
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate group-hover:text-emerald-700">
                    {organizerDisplayName}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {organizerDisplayRoleTitle}
                  </div>
                </div>
              </button>

              {event.organizerId !== currentUser.id && canFollowOrganizer && (
                <button
                  type="button"
                  onClick={() =>
                    isFollowingOrganizer ? onToggleFollow(event.organizerId) : setModal('follow')
                  }
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                    isFollowingOrganizer
                      ? 'bg-[#BCEFD0] text-emerald-950'
                      : 'bg-[#67E38C] hover:bg-[#4ED878] text-emerald-950'
                  }`}
                >
                  {isFollowingOrganizer ? (
                    <>
                      <UserCheck className="w-3.5 h-3.5" />
                      Seguindo
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3.5 h-3.5" />
                      Seguir
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Right: Title, Details, Description, Subevents, Register CTA */}
          <div className="lg:col-span-8 flex flex-col justify-between space-y-6">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
                <span className="font-semibold text-emerald-800 bg-[#C1F4CC] px-2.5 py-0.5 rounded-md">
                  {displayType}
                </span>
                <span>·</span>
                <span className="font-medium text-sky-700">{event.status}</span>
                {activeSub && (
                  <>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={() => onSelectSubevent?.(undefined)}
                      className="text-sky-600 font-semibold hover:underline cursor-pointer"
                    >
                      Evento principal: {event.title}
                    </button>
                  </>
                )}
                {displayInstitutionalOnly && (
                  <>
                    <span>·</span>
                    <span className="text-amber-700 font-medium">
                      Exclusivo alunos e servidores IFCE
                    </span>
                  </>
                )}
              </div>

              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
                {displayTitle}
              </h1>

              {/* Key Info Bar */}
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-[#F6FCF8] border border-[#DDF3E4] text-xs text-slate-700">
                <div className="flex items-center gap-2 tabular-nums">
                  <Calendar className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {formatShortDate(displayStartDate)} · {displayStartTime} - {displayEndTime}
                  </span>
                </div>
                <div className="flex items-center gap-2 truncate">
                  <MapPin className="w-4 h-4 text-sky-600 shrink-0" />
                  <span className="truncate">{displayLocation}</span>
                </div>
                <div className="flex items-center gap-2 tabular-nums">
                  <Award className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {displayCert ? `Certificado (${displayWorkload}h)` : 'Sem certificado'}
                  </span>
                </div>
              </div>

              <div className="mt-5">
                <h2 className="font-display text-sm font-bold text-slate-900 mb-2">
                  {activeSub ? 'Sobre o subevento' : 'Sobre o evento'}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                  {displayDescription}
                </p>
              </div>

              {/* Subevents list (shown on main event page) */}
              {!activeSub && event.subevents.length > 0 && (
                <div className="mt-6 space-y-3">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Programação de Subeventos
                  </h2>
                  {event.subevents.map((sub) => {
                    const isSubReg = registrations.some(
                      (r) =>
                        r.eventId === event.id &&
                        r.subeventId === sub.id &&
                        r.userId === currentUser.id &&
                        r.status !== 'cancelado'
                    );
                    const isSubCancelled =
                      !isSubReg &&
                      registrations.some(
                        (r) =>
                          r.eventId === event.id &&
                          r.subeventId === sub.id &&
                          r.userId === currentUser.id &&
                          r.status === 'cancelado'
                      );
                    return (
                      <div
                        key={sub.id}
                        className="border border-sky-200 hover:border-sky-300 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white transition-colors"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-semibold text-sky-700">{sub.eventType}</div>
                          <button
                            type="button"
                            onClick={() => onSelectSubevent?.(sub.id)}
                            className="text-sm font-bold text-slate-900 hover:text-sky-700 hover:underline text-left cursor-pointer"
                          >
                            {sub.title}
                          </button>
                          <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                            <span>
                              {formatShortDate(sub.startDate)} · {sub.startTime}
                            </span>
                            <span className="truncate max-w-full">{sub.location}</span>
                            <span>
                              vagas: {sub.registeredCount}/{sub.maxSlots}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center flex-nowrap">
                          {canManage && onTogglePresence && (
                            <button
                              type="button"
                              onClick={() => setRosterSubId(sub.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-sky-50 hover:border-sky-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                              title="Lista de presença do subevento"
                            >
                              <ClipboardList className="w-3.5 h-3.5 text-sky-600" />
                              Lista de presença
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectSubevent?.(sub.id)}
                            className="text-xs font-semibold text-sky-600 hover:text-sky-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Mais informações
                          </button>
                          {event.status === EventStatus.Cancelado ||
                          event.status === EventStatus.Finalizado ? (
                            <span className="px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold whitespace-nowrap shrink-0">
                              {isSubReg ? 'Cadastrado' : 'Inscrições encerradas'}
                            </span>
                          ) : isSubCancelled ? (
                            <span
                              title="Você removeu seu cadastro e não é possível se inscrever novamente"
                              className="px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-500 text-xs font-semibold whitespace-nowrap shrink-0 cursor-not-allowed"
                            >
                              Cadastro removido
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setSubTargetId(sub.id);
                                setModal(isSubReg ? 'unregister' : 'register');
                              }}
                              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 ${
                                isSubReg
                                  ? 'bg-[#BCEFD0] hover:bg-[#a6e7bf] text-emerald-950'
                                  : 'bg-[#67E38C] hover:bg-[#4ED878] hover:shadow-xs text-emerald-950'
                              }`}
                            >
                              {isSubReg ? 'Cadastrado' : 'Inscrever-se'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Registration Bar */}
            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex items-center gap-2 text-sm text-slate-600 tabular-nums">
                <Users className="w-4 h-4 text-slate-400" />
                <span>
                  Vagas preenchidas: <strong>{displayRegistered}</strong>/{displayMaxSlots}
                </span>
              </div>

              {event.status === EventStatus.Cancelado ? (
                <span className="px-4 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">
                  Evento cancelado
                </span>
              ) : event.status === EventStatus.Finalizado ? (
                <span className="px-4 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold">
                  Evento finalizado
                </span>
              ) : !isRegisteredTarget && isCancelledTarget ? (
                <span className="px-4 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold">
                  Cadastro removido · nova inscrição bloqueada
                </span>
              ) : isRestricted && !isRegisteredTarget ? (
                <span className="px-4 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                  Exclusivo para estudantes e servidores cadastrados no IFCE
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSubTargetId(activeSub?.id);
                    setModal(isRegisteredTarget ? 'unregister' : 'register');
                  }}
                  className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    isRegisteredTarget
                      ? 'bg-[#BCEFD0] hover:bg-[#a6e7bf] text-emerald-950'
                      : 'bg-[#67E38C] hover:bg-[#4ED878] text-emerald-950'
                  }`}
                >
                  {isRegisteredTarget ? (
                    <>
                      <Check className="w-4 h-4" />
                      Cadastrado
                    </>
                  ) : (
                    'Cadastre-se'
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modals matching Screenshot 5 */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md sm:max-w-lg w-full p-7 sm:p-8 text-center relative border border-slate-100 hover:border-slate-200 transition-all">
            <button
              type="button"
              onClick={() => setModal(null)}
              className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 hover:scale-105 transition-all duration-150 cursor-pointer"
              aria-label="Fechar janela"
            >
              <X className="w-5 h-5" />
            </button>

            {modal === 'follow' && (
              <>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 pr-6">
                  Deseja seguir o organizador deste evento?
                </h3>
                <p className="text-sm sm:text-base text-slate-500 mt-3 leading-relaxed">
                  Você receberá atualizações sempre que {organizerDisplayName} publicar novos eventos.
                </p>
                <div className="mt-6 space-y-3">
                  <button
                    type="button"
                    onClick={async () => {
                      await onToggleFollow(event.organizerId);
                      setModal(null);
                    }}
                    className="w-full py-3 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 text-emerald-950 font-semibold text-sm sm:text-base transition-all duration-150 cursor-pointer"
                  >
                    Sim
                  </button>
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="w-full py-3 rounded-xl bg-[#FF7A7A] hover:bg-[#f56565] hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 text-white font-semibold text-sm sm:text-base transition-all duration-150 cursor-pointer"
                  >
                    Não
                  </button>
                </div>
              </>
            )}

            {modal === 'register' && (
              <>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 pr-6">
                  Deseja se cadastrar neste evento?
                </h3>
                <p className="text-sm sm:text-base text-slate-500 mt-3 leading-relaxed">
                  Sua vaga ficará reservada e você poderá emitir o certificado após validar presença.
                </p>
                <div className="mt-6 space-y-3">
                  <button
                    type="button"
                    onClick={async () => {
                      await onRegister(event.id, subTargetId);
                      setModal(null);
                    }}
                    className="w-full py-3 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 text-emerald-950 font-semibold text-sm sm:text-base transition-all duration-150 cursor-pointer"
                  >
                    Sim
                  </button>
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="w-full py-3 rounded-xl bg-[#FF7A7A] hover:bg-[#f56565] hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 text-white font-semibold text-sm sm:text-base transition-all duration-150 cursor-pointer"
                  >
                    Não
                  </button>
                </div>
              </>
            )}

            {modal === 'unregister' && (
              <>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 pr-6">
                  {subTargetId
                    ? 'Deseja remover seu cadastro neste subevento?'
                    : 'Deseja remover seu cadastro neste evento?'}
                </h3>
                <p className="text-sm sm:text-base text-slate-500 mt-3 leading-relaxed">
                  Ao remover sua inscrição, sua vaga será liberada para outros participantes e{' '}
                  <strong className="text-slate-700">
                    não será possível se cadastrar novamente
                  </strong>{' '}
                  {subTargetId ? 'neste subevento.' : 'neste evento.'}
                </p>
                <div className="mt-6 flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm sm:text-base transition-all duration-150 cursor-pointer"
                  >
                    Manter cadastro
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onUnregister(event.id, subTargetId);
                      setModal(null);
                    }}
                    className="flex-1 py-3 rounded-xl bg-[#FF7A7A] hover:bg-[#f56565] hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 text-white font-semibold text-sm sm:text-base transition-all duration-150 cursor-pointer"
                  >
                    Remover cadastro
                  </button>
                </div>
              </>
            )}

            {modal === 'cancel-event' && onCancelEvent && (
              <>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 pr-6">
                  Cancelar este evento?
                </h3>
                <p className="text-sm sm:text-base text-slate-500 mt-3 leading-relaxed">
                  &ldquo;{event.title}&rdquo; será marcado como Cancelado e os participantes
                  inscritos receberão uma notificação.
                </p>
                <div className="mt-6 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition-all duration-150 cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={async () => {
                      setActionBusy(true);
                      try {
                        await onCancelEvent(event.id);
                        setModal(null);
                      } finally {
                        setActionBusy(false);
                      }
                    }}
                    className="flex-1 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 text-white font-semibold text-sm transition-all duration-150 cursor-pointer"
                  >
                    {actionBusy ? 'Cancelando...' : 'Confirmar cancelamento'}
                  </button>
                </div>
              </>
            )}

            {modal === 'delete-event' && onDeleteEvent && (
              <>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 pr-6">
                  Excluir evento permanentemente?
                </h3>
                <p className="text-sm sm:text-base text-slate-500 mt-3 leading-relaxed">
                  Esta ação removerá &ldquo;{event.title}&rdquo; e suas inscrições permanentemente do
                  sistema.
                </p>
                <div className="mt-6 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition-all duration-150 cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={async () => {
                      setActionBusy(true);
                      try {
                        await onDeleteEvent(event.id);
                        setModal(null);
                        onBack();
                      } finally {
                        setActionBusy(false);
                      }
                    }}
                    className="flex-1 py-3 rounded-xl bg-[#FF7A7A] hover:bg-[#f56565] hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 text-white font-semibold text-sm transition-all duration-150 cursor-pointer"
                  >
                    {actionBusy ? 'Excluindo...' : 'Excluir evento'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {rosterSubId !== undefined && onTogglePresence && (
        <AttendanceRosterModal
          event={event}
          initialSubeventId={rosterSubId}
          registrations={registrations}
          allUsers={allUsers}
          onClose={() => setRosterSubId(undefined)}
          onTogglePresence={onTogglePresence}
          onGenerateCode={onGenerateCode}
        />
      )}
    </div>
  );
}
