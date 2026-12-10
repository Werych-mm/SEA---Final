import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  CheckCircle2,
  User,
  Camera,
  ArrowLeft,
} from 'lucide-react';
import { SeaLogo } from './BrandLogo';
import { UserAccount, UserRole } from '../types';
import authBannerImg from '../assets/banner_c88b2393.png';
import docenteAvatarImg from '../assets/avatars/docente.png';
import estudanteAvatarImg from '../assets/avatars/estudante.png';
import externoAvatarImg from '../assets/avatars/externo.png';
import { apiFetch } from '../lib/api';

interface AuthFlowProps {
  onAuthenticated: (user: UserAccount, token: string) => void;
}

type AuthStep =
  | 'role-select'
  | 'login'
  | 'reg-dados'
  | 'reg-perfil'
  | 'reg-email'
  | 'reg-verify'
  | 'reg-done';

export function AuthFlow({ onAuthenticated }: AuthFlowProps) {
  const [step, setStep] = useState<AuthStep>('role-select');
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [forgotInfo, setForgotInfo] = useState(false);

  // Registration fields
  const [fullName, setFullName] = useState('');
  const [matriculaOrSiape, setMatriculaOrSiape] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPwd, setShowRegPwd] = useState(false);
  const [showRegConfirmPwd, setShowRegConfirmPwd] = useState(false);

  // Perfil fields
  const [bio, setBio] = useState('');
  const [cargo, setCargo] = useState('');
  const [periodo, setPeriodo] = useState('');
  const [curso, setCurso] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [regEmail, setRegEmail] = useState('');

  // Verification
  const [digits, setDigits] = useState(['', '', '', '', '']);
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [createdUser, setCreatedUser] = useState<UserAccount | null>(null);
  const [authToken, setAuthToken] = useState<string>('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeRole = selectedRole ?? UserRole.Docente;
  const totalSteps = activeRole === UserRole.Externo ? 3 : 4;

  function renderProgress(currentStep: number) {
    return (
      <div
        className={`grid gap-2 mt-3 mb-6 ${
          totalSteps === 3 ? 'grid-cols-3' : 'grid-cols-4'
        }`}
      >
        {Array.from({ length: totalSteps }, (_, idx) => (
          <div
            key={idx}
            className={`h-1 rounded-full transition-colors ${
              idx < currentStep ? 'bg-[#5CC8F2]' : 'bg-slate-200'
            }`}
          />
        ))}
      </div>
    );
  }

  function resetAuthFlowToLogin() {
    setError(null);
    setForgotInfo(false);
    setStep('login');
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier,
          password,
          expectedRole: activeRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Falha ao entrar.');
        return;
      }
      onAuthenticated(data.user, data.token);
    } catch {
      setError('Erro de conexão com o servidor.');
    } finally {
      setLoading(false);
    }
  }

  function handleAvatarFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  function composeRoleTitle(): string {
    if (activeRole === UserRole.Docente) {
      return cargo.trim() || 'Servidor — IFCE Campus Cedro';
    }
    if (activeRole === UserRole.Estudante) {
      const c = curso.trim();
      const p = periodo.trim();
      if (c && p) return `${c} (${p})`;
      if (c) return c;
      if (p) return `Estudante — ${p}`;
      return 'Estudante — IFCE Campus Cedro';
    }
    return 'Não sou do campus';
  }

  async function submitRegistration() {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: fullName,
          email: regEmail,
          password: regPassword,
          matriculaOrCpf: activeRole === UserRole.Externo ? '' : matriculaOrSiape,
          role: activeRole,
          roleTitle: composeRoleTitle(),
          bio,
          avatarUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erro ao enviar verificação.');
        return;
      }
      setEmailSent(Boolean(data.emailSent));
      setDemoCode(data.demoCode || null);
      setDigits(['', '', '', '', '']);
      setStep('reg-verify');
    } catch {
      setError('Erro de conexão ao registrar conta.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResendCode() {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: regEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Não foi possível reenviar o código.');
        return;
      }
      setEmailSent(Boolean(data.emailSent));
      setDemoCode(data.demoCode || null);
      setDigits(['', '', '', '', '']);
    } catch {
      setError('Erro de conexão ao reenviar código.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const code = digits.join('');
    if (code.length < 5) {
      setError('Digite os 5 dígitos do código de verificação.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: regEmail, code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Código inválido.');
        return;
      }
      setCreatedUser(data.user);
      setAuthToken(data.token);
      setStep('reg-done');
    } catch {
      setError('Erro ao verificar código.');
    } finally {
      setLoading(false);
    }
  }

  function handleDigitChange(index: number, value: string) {
    const clean = value.replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    if (clean && index < 4) {
      const el = document.getElementById(`otp-digit-${index + 1}`);
      el?.focus();
    }
  }

  return (
    <div className="min-h-screen w-full bg-white relative overflow-hidden flex flex-col lg:flex-row items-center justify-center p-6 lg:p-0">
      {/* Organic Figma corner waves (shown on small/medium screens when stacked) */}
      <svg
        viewBox="0 0 420 340"
        className="pointer-events-none absolute -top-12 -left-16 w-[320px] md:w-[400px] lg:hidden"
        aria-hidden="true"
      >
        <path
          d="M0 0 H315 C265 55, 285 130, 195 170 C110 210, 95 270, 0 295 Z"
          fill="#63E388"
        />
        <path
          d="M275 0 C225 45, 240 120, 145 155 C75 180, 55 240, 0 270"
          fill="none"
          stroke="#2563EB"
          strokeWidth="1.5"
          opacity="0.5"
        />
      </svg>

      <svg
        viewBox="0 0 480 340"
        className="pointer-events-none absolute -bottom-14 -left-12 w-[380px] md:w-[500px] lg:hidden"
        aria-hidden="true"
      >
        <path
          d="M0 340 V80 C95 110, 130 185, 235 215 C325 240, 365 295, 440 340 Z"
          fill="#5CC8F2"
        />
        <path
          d="M0 105 C90 135, 130 205, 230 230 C320 250, 355 300, 420 340"
          fill="none"
          stroke="#BAE6FD"
          strokeWidth="2.5"
          opacity="0.85"
        />
      </svg>

      {/* Large-screen (notebook/PC) side-by-side left banner */}
      <div className="hidden lg:flex lg:items-center lg:justify-start lg:h-screen lg:sticky lg:top-0 shrink-0 bg-white">
        <img
          src={authBannerImg}
          alt="SEA IFCE — Sistema de eventos acadêmicos"
          className="h-screen w-auto max-w-[54vw] object-contain object-left select-none"
        />
      </div>

      {/* Stacked logo on smaller screens + Right auth card */}
      <div className="relative z-10 w-full max-w-5xl lg:max-w-none lg:flex-1 flex flex-col items-center justify-center gap-8 lg:gap-0 lg:p-10">
        {/* Small/medium screen brand showcase */}
        <div className="flex flex-col items-center justify-center text-center px-4 py-4 lg:hidden">
          <SeaLogo size="lg" showSubtitle />
        </div>

        {/* Auth Card */}
        <div className="w-full max-w-[420px] mx-auto bg-white rounded-3xl shadow-[0_18px_50px_rgba(15,23,42,0.08)] border border-slate-100 p-7 sm:p-9">
          {error && (
            <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
              {error}
            </div>
          )}

          {/* STEP 1: Role Selection ("Bem vindo ao SEA!") */}
          {step === 'role-select' && (
            <div>
              <h1 className="font-display text-2xl font-bold text-[#2AB4F0] text-center">
                Bem vindo ao SEA!
              </h1>
              <p className="text-xs sm:text-sm text-slate-700 text-center mt-2 leading-relaxed">
                Selecione seu perfil de usuário para participar dos eventos do IFCE campus Cedro.
              </p>

              <div className="mt-6 space-y-3">
                {[
                  {
                    role: UserRole.Docente,
                    title: 'Servidor',
                    avatarSrc: docenteAvatarImg,
                  },
                  {
                    role: UserRole.Estudante,
                    title: 'Estudante',
                    avatarSrc: estudanteAvatarImg,
                  },
                  {
                    role: UserRole.Externo,
                    title: 'Participante externo',
                    avatarSrc: externoAvatarImg,
                  },
                ].map((opt) => {
                  const active = selectedRole === opt.role;
                  return (
                    <button
                      key={opt.role}
                      type="button"
                      onClick={() => {
                        setSelectedRole(opt.role);
                        setError(null);
                      }}
                      className={`w-full flex items-center justify-between gap-4 px-3 py-2 rounded-2xl transition-colors cursor-pointer ${
                        active ? 'bg-[#F2FDF5]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div
                          className={`w-14 h-14 rounded-full overflow-hidden flex items-end justify-center pt-1.5 shrink-0 border transition-colors ${
                            active
                              ? 'bg-[#C1F4CC] border-[#67E38C]'
                              : 'bg-slate-100 border-slate-200'
                          }`}
                        >
                          <img
                            src={opt.avatarSrc}
                            alt={opt.title}
                            className="w-12 h-12 object-contain object-bottom"
                          />
                        </div>
                        <span className="text-sm font-bold text-slate-800">{opt.title}</span>
                      </div>

                      <span
                        className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center transition-colors ${
                          active ? 'border-emerald-500 bg-emerald-500' : 'border-slate-500'
                        }`}
                      >
                        {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={!selectedRole}
                onClick={() => {
                  setError(null);
                  setIdentifier('');
                  setPassword('');
                  setForgotInfo(false);
                  setStep('login');
                }}
                className={`mt-8 w-full py-2.5 rounded-full font-semibold text-sm transition-colors ${
                  selectedRole
                    ? 'bg-[#6EE890] hover:bg-[#4ED878] text-emerald-950 cursor-pointer'
                    : 'bg-[#BEF4CD] text-emerald-950/50 cursor-not-allowed'
                }`}
              >
                Continuar
              </button>
            </div>
          )}

          {/* STEP 2: Login (per role) */}
          {step === 'login' && (
            <form onSubmit={handleLoginSubmit}>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setForgotInfo(false);
                  setStep('role-select');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 mb-3 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Voltar
              </button>
              <h1 className="font-display text-2xl font-bold text-slate-900 text-center">Login</h1>

              <div className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {activeRole === UserRole.Estudante
                      ? 'E-mail ou Matrícula'
                      : activeRole === UserRole.Docente
                        ? 'E-mail ou SIAPE'
                        : 'Email'}
                  </label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={
                      activeRole === UserRole.Estudante
                        ? 'seu.email@gmail.com ou número da matrícula'
                        : activeRole === UserRole.Docente
                          ? 'seu.email@gmail.com ou número do SIAPE'
                          : 'Email'
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                  />
                  {activeRole === UserRole.Docente && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Você pode acessar com seu e-mail ou com o número do SIAPE.
                    </p>
                  )}
                  {activeRole === UserRole.Estudante && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Você pode acessar com seu e-mail ou com o número da matrícula.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Senha
                  </label>
                  <div className="relative">
                    <input
                      type={showPwd ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Senha"
                      className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep('role-select');
                  }}
                  className="text-sky-500 hover:underline cursor-pointer"
                >
                  Alterar perfil
                </button>
                <button
                  type="button"
                  onClick={() => setForgotInfo((v) => !v)}
                  className="text-sky-500 hover:underline cursor-pointer"
                >
                  Esqueci minha senha
                </button>
              </div>

              {forgotInfo && (
                <div className="mt-3 rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-[11px] text-sky-900">
                  Para recuperar o acesso, entre em contato com a administração pelo e-mail{' '}
                  <strong>admin@gmail.com</strong>.
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="mt-6 w-full py-2.5 rounded-full bg-[#6EE890] hover:bg-[#4ED878] text-emerald-950 font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Autenticando...' : 'Entrar'}
              </button>

              <div className="mt-4 text-center text-xs text-slate-600">
                Não tem uma conta?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep('reg-dados');
                  }}
                  className="font-bold text-slate-900 hover:underline cursor-pointer"
                >
                  Cadastre-se
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: Registration - Seus dados */}
          {step === 'reg-dados' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!fullName.trim() || /\d/.test(fullName)) {
                  setError('O nome de usuário não pode conter números.');
                  return;
                }
                if (activeRole !== UserRole.Externo && !/^\d+$/.test(matriculaOrSiape.trim())) {
                  setError(
                    activeRole === UserRole.Docente
                      ? 'O SIAPE deve conter apenas números.'
                      : 'A matrícula deve conter apenas números.'
                  );
                  return;
                }
                if (regPassword !== regConfirmPassword) {
                  setError('As senhas digitadas não coincidem.');
                  return;
                }
                setError(null);
                setStep('reg-perfil');
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep('login');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 mb-3 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Voltar
              </button>
              <h2 className="font-display text-xl font-bold text-slate-900 text-center">
                Seus dados
              </h2>
              {renderProgress(1)}

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nome de usuário
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value.replace(/\d/g, ''))}
                    placeholder="Nome"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-400"
                  />
                </div>

                {activeRole === UserRole.Externo ? (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Email
                    </label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="Email"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-400"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {activeRole === UserRole.Docente ? 'SIAPE' : 'Matrícula'}
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      value={matriculaOrSiape}
                      onChange={(e) => setMatriculaOrSiape(e.target.value.replace(/\D/g, ''))}
                      placeholder={
                        activeRole === UserRole.Docente
                          ? 'Número do SIAPE'
                          : 'Número da matrícula'
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-400"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Senha</label>
                  <div className="relative">
                    <input
                      type={showRegPwd ? 'text' : 'password'}
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Senha"
                      className="w-full px-3.5 py-2 pr-10 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showRegPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Confirmar senha
                  </label>
                  <div className="relative">
                    <input
                      type={showRegConfirmPwd ? 'text' : 'password'}
                      required
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Senha"
                      className="w-full px-3.5 py-2 pr-10 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegConfirmPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showRegConfirmPwd ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="mt-6 w-full py-2.5 rounded-full bg-[#6EE890] hover:bg-[#4ED878] text-emerald-950 font-semibold text-sm transition-colors cursor-pointer"
              >
                Continuar
              </button>

              <div className="mt-4 text-center text-xs text-slate-600">
                Já tem uma conta?{' '}
                <button
                  type="button"
                  onClick={resetAuthFlowToLogin}
                  className="font-bold text-slate-900 hover:underline cursor-pointer"
                >
                  Faça login
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: Registration - Perfil */}
          {step === 'reg-perfil' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError(null);
                if (activeRole === UserRole.Externo) {
                  await submitRegistration();
                } else {
                  setStep('reg-email');
                }
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep('reg-dados');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 mb-3 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Voltar
              </button>
              <h2 className="font-display text-xl font-bold text-slate-900 text-center">Perfil</h2>
              {renderProgress(2)}

              <div className="flex flex-col items-center mb-5">
                <label className="relative cursor-pointer group">
                  <div className="w-20 h-20 rounded-full bg-[#EBF9EF] border border-[#C1F4CC] overflow-hidden flex items-center justify-center text-emerald-700">
                    {avatarUrl ? (
                      <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-9 h-9 text-emerald-600/80" />
                    )}
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-700 shadow-xs group-hover:bg-slate-50 transition-colors">
                    <Camera className="w-3.5 h-3.5" />
                  </span>
                  <input type="file" accept="image/*" onChange={handleAvatarFile} className="hidden" />
                </label>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Bio</label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Descrição"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-400 resize-none"
                  />
                </div>

                {activeRole === UserRole.Docente && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Cargo</label>
                    <input
                      type="text"
                      value={cargo}
                      onChange={(e) => setCargo(e.target.value)}
                      placeholder="Seu cargo no campus"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-400"
                    />
                  </div>
                )}

                {activeRole === UserRole.Estudante && (
                  <div className="grid grid-cols-12 gap-3">
                    <div className="col-span-5">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Período
                      </label>
                      <input
                        type="text"
                        value={periodo}
                        onChange={(e) => setPeriodo(e.target.value)}
                        placeholder="Semestre"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-400"
                      />
                    </div>
                    <div className="col-span-7">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Curso
                      </label>
                      <input
                        type="text"
                        value={curso}
                        onChange={(e) => setCurso(e.target.value)}
                        placeholder="Curso"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-400"
                      />
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-6 w-full py-2.5 rounded-full bg-[#6EE890] hover:bg-[#4ED878] text-emerald-950 font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Enviando...' : 'Continuar'}
              </button>

              <div className="mt-4 text-center text-xs text-slate-600">
                Já tem uma conta?{' '}
                <button
                  type="button"
                  onClick={resetAuthFlowToLogin}
                  className="font-bold text-slate-900 hover:underline cursor-pointer"
                >
                  Faça login
                </button>
              </div>
            </form>
          )}

          {/* STEP 5: Registration - Email (Docente & Estudante only) */}
          {step === 'reg-email' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await submitRegistration();
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep('reg-perfil');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 mb-3 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Voltar
              </button>
              <h2 className="font-display text-xl font-bold text-slate-900 text-center">Email</h2>
              {renderProgress(3)}

              <p className="text-xs text-slate-600 text-center leading-relaxed mb-6">
                Adicione um e-mail para receber notificações e validação da conta.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email de recuperação
                </label>
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="seu.email@gmail.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-400"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-8 w-full py-2.5 rounded-full bg-[#6EE890] hover:bg-[#4ED878] text-emerald-950 font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Enviando código...' : 'Continuar'}
              </button>

              <div className="mt-4 text-center text-xs text-slate-600">
                Já tem uma conta?{' '}
                <button
                  type="button"
                  onClick={resetAuthFlowToLogin}
                  className="font-bold text-slate-900 hover:underline cursor-pointer"
                >
                  Faça login
                </button>
              </div>
            </form>
          )}

          {/* STEP 6: Registration - Verificação 5 dígitos */}
          {step === 'reg-verify' && (
            <form onSubmit={handleVerifyCode}>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(activeRole === UserRole.Externo ? 'reg-perfil' : 'reg-email');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 mb-3 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Voltar
              </button>
              <h2 className="font-display text-xl font-bold text-slate-900 text-center">
                Verificação
              </h2>
              {renderProgress(totalSteps)}

              <div className="text-center">
                <div className="text-sm font-bold text-slate-900">Verificar email</div>
                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                  {emailSent
                    ? `Enviamos um e-mail com um código de 5 dígitos para ${regEmail}. Verifique sua caixa de entrada ou spam e digite-o abaixo.`
                    : `Digite abaixo o código de 5 dígitos gerado para confirmar o e-mail ${regEmail}.`}
                </p>
              </div>

              {!emailSent && demoCode && (
                <div className="mt-3 rounded-xl bg-[#EEFBF2] border border-[#A6DFB6] px-3 py-2 text-center text-xs text-emerald-900">
                  Código de verificação:{' '}
                  <span className="font-mono font-bold tracking-widest">{demoCode}</span>
                </div>
              )}

              <div className="mt-5 flex justify-center gap-2.5">
                {digits.map((d, i) => (
                  <input
                    key={i}
                    id={`otp-digit-${i}`}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={d}
                    onChange={(e) => handleDigitChange(i, e.target.value)}
                    className="w-11 h-13 text-center font-mono text-lg font-bold rounded-xl border border-slate-300 focus:border-sky-400 focus:ring-2 focus:ring-sky-100 focus:outline-none"
                  />
                ))}
              </div>

              <div className="mt-3 flex items-center justify-between text-[11px] px-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleResendCode}
                  className="text-sky-500 hover:underline cursor-pointer"
                >
                  Reenviar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep(activeRole === UserRole.Externo ? 'reg-dados' : 'reg-email');
                  }}
                  className="text-sky-500 hover:underline cursor-pointer"
                >
                  Alterar email
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-6 w-full py-2.5 rounded-full bg-[#6EE890] hover:bg-[#4ED878] text-emerald-950 font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Validando...' : 'Criar conta'}
              </button>

              <div className="mt-4 text-center text-xs text-slate-600">
                Já tem uma conta?{' '}
                <button
                  type="button"
                  onClick={resetAuthFlowToLogin}
                  className="font-bold text-slate-900 hover:underline cursor-pointer"
                >
                  Faça login
                </button>
              </div>
            </form>
          )}

          {/* STEP 7: Cadastro finalizado */}
          {step === 'reg-done' && (
            <div className="text-center py-6">
              <div className="w-16 h-16 rounded-full border-2 border-[#5CC8F2]/40 text-[#5CC8F2] flex items-center justify-center mx-auto mb-5">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Cadastro finalizado.
              </h2>
              <p className="text-xs text-slate-500 mt-1.5">Aproveite sua experiência!</p>
              <button
                type="button"
                onClick={() => {
                  if (createdUser && authToken) onAuthenticated(createdUser, authToken);
                }}
                className="mt-7 w-full py-2.5 rounded-full bg-[#6EE890] hover:bg-[#4ED878] text-emerald-950 font-semibold text-sm transition-colors cursor-pointer"
              >
                Página inicial
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
