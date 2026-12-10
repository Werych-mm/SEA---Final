import React, { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Printer, X } from 'lucide-react';
import { EventItem, EventStatus, Registration, UserAccount, UserRole } from '../types';
import { IfceCampusLogo, SeaLogo } from './BrandLogo';

function formatDocumentDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
}

const ATTENDANCE_CODE_WINDOW_MS = 24 * 60 * 60 * 1000;

function canGenerateCodeForSchedule(
  startDate: string,
  endDate: string,
  startTime: string,
  endTime: string,
  parentStatus: EventStatus
): 'ok' | 'cancelled' | 'not_started' | 'expired' {
  if (parentStatus === EventStatus.Cancelado) return 'cancelled';
  if (/^\d{4}-\d{2}-\d{2}$/.test(startDate) && /^\d{2}:\d{2}$/.test(startTime)) {
    const startMs = new Date(`${startDate}T${startTime}:00-03:00`).getTime();
    if (!Number.isNaN(startMs) && Date.now() < startMs) {
      return 'not_started';
    }
  }
  const eDate = endDate || startDate;
  if (/^\d{4}-\d{2}-\d{2}$/.test(eDate) && /^\d{2}:\d{2}$/.test(endTime)) {
    const endMs = new Date(`${eDate}T${endTime}:00-03:00`).getTime();
    if (!Number.isNaN(endMs) && Date.now() > endMs + ATTENDANCE_CODE_WINDOW_MS) {
      return 'expired';
    }
  }
  return 'ok';
}

function formatProfileLabel(role?: UserRole): string {
  switch (role) {
    case UserRole.Admin:
      return 'Admin';
    case UserRole.Docente:
      return 'Servidor';
    case UserRole.Estudante:
      return 'Estudante';
    case UserRole.Externo:
      return 'Externo';
    default:
      return '';
  }
}

interface AttendanceRosterModalProps {
  event: EventItem;
  initialSubeventId?: string | null;
  registrations: Registration[];
  allUsers: UserAccount[];
  onClose: () => void;
  onTogglePresence: (registrationId: string) => Promise<void>;
  onGenerateCode?: (eventId: string, subeventId?: string) => Promise<void>;
}

