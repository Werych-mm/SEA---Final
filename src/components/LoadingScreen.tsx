import React, { useEffect, useState } from 'react';
import seaEmblemImg from '../assets/favicon.png';
import { IfceCampusLogo, SeaLogo } from './BrandLogo';

export function LoadingScreen() {
  const [slowWakeup, setSlowWakeup] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSlowWakeup(true);
    }, 3200);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen w-full bg-[#F7FDF9] relative overflow-hidden flex flex-col items-center justify-center px-6 py-10 text-slate-900 select-none"
    >
      {/* Subtle organic institutional waves matching AuthFlow */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-90"
        aria-hidden="true"
      >
        <path
          d="M0,0 L420,0 C310,120 220,210 0,275 Z"
          fill="#DCF7E3"
        />
        <path
          d="M1440,0 L1080,0 C1190,115 1295,185 1440,240 Z"
          fill="#E4F4FD"
        />
        <path
          d="M0,900 L0,660 C165,710 270,795 360,900 Z"
          fill="#E4F4FD"
        />
        <path
          d="M1440,900 L990,900 C1110,775 1255,690 1440,635 Z"
          fill="#DCF7E3"
        />
      </svg>

      {/* Center focal anchor */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full">
        {/* Emblem inside dual-tone spinning progress ring */}
        <div className="relative w-28 h-28 flex items-center justify-center">
          <svg
            viewBox="0 0 112 112"
            className="absolute inset-0 w-full h-full animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          >
            <circle
              cx="56"
              cy="56"
              r="50"
              fill="none"
              stroke="#DCF5E3"
              strokeWidth="4.5"
            />
            <circle
              cx="56"
              cy="56"
              r="50"
              fill="none"
              stroke="#5ED97F"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray="110 210"
            />
            <circle
              cx="56"
              cy="56"
              r="50"
              fill="none"
              stroke="#5CC8F2"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray="48 272"
              strokeDashoffset="-135"
            />
          </svg>

          <div className="w-20 h-20 rounded-full bg-white shadow-xs flex items-center justify-center p-1.5 overflow-hidden">
            <img
              src={seaEmblemImg}
              alt="Emblema SEA IFCE"
              className="w-full h-full object-contain"
            />
          </div>
        </div>

        {/* Brand wordmark */}
        <div className="mt-6 flex flex-col items-center">
          <SeaLogo size="md" />
          <p className="mt-1.5 text-xs font-medium text-slate-500">
            Sistema de Eventos Acadêmicos · IFCE Campus Cedro
          </p>
        </div>

        {/* Compositor-only indeterminate progress bar */}
        <div className="mt-7 w-56 h-1.5 rounded-full bg-[#DCF5E3] overflow-hidden">
          <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#5ED97F] to-[#5CC8F2] animate-sea-progress" />
        </div>

        <p className="mt-3.5 text-xs text-slate-600 font-medium min-h-[18px]">
          {slowWakeup
            ? 'Conectando ao servidor, aguarde alguns instantes...'
            : 'Carregando eventos e inscrições...'}
        </p>
      </div>

      {/* Bottom institutional mark */}
      <div className="relative z-10 mt-12 opacity-85">
        <IfceCampusLogo compact />
      </div>
    </div>
  );
}
