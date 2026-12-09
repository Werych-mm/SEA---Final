import React, { useEffect, useState } from 'react';
import {
  User,
  Bell,
  Info,
  LogOut,
  XCircle,
  ChevronDown,
  ChevronRight,
  Camera,
  Calendar,
  Megaphone,
  Lock,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  X,
  ShieldCheck,
} from 'lucide-react';
import { UserAccount, UserRole } from '../types';

interface SettingsViewProps {
  user: UserAccount;
  initialTab?: 'perfil' | 'conta' | 'notificacoes' | 'sobre';
  onTabChange?: (tab: 'perfil' | 'conta' | 'notificacoes' | 'sobre') => void;
  onUpdateUser: (updates: Partial<UserAccount>) => Promise<void>;
  onRequestEmailChange: (
    currentPassword: string,
    newEmail: string
  ) => Promise<{ emailSent?: boolean; demoCode?: string }>;
  onConfirmEmailChange: (code: string) => Promise<void>;
  onChangePassword: (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ) => Promise<void>;
  onLogout: () => void;
  onDeleteAccount: () => Promise<void>;
}

export function SettingsView({
  user,
  initialTab = 'perfil',
  onTabChange,
  onUpdateUser,
  onRequestEmailChange,
  onConfirmEmailChange,
  onChangePassword,
  onLogout,
  onDeleteAccount,
}: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<'perfil' | 'conta' | 'notificacoes' | 'sobre'>(
    initialTab
  );
  const [accountAccordionOpen, setAccountAccordionOpen] = useState(true);
  const [editingProfile, setEditingProfile] = useState(false);

  // Profile fields
  const [name, setName] = useState(user.name);
  const [roleTitle, setRoleTitle] = useState(user.roleTitle);
  const [bio, setBio] = useState(user.bio);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);

  // Secure email change modal
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailStep, setEmailStep] = useState<'request' | 'confirm'>('request');
  const [emailCurrentPass, setEmailCurrentPass] = useState('');
  const [pendingNewEmail, setPendingNewEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [emailSentStatus, setEmailSentStatus] = useState<boolean>(true);
  const [emailDemoCode, setEmailDemoCode] = useState<string | null>(null);
  const [emailErr, setEmailErr] = useState<string | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);

  // Secure password change modal
  const [passModalOpen, setPassModalOpen] = useState(false);
  const [currentPass, setCurrentPass] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassFields, setShowPassFields] = useState(false);
  const [passErr, setPassErr] = useState<string | null>(null);
  const [passBusy, setPassBusy] = useState(false);

  // Notifications
  const [notifPrefs, setNotifPrefs] = useState(user.notificationPrefs);
  const [showEvents, setShowEvents] = useState(user.showCreatedEventsOnProfile);
  const [aboutModal, setAboutModal] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setName(user.name);
    setRoleTitle(user.roleTitle);
    setBio(user.bio);
    setAvatarUrl(user.avatarUrl);
    setNotifPrefs(user.notificationPrefs);
    setShowEvents(user.showCreatedEventsOnProfile);
  }, [user]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  function selectTab(tab: 'perfil' | 'conta' | 'notificacoes' | 'sobre') {
    setActiveTab(tab);
    onTabChange?.(tab);
  }

  function notifySaved() {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2400);
  }

  function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatarUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function saveProfileEdits() {
    await onUpdateUser({ name, roleTitle, bio, avatarUrl });
    setEditingProfile(false);
    notifySaved();
  }

  function openEmailModal() {
    setEmailStep('request');
    setEmailCurrentPass('');
    setPendingNewEmail('');
    setEmailCode('');
    setEmailSentStatus(true);
    setEmailDemoCode(null);
    setEmailErr(null);
    setEmailModalOpen(true);
  }

  async function handleRequestEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setEmailErr(null);
    setEmailBusy(true);
    try {
      const result = await onRequestEmailChange(emailCurrentPass, pendingNewEmail.trim());
      setEmailSentStatus(result.emailSent !== false);
      setEmailDemoCode(result.demoCode || null);
      setEmailStep('confirm');
    } catch (err) {
      setEmailErr(err instanceof Error ? err.message : 'Não foi possível solicitar a alteração.');
    } finally {
      setEmailBusy(false);
    }
  }

  async function handleConfirmEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setEmailErr(null);
    setEmailBusy(true);
    try {
      await onConfirmEmailChange(emailCode.trim());
      setEmailModalOpen(false);
      notifySaved();
    } catch (err) {
      setEmailErr(err instanceof Error ? err.message : 'Código de verificação inválido.');
    } finally {
      setEmailBusy(false);
    }
  }

  function openPassModal() {
    setCurrentPass('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPassFields(false);
    setPassErr(null);
    setPassModalOpen(true);
  }

  async function handleChangePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPassErr(null);
    if (!currentPass) {
      setPassErr('Informe sua senha atual.');
      return;
    }
    if (
      newPassword.length < 6 ||
      !/[a-zA-Z]/.test(newPassword) ||
      !/\d/.test(newPassword)
    ) {
      setPassErr('A nova senha deve ter no mínimo 6 caracteres, incluindo letras e números.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassErr('A confirmação de senha não confere com a nova senha.');
      return;
    }
    if (newPassword === currentPass) {
      setPassErr('A nova senha deve ser diferente da senha atual.');
      return;
    }

    setPassBusy(true);
    try {
      await onChangePassword(currentPass, newPassword, confirmPassword);
      setPassModalOpen(false);
      notifySaved();
    } catch (err) {
      setPassErr(err instanceof Error ? err.message : 'Não foi possível alterar a senha.');
    } finally {
      setPassBusy(false);
    }
  }

  async function saveNotificationEdits() {
    await onUpdateUser({ notificationPrefs: notifPrefs });
    notifySaved();
  }

  async function toggleShowCreatedEvents() {
    const next = !showEvents;
    setShowEvents(next);
    await onUpdateUser({ showCreatedEventsOnProfile: next });
  }

  const roleLabel =
    user.role === UserRole.Externo ? 'Participante externo' : user.role;

  const institutionalCodeLabel =
    user.role === UserRole.Docente
      ? 'SIAPE'
      : user.role === UserRole.Estudante
        ? 'Matrícula'
        : 'Registro institucional';

  return (
    <div className="max-w-5xl 2xl:max-w-7xl mx-auto">
      <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          {/* Left Settings Menu (Screenshot 7) */}
          <aside className="md:col-span-4 lg:col-span-3 md:border-r border-slate-100 md:pr-6 space-y-1.5">
            <div>
              <button
                type="button"
                onClick={() => setAccountAccordionOpen((o) => !o)}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5">
                  <User className="w-4 h-4 text-sky-600" />
                  Minha conta
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    accountAccordionOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {accountAccordionOpen && (
                <div className="ml-6 mt-1 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      selectTab('perfil');
                      setEditingProfile(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                      activeTab === 'perfil'
                        ? 'bg-slate-200/80 text-slate-900 font-semibold'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Perfil
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab('conta')}
                    className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                      activeTab === 'conta'
                        ? 'bg-slate-200/80 text-slate-900 font-semibold'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Conta
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => selectTab('notificacoes')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer ${
                activeTab === 'notificacoes'
                  ? 'bg-slate-200/80 text-slate-900 font-semibold'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Bell className="w-4 h-4 text-slate-500" />
              Notificações
            </button>

            <button
              type="button"
              onClick={() => selectTab('sobre')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer ${
                activeTab === 'sobre'
                  ? 'bg-slate-200/80 text-slate-900 font-semibold'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Info className="w-4 h-4 text-slate-500" />
              Sobre
            </button>

            <div className="my-3 border-t border-slate-100" />

            <button
              type="button"
              onClick={onLogout}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sair da conta
            </button>

            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              Excluir conta
            </button>
          </aside>

          {/* Right Settings Content */}
          <div className="md:col-span-8 lg:col-span-9 space-y-6">
            {savedNotice && (
              <div className="rounded-xl bg-[#EBF9EF] border border-[#8CE8A4] px-4 py-2 text-xs font-semibold text-emerald-900">
                Alterações salvas com sucesso!
              </div>
            )}

            {/* TAB 1: Perfil (View & Edit modes matching Screenshot 7) */}
            {activeTab === 'perfil' && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900">Perfil</h2>
                  {editingProfile && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      Foto, nome, cargo e biografia.
                    </p>
                  )}
                </div>

                <div className="border border-slate-200 rounded-2xl p-6">
                  {!editingProfile ? (
                    <div className="flex flex-col sm:flex-row gap-6 items-center sm:items-start">
                      <div className="text-center shrink-0">
                        <div className="w-24 h-24 rounded-full bg-[#EBF9EF] border-2 border-[#8CE8A4] overflow-hidden flex items-center justify-center text-3xl font-bold text-emerald-700 mx-auto">
                          {avatarUrl ? (
                            <img
                              src={avatarUrl}
                              alt={name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            name.charAt(0)
                          )}
                        </div>
                        <div className="font-bold text-sm text-slate-900 mt-3">{name}</div>
                        <div className="text-xs text-slate-500">{roleTitle}</div>
                      </div>

                      <div className="flex-1 flex flex-col justify-between w-full gap-4">
                        <div className="bg-slate-100 rounded-2xl p-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
                          {bio}
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => setEditingProfile(true)}
                            className="px-5 py-2 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] text-emerald-950 font-semibold text-xs cursor-pointer"
                          >
                            Editar perfil
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
                        <div className="sm:col-span-5 space-y-3 flex flex-col items-center">
                          <label className="relative cursor-pointer">
                            <div className="w-24 h-24 rounded-full bg-[#EBF9EF] border-2 border-[#8CE8A4] overflow-hidden flex items-center justify-center text-3xl font-bold text-emerald-700">
                              {avatarUrl ? (
                                <img
                                  src={avatarUrl}
                                  alt={name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                name.charAt(0)
                              )}
                            </div>
                            <span className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-700 shadow-xs">
                              <Camera className="w-3.5 h-3.5" />
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleAvatarChange}
                              className="hidden"
                            />
                          </label>

                          <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value.replace(/\d/g, ''))}
                            placeholder="Nome"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                          />
                          <input
                            type="text"
                            value={roleTitle}
                            onChange={(e) => setRoleTitle(e.target.value)}
                            placeholder="Cargo"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>

                        <div className="sm:col-span-7">
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Biografia
                          </label>
                          <textarea
                            rows={6}
                            value={bio}
                            onChange={(e) => setBio(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm resize-none"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setName(user.name);
                            setRoleTitle(user.roleTitle);
                            setBio(user.bio);
                            setAvatarUrl(user.avatarUrl);
                            setEditingProfile(false);
                          }}
                          className="px-5 py-2 rounded-xl bg-[#BCE7FA] hover:bg-[#9cdbf7] text-slate-900 font-semibold text-xs cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={saveProfileEdits}
                          className="px-5 py-2 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] text-emerald-950 font-semibold text-xs cursor-pointer"
                        >
                          Salvar edições
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: Conta */}
            {activeTab === 'conta' && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900">Conta</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Credenciais, identificação institucional e segurança da conta.
                  </p>
                </div>

                <div className="border border-slate-200 rounded-2xl p-6 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nome completo
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={user.name}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Tipo de perfil
                      </label>
                      <div className="flex items-center justify-between px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800">
                        <span className="font-medium">{roleLabel}</span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <Lock className="w-3.5 h-3.5" />
                          Somente administrador
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        E-mail vinculado
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="email"
                          readOnly
                          value={user.email}
                          className="flex-1 min-w-0 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800"
                        />
                        <button
                          type="button"
                          onClick={openEmailModal}
                          className="px-3 py-2 rounded-xl bg-[#DDF2FD] hover:bg-[#c8eafb] text-slate-900 text-xs font-semibold whitespace-nowrap cursor-pointer"
                        >
                          Alterar
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Senha
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="password"
                          readOnly
                          value="••••••••••••"
                          aria-label="Senha mascarada"
                          className="flex-1 min-w-0 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 tracking-widest"
                        />
                        <button
                          type="button"
                          onClick={openPassModal}
                          className="px-3 py-2 rounded-xl bg-[#DDF2FD] hover:bg-[#c8eafb] text-slate-900 text-xs font-semibold whitespace-nowrap cursor-pointer"
                        >
                          Alterar senha
                        </button>
                      </div>
                    </div>

                    {(user.role === UserRole.Docente ||
                      user.role === UserRole.Estudante ||
                      Boolean(user.matriculaOrCpf)) && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {institutionalCodeLabel}
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={user.matriculaOrCpf || 'Não informado'}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 tabular-nums"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {user.role === UserRole.Estudante
                          ? 'Turma / Curso'
                          : user.role === UserRole.Docente || user.role === UserRole.Admin
                            ? 'Cargo / Atuação'
                            : 'Vínculo'}
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={user.roleTitle || 'Não informado'}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#F3FCF5] border border-[#D4F2DD] px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-950">
                    <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="leading-relaxed">
                      Para proteger sua conta, alterações de e-mail exigem confirmação da senha
                      atual e validação via código enviado ao novo endereço. Alterações de tipo de
                      perfil são exclusivas da administração no painel de Gerenciamento.
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: Notificações */}
            {activeTab === 'notificacoes' && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900">Notificações</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configure como deseja receber suas notificações.
                  </p>
                </div>

                <div className="border border-slate-200 rounded-2xl p-6 space-y-4">
                  {[
                    {
                      key: 'receiveNotifications' as const,
                      label: 'Receber notificações',
                      icon: Bell,
                    },
                    {
                      key: 'eventCreated' as const,
                      label: 'Evento criado por quem você segue',
                      icon: Calendar,
                    },
                    {
                      key: 'eventReminder' as const,
                      label: 'Lembrete de evento próximo',
                      icon: Megaphone,
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    const enabled = notifPrefs[item.key];
                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-4 border border-slate-200 rounded-xl px-4 py-3"
                      >
                        <div className="flex items-center gap-3 text-xs sm:text-sm font-medium text-slate-800">
                          <Icon className="w-4 h-4 text-slate-500" />
                          <span>{item.label}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setNotifPrefs((prev) => ({
                              ...prev,
                              [item.key]: !prev[item.key],
                            }))
                          }
                          className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                            enabled ? 'bg-emerald-500' : 'bg-slate-300'
                          }`}
                        >
                          <div
                            className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                              enabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}

                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setNotifPrefs(user.notificationPrefs)}
                      className="px-5 py-2 rounded-xl bg-[#BCE7FA] hover:bg-[#9cdbf7] text-slate-900 font-semibold text-xs cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={saveNotificationEdits}
                      className="px-5 py-2 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] text-emerald-950 font-semibold text-xs cursor-pointer"
                    >
                      Salvar edições
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: Sobre */}
            {activeTab === 'sobre' && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900">Sobre</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Informações institucionais e documentos do SEA IFCE.
                  </p>
                </div>

                <div className="border border-slate-200 rounded-2xl p-6 space-y-3">
                  {[
                    {
                      id: 'conta',
                      title: 'Sobre sua conta',
                      body: `Conta vinculada ao e-mail ${user.email}${
                        user.matriculaOrCpf ? ` (${user.matriculaOrCpf})` : ''
                      } no perfil ${user.roleTitle}.`,
                    },
                    {
                      id: 'privacidade',
                      title: 'Política de privacidade',
                      body: 'Seus dados cadastrais são utilizados exclusivamente para gestão de inscrições, controle de frequência e emissão de certificados digitais autenticados pelo IFCE Campus Cedro.',
                    },
                    {
                      id: 'termos',
                      title: 'Termos de uso',
                      body: 'A emissão de certificados depende da validação de presença pelo código do evento gerado pela coordenação organizadora.',
                    },
                  ].map((item) => (
                    <div key={item.id}>
                      <button
                        type="button"
                        onClick={() =>
                          setAboutModal(aboutModal === item.id ? null : item.id)
                        }
                        className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs sm:text-sm font-medium text-slate-800 cursor-pointer"
                      >
                        <span>{item.title}</span>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </button>
                      {aboutModal === item.id && (
                        <div className="mt-2 px-4 py-3 rounded-xl bg-slate-50 text-xs text-slate-600 leading-relaxed">
                          {item.body}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Bottom Toggle (Screenshot 7) */}
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={toggleShowCreatedEvents}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                  showEvents ? 'bg-sky-500' : 'bg-slate-300'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                    showEvents ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
              <span className="text-xs font-semibold text-slate-700">
                Mostrar seus eventos criados no perfil
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Delete Account Confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md sm:max-w-lg w-full p-7 sm:p-8 text-center shadow-2xl border border-slate-100">
            <h3 className="font-display font-bold text-xl sm:text-2xl text-slate-900">
              Excluir conta permanentemente?
            </h3>
            <p className="text-sm sm:text-base text-slate-500 mt-3 leading-relaxed">
              Esta ação removerá seu perfil e suas inscrições ativas no SEA IFCE.
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-all duration-150 hover:shadow-sm cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={onDeleteAccount}
                className="flex-1 py-3 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-sm font-semibold transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
              >
                Excluir conta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Secure Email Change Modal */}
      {emailModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg sm:max-w-xl w-full p-7 sm:p-8 shadow-2xl border border-slate-100 relative">
            <button
              type="button"
              onClick={() => setEmailModalOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 hover:scale-105 transition-all duration-150 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4 pr-8">
              <span className="w-11 h-11 rounded-full bg-[#DDF2FD] text-sky-700 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </span>
              <div>
                <h3 className="font-display font-bold text-lg sm:text-xl text-slate-900">
                  Alterar e-mail com segurança
                </h3>
                <p className="text-xs sm:text-sm text-slate-500">
                  {emailStep === 'request'
                    ? 'Etapa 1 de 2 · Confirme sua identidade'
                    : 'Etapa 2 de 2 · Valide o novo endereço'}
                </p>
              </div>
            </div>

            {emailStep === 'request' ? (
              <form onSubmit={handleRequestEmailSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                    Senha atual
                  </label>
                  <input
                    type="password"
                    required
                    value={emailCurrentPass}
                    onChange={(e) => setEmailCurrentPass(e.target.value)}
                    placeholder="Digite sua senha atual"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm sm:text-base focus:outline-none focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                    Novo endereço de e-mail
                  </label>
                  <input
                    type="email"
                    required
                    value={pendingNewEmail}
                    onChange={(e) => setPendingNewEmail(e.target.value)}
                    placeholder="novo.email@ifce.edu.br"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm sm:text-base focus:outline-none focus:border-sky-400"
                  />
                </div>

                {emailErr && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
                    {emailErr}
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setEmailModalOpen(false)}
                    className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-all duration-150 hover:shadow-sm cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={emailBusy}
                    className="px-5 py-2.5 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] text-emerald-950 text-sm font-semibold transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
                  >
                    {emailBusy ? 'Enviando...' : 'Enviar código'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleConfirmEmailSubmit} className="space-y-4">
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  {emailSentStatus ? (
                    <>
                      Enviamos um código de 5 dígitos para <strong>{pendingNewEmail}</strong>.
                      Informe o código abaixo para concluir a troca de e-mail.
                    </>
                  ) : (
                    <>
                      O envio automático por e-mail está indisponível neste servidor no momento.
                      Utilize o código abaixo para validar <strong>{pendingNewEmail}</strong>:
                    </>
                  )}
                </p>

                {emailDemoCode && !emailSentStatus && (
                  <div className="rounded-xl bg-[#EBF9EF] border border-[#8CE8A4] px-4 py-2.5 text-sm font-semibold text-emerald-950 text-center tracking-widest">
                    Código: {emailDemoCode}
                  </div>
                )}

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                    Código de verificação (5 dígitos)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={5}
                    value={emailCode}
                    onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="00000"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-center font-mono text-lg tracking-[0.4em] focus:outline-none focus:border-emerald-400"
                  />
                </div>

                {emailErr && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
                    {emailErr}
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setEmailStep('request')}
                    className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-all duration-150 hover:shadow-sm cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    disabled={emailBusy || emailCode.length !== 5}
                    className="px-5 py-2.5 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] disabled:opacity-60 text-emerald-950 text-sm font-semibold transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
                  >
                    {emailBusy ? 'Confirmando...' : 'Confirmar e-mail'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Secure Password Change Modal */}
      {passModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg sm:max-w-xl w-full p-7 sm:p-8 shadow-2xl border border-slate-100 relative">
            <button
              type="button"
              onClick={() => setPassModalOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 hover:scale-105 transition-all duration-150 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4 pr-8">
              <span className="w-11 h-11 rounded-full bg-[#EBF9EF] text-emerald-700 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </span>
              <div>
                <h3 className="font-display font-bold text-lg sm:text-xl text-slate-900">
                  Alterar senha da conta
                </h3>
                <p className="text-xs sm:text-sm text-slate-500">
                  Mínimo de 6 caracteres com letras e números.
                </p>
              </div>
            </div>

            <form onSubmit={handleChangePasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Senha atual
                </label>
                <div className="relative">
                  <input
                    type={showPassFields ? 'text' : 'password'}
                    required
                    value={currentPass}
                    onChange={(e) => setCurrentPass(e.target.value)}
                    placeholder="Digite sua senha atual"
                    className="w-full px-4 py-2.5 pr-11 rounded-xl border border-slate-200 text-sm sm:text-base focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassFields((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassFields ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Nova senha
                </label>
                <input
                  type={showPassFields ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Ex.: Sea2026Ifce"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm sm:text-base focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Confirmar nova senha
                </label>
                <input
                  type={showPassFields ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm sm:text-base focus:outline-none focus:border-emerald-400"
                />
              </div>

              {passErr && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
                  {passErr}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setPassModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-all duration-150 hover:shadow-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={passBusy}
                  className="px-6 py-2.5 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] text-emerald-950 text-sm font-semibold transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
                >
                  {passBusy ? 'Atualizando...' : 'Atualizar senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