export function AttendanceRosterModal({
  event,
  initialSubeventId = null,
  registrations,
  allUsers,
  onClose,
  onTogglePresence,
  onGenerateCode,
}: AttendanceRosterModalProps) {
  const [selectedSubId, setSelectedSubId] = useState<string | null>(initialSubeventId || null);
  const [rosterNotes, setRosterNotes] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    setSelectedSubId(initialSubeventId || null);
    setRosterNotes('');
    setCopiedCode(false);
  }, [event.id, initialSubeventId]);

  const activeSub = selectedSubId
    ? event.subevents.find((s) => s.id === selectedSubId) || null
    : null;

  const rosterRegs = registrations.filter(
    (r) =>
      r.eventId === event.id &&
      r.status !== 'cancelado' &&
      (activeSub ? r.subeventId === activeSub.id : !r.subeventId)
  );

  const presentCount = rosterRegs.filter((r) => r.status === 'presente').length;
  const totalRows = Math.max(18, rosterRegs.length);

  const startDate = activeSub ? activeSub.startDate : event.startDate;
  const endDate = activeSub ? activeSub.endDate || activeSub.startDate : event.endDate;
  const startTime = activeSub ? activeSub.startTime : event.startTime;
  const endTime = activeSub ? activeSub.endTime : event.endTime;
  const location = activeSub ? activeSub.location : event.location;

  const dateLabel =
    endDate && endDate !== startDate
      ? `${formatDocumentDate(startDate)} a ${formatDocumentDate(endDate)}`
      : formatDocumentDate(startDate);
  const timeLabel = `${startTime} - ${endTime}`;

  const activeCode = activeSub ? activeSub.eventCode || null : event.eventCode;
  const codeStatus = canGenerateCodeForSchedule(
    startDate,
    endDate,
    startTime,
    endTime,
    event.status
  );

  function handleCopy(code: string) {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-slate-100 rounded-3xl shadow-2xl max-w-5xl w-full max-h-[94vh] flex flex-col overflow-hidden border border-slate-200 transition-shadow">
        {/* Top Modal Toolbar */}
        <div className="px-6 py-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <h3 className="font-display font-bold text-base sm:text-lg text-slate-900 truncate">
              Registro de Presença
            </h3>
            <span className="inline-flex items-center px-3 py-1 rounded-md bg-[#E3F2E8] text-emerald-950 text-xs font-semibold tabular-nums">
              {rosterRegs.length} {rosterRegs.length === 1 ? 'inscrito' : 'inscritos'} ·{' '}
              {presentCount} {presentCount === 1 ? 'presente' : 'presentes'}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] hover:shadow-sm hover:-translate-y-0.5 active:translate-y-0 text-emerald-950 text-xs sm:text-sm font-bold transition-all duration-150 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Imprimir / Salvar PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar registro de presença"
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 hover:scale-105 transition-all duration-150 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Subevent Selector + Code Bar (when subevents exist or code actions apply) */}
        {(event.subevents.length > 0 || onGenerateCode) && (
          <div className="px-6 py-3 bg-[#F6FCF8] border-b border-[#DDF3E4] flex flex-wrap items-center justify-between gap-2.5 shrink-0 print:hidden">
            {event.subevents.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedSubId(null)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all duration-150 cursor-pointer ${
                    !activeSub
                      ? 'bg-[#C1F4CC] text-emerald-950 shadow-2xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-emerald-50 hover:border-emerald-300'
                  }`}
                >
                  Evento principal (
                  {
                    registrations.filter(
                      (r) => r.eventId === event.id && !r.subeventId && r.status !== 'cancelado'
                    ).length
                  }
                  )
                </button>
                {event.subevents.map((sub) => {
                  const subCount = registrations.filter(
                    (r) =>
                      r.eventId === event.id &&
                      r.subeventId === sub.id &&
                      r.status !== 'cancelado'
                  ).length;
                  const isSel = activeSub?.id === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setSelectedSubId(sub.id)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all duration-150 cursor-pointer max-w-[260px] truncate ${
                        isSel
                          ? 'bg-[#DDF2FD] border border-[#74C2F1] text-slate-900 shadow-2xs'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-sky-50 hover:border-sky-300'
                      }`}
                      title={sub.title}
                    >
                      {sub.title} ({subCount})
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-sm font-medium text-slate-600 truncate max-w-md">
                {event.title}
              </div>
            )}

            {onGenerateCode && (
              <div className="flex items-center gap-2">
                {activeCode ? (
                  <button
                    type="button"
                    onClick={() => handleCopy(activeCode)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-emerald-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-xs sm:text-sm font-mono font-bold text-emerald-900 transition-colors cursor-pointer"
                    title="Copiar código de presença"
                  >
                    <KeyRound className="w-4 h-4 text-emerald-600" />
                    <span>{activeCode}</span>
                    {copiedCode ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>
                ) : codeStatus === 'ok' ? (
                  <button
                    type="button"
                    onClick={() => onGenerateCode(event.id, activeSub?.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#67E38C] hover:bg-[#4ED878] hover:shadow-xs text-emerald-950 text-xs sm:text-sm font-semibold transition-all duration-150 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    {activeSub ? 'Gerar código do subevento' : 'Gerar código de presença'}
                  </button>
                ) : codeStatus === 'not_started' ? (
                  <span className="text-xs font-medium text-sky-700 bg-sky-50 border border-sky-100 px-3 py-1 rounded-lg">
                    Código disponível às {startTime}
                  </span>
                ) : null}
              </div>
            )}
          </div>
        )}

        {/* Scrollable Printable Document Sheet */}
        <div className="overflow-y-auto p-3 sm:p-6 flex-1">
          <div
            id="printable-attendance"
            className="bg-white mx-auto max-w-[880px] px-6 py-7 sm:px-10 sm:py-9 shadow-sm border border-slate-200 print:border-0 print:px-8 print:py-6"
          >
            {/* Document Header: IFCE Logo | REGISTRO DE PRESENÇA | SEA IFCE */}
            <div className="flex items-center justify-between gap-4 pb-3 border-b-[1.5px] border-slate-600">
              <div className="shrink-0">
                <IfceCampusLogo compact />
              </div>
              <h4 className="font-display font-extrabold text-sm sm:text-base tracking-wide text-slate-900 uppercase text-center">
                REGISTRO DE PRESENÇA
              </h4>
              <div className="shrink-0 flex justify-end">
                <SeaLogo size="sm" showSubtitle />
              </div>
            </div>

            {/* Event Metadata Table */}
            <table className="w-full border-collapse mt-5 text-[11px] text-slate-900">
              <tbody>
                {[
                  ...(activeSub
                    ? [
                        { label: 'SUBEVENTO', value: activeSub.title },
                        { label: 'EVENTO PRINCIPAL', value: event.title },
                      ]
                    : [{ label: 'EVENTO', value: event.title }]),
                  { label: 'DATA', value: dateLabel },
                  { label: 'HORÁRIO', value: timeLabel },
                  { label: 'LOCAL', value: location },
                  { label: 'ORGANIZADOR', value: event.organizerName },
                ].map((row) => (
                  <tr key={row.label}>
                    <th
                      scope="row"
                      className="w-[23%] bg-[#E0EFE6] border border-[#C6D9CD] px-2.5 py-1.5 text-left font-extrabold tracking-wide uppercase text-slate-900"
                    >
                      {row.label}
                    </th>
                    <td className="bg-[#F6FBF8] border border-[#C6D9CD] px-3 py-1.5 font-medium text-slate-900">
                      {row.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Attendance Roster Table */}
            <table className="w-full border-collapse mt-4 text-[11px] text-slate-900">
              <thead>
                <tr className="bg-[#E0EFE6]">
                  <th className="w-9 border border-[#C6D9CD] px-1.5 py-1.5 text-center font-extrabold uppercase">
                    Nº
                  </th>
                  <th className="w-[29%] border border-[#C6D9CD] px-2 py-1.5 text-center font-extrabold uppercase">
                    NOME COMPLETO
                  </th>
                  <th className="w-[25%] border border-[#C6D9CD] px-2 py-1.5 text-center font-extrabold uppercase">
                    MATRÍCULA/EMAIL
                  </th>
                  <th className="w-[12%] border border-[#C6D9CD] px-1.5 py-1.5 text-center font-extrabold uppercase">
                    PERFIL
                  </th>
                  <th className="w-[17%] border border-[#C6D9CD] px-2 py-1.5 text-center font-extrabold uppercase">
                    TURMA/CARGO
                  </th>
                  <th className="w-[14%] border border-[#C6D9CD] px-1.5 py-1.5 text-center font-extrabold uppercase">
                    PRESENÇA
                  </th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: totalRows }, (_, idx) => {
                  const reg = rosterRegs[idx];
                  const person = reg ? allUsers.find((u) => u.id === reg.userId) : undefined;
                  const isPresent = reg?.status === 'presente';
                  const rowBg = idx % 2 === 1 ? 'bg-[#F6FBF8]' : 'bg-white';

                  return (
                    <tr
                      key={reg ? reg.id : `empty-row-${idx}`}
                      className={`${rowBg} ${
                        reg ? 'hover:bg-[#E8F8EE]/70 transition-colors print:hover:bg-transparent' : ''
                      }`}
                    >
                      <td className="border border-[#C6D9CD] px-1.5 py-1 text-center tabular-nums text-slate-700 h-6">
                        {idx + 1}
                      </td>
                      <td className="border border-[#C6D9CD] px-2 py-1 font-medium text-slate-900 break-words">
                        {person?.name ?? ''}
                      </td>
                      <td className="border border-[#C6D9CD] px-2 py-1 text-slate-700 break-all tabular-nums">
                        {person ? person.matriculaOrCpf || person.email : ''}
                      </td>
                      <td className="border border-[#C6D9CD] px-1.5 py-1 text-center text-slate-700">
                        {person ? formatProfileLabel(person.role) : ''}
                      </td>
                      <td className="border border-[#C6D9CD] px-2 py-1 text-slate-700 break-words">
                        {person?.roleTitle ?? ''}
                      </td>
                      <td className="border border-[#C6D9CD] px-1.5 py-0.5 text-center">
                        {reg ? (
                          <button
                            type="button"
                            onClick={() => onTogglePresence(reg.id)}
                            title="Alternar presença"
                            className={`inline-flex items-center justify-center px-2 py-0.5 rounded text-[10px] font-bold transition-all duration-150 cursor-pointer print:bg-transparent print:px-0 ${
                              isPresent
                                ? 'bg-[#C1F4CC] hover:bg-[#a6ecc0] text-emerald-950 print:text-slate-900'
                                : 'bg-slate-100 hover:bg-emerald-100 hover:text-emerald-900 text-slate-600 print:text-transparent'
                            }`}
                          >
                            {isPresent ? 'Presente ✓' : 'Marcar'}
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Observations & Organizer Signature */}
            <div className="mt-7 space-y-5 text-[11px] font-bold text-slate-900">
              <div className="flex items-end gap-2">
                <span className="shrink-0">Observações:</span>
                <input
                  type="text"
                  value={rosterNotes}
                  onChange={(e) => setRosterNotes(e.target.value)}
                  aria-label="Observações da lista de presença"
                  className="flex-1 border-b border-slate-700 bg-transparent px-1 pb-0.5 text-[11px] font-normal text-slate-800 focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="flex items-end gap-2">
                <span className="shrink-0">Assinatura do organizador:</span>
                <div className="w-64 sm:w-80 border-b border-slate-700 h-4" />
              </div>
            </div>

            {/* Document Footer */}
            <div className="mt-10 pt-2 text-center text-[10px] text-slate-500">
              SEA • Sistema de Eventos Acadêmicos | IFCE
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
