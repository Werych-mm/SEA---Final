import React from 'react';
import { ShieldCheck, CalendarCheck, Award } from 'lucide-react';

export function HelpView() {
  const topics = [
    {
      icon: ShieldCheck,
      title: 'Acesso e Perfis de Usuário',
      desc: 'Servidores, estudantes e participantes externos acessam com e-mail (@gmail.com ou outro válido) e senha. Servidores e administradores podem criar eventos e gerenciar presenças.',
    },
    {
      icon: CalendarCheck,
      title: 'Código de Presença em Eventos',
      desc: 'Após o horário de início do evento, o servidor organizador pode gerar um código único de 5 dígitos (ex: A1B2C) na aba "Seus eventos". Os participantes têm até 24 horas após o término do evento para inserir esse código em "Suas inscrições" e confirmar frequência.',
    },
    {
      icon: Award,
      title: 'Certificados Automáticos',
      desc: 'Assim que a presença é confirmada pelo código do evento ou validada pelo organizador, o botão "Gerar certificado" é liberado automaticamente com código de autenticidade verificável.',
    },
  ];

  return (
    <div className="max-w-4xl 2xl:max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Central de Ajuda</h1>
        <p className="text-sm text-slate-500 mt-1">
          Orientações rápidas para uso do Sistema de Eventos Acadêmicos (SEA) do IFCE Campus Cedro.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {topics.map((t) => {
          const Icon = t.icon;
          return (
            <div
              key={t.title}
              className="bg-white border border-[#B7ECC6] rounded-2xl p-5 space-y-2.5 shadow-xs"
            >
              <div className="w-10 h-10 rounded-xl bg-[#EBF9EF] text-emerald-700 flex items-center justify-center">
                <Icon className="w-5 h-5" />
              </div>
              <h2 className="font-display font-bold text-base text-slate-900">{t.title}</h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{t.desc}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
