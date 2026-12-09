import React from 'react';
import { Download, Printer, X, ShieldCheck, Award } from 'lucide-react';
import { CertificateData } from '../types';
import { IfceCampusLogo } from './BrandLogo';

interface CertificateModalProps {
  certificate: CertificateData;
  onClose: () => void;
}

interface TextSegment {
  text: string;
  bold?: boolean;
}

function drawWrappedRichText(
  ctx: CanvasRenderingContext2D,
  segments: TextSegment[],
  centerX: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
  fontSize: number
) {
  const words: Array<{ text: string; bold: boolean }> = [];
  for (const seg of segments) {
    const tokens = seg.text.split(/(\s+)/);
    for (const tok of tokens) {
      if (tok.length > 0) {
        words.push({ text: tok, bold: Boolean(seg.bold) });
      }
    }
  }

  const lines: Array<Array<{ text: string; bold: boolean; width: number }>> = [];
  let currentLine: Array<{ text: string; bold: boolean; width: number }> = [];
  let currentWidth = 0;

  for (const w of words) {
    ctx.font = `${w.bold ? 'bold ' : ''}${fontSize}px sans-serif`;
    const width = ctx.measureText(w.text).width;
    const isSpace = /^\s+$/.test(w.text);
    if (currentLine.length === 0 && isSpace) continue;

    if (currentWidth + width > maxWidth && currentLine.length > 0 && !isSpace) {
      while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
        currentWidth -= currentLine.pop()!.width;
      }
      lines.push(currentLine);
      currentLine = [];
      currentWidth = 0;
    }

    currentLine.push({ text: w.text, bold: w.bold, width });
    currentWidth += width;
  }
  if (currentLine.length > 0) {
    while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
      currentLine.pop();
    }
    if (currentLine.length > 0) lines.push(currentLine);
  }

  let y = startY;
  for (const line of lines) {
    const totalW = line.reduce((acc, item) => acc + item.width, 0);
    let x = centerX - totalW / 2;
    for (const item of line) {
      ctx.font = `${item.bold ? 'bold ' : ''}${fontSize}px sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(item.text, x, y);
      x += item.width;
    }
    y += lineHeight;
  }
  return y;
}

export function CertificateModal({ certificate, onClose }: CertificateModalProps) {
  function handleDownloadPng() {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 1130;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Pure white background matching designer's template
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Top-left organic mint-green wave + thin blue contour
    ctx.save();
    ctx.fillStyle = '#63E388';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(330, 0);
    ctx.bezierCurveTo(285, 85, 295, 130, 175, 130);
    ctx.bezierCurveTo(105, 130, 145, 215, 120, 275);
    ctx.bezierCurveTo(95, 325, 40, 320, 0, 355);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#2563EB';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(350, 0);
    ctx.bezierCurveTo(300, 105, 215, 82, 85, 82);
    ctx.bezierCurveTo(-15, 82, -5, 145, 35, 215);
    ctx.bezierCurveTo(75, 285, 55, 345, 0, 385);
    ctx.stroke();
    ctx.restore();

    // Bottom-right layered sky-blue waves
    ctx.save();
    ctx.fillStyle = '#5CC8F2';
    ctx.beginPath();
    ctx.moveTo(1600, 1130);
    ctx.lineTo(1055, 1130);
    ctx.bezierCurveTo(1165, 1055, 1270, 1040, 1380, 995);
    ctx.bezierCurveTo(1485, 955, 1545, 895, 1600, 825);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#BAE6FD';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(1035, 1130);
    ctx.bezierCurveTo(1150, 1045, 1265, 1030, 1375, 985);
    ctx.bezierCurveTo(1480, 945, 1545, 882, 1600, 808);
    ctx.stroke();

    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(1360, 1130);
    ctx.bezierCurveTo(1450, 1070, 1530, 1035, 1600, 960);
    ctx.stroke();
    ctx.restore();

    // Centered IFCE Campus Cedro logo at top
    const logoX = 635;
    const logoY = 55;
    const cell = 20;
    const gap = 5;
    // Red circle (top-left)
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(logoX + cell / 2, logoY + cell / 2, cell / 2, 0, Math.PI * 2);
    ctx.fill();
    // Green IFCE blocks
    ctx.fillStyle = '#16A34A';
    const blocks: Array<[number, number]> = [
      [1, 0],
      [2, 0],
      [0, 1],
      [1, 1],
      [0, 2],
      [1, 2],
      [2, 2],
      [0, 3],
      [1, 3],
    ];
    for (const [col, row] of blocks) {
      ctx.beginPath();
      ctx.roundRect(logoX + col * (cell + gap), logoY + row * (cell + gap), cell, cell, 3);
      ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('INSTITUTO FEDERAL', logoX + 86, logoY + 42);
    ctx.fillStyle = '#334155';
    ctx.font = '22px sans-serif';
    ctx.fillText('Ceará', logoX + 86, logoY + 69);
    ctx.fillText('Campus Cedro', logoX + 86, logoY + 94);

    // Title: CERTIFICADO
    ctx.fillStyle = '#2E8B57';
    ctx.font = '300 96px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CERTIFICADO', 800, 365);

    // Body text
    ctx.fillStyle = '#0F172A';
    const docText = certificate.participantDocument
      ? ` (${certificate.participantDocument})`
      : '';
    const segments: TextSegment[] = [
      { text: 'Certificamos que ' },
      { text: certificate.participantName, bold: true },
      { text: `${docText} participou na qualidade de ` },
      { text: certificate.participantRole, bold: true },
      { text: ` do(a) ${certificate.eventType.toLowerCase()} ` },
      { text: `“${certificate.eventTitle}”`, bold: true },
      { text: ', realizado no(a) ' },
      { text: certificate.eventLocation, bold: true },
      { text: ', em ' },
      { text: certificate.eventDate, bold: true },
      { text: ', integralizando carga horária total de ' },
      { text: String(certificate.workloadHours), bold: true },
      { text: ' horas.' },
    ];

    drawWrappedRichText(ctx, segments, 800, 515, 1180, 62, 34);

    // Signature block centered
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(350, 845);
    ctx.lineTo(1250, 845);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#0F172A';
    ctx.font = '28px sans-serif';
    ctx.fillText(certificate.organizerName, 800, 892);
    ctx.fillStyle = '#334155';
    ctx.font = '22px sans-serif';
    ctx.fillText('Organizador', 800, 960);

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `Certificado_${certificate.certificateCode}.png`;
    a.click();
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl max-w-5xl w-full overflow-hidden border border-slate-200">
        {/* Toolbar */}
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex flex-wrap items-center gap-3">
            <Award className="w-5 h-5 text-emerald-600" />
            <h3 className="font-display font-bold text-base sm:text-lg text-slate-900">
              Certificado Digital
            </h3>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs bg-sky-50 border border-sky-200 text-sky-900 px-3 py-1 rounded-lg tabular-nums">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              {certificate.certificateCode}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#67E38C] hover:bg-[#4ED878] text-emerald-950 font-semibold text-xs sm:text-sm transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Baixar PNG
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-semibold text-xs sm:text-sm transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Imprimir / Salvar PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-200/70 hover:text-slate-700 hover:scale-105 transition-all duration-150 cursor-pointer"
              aria-label="Fechar certificado"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Certificate Canvas matching designer's PNG */}
        <div className="p-6 sm:p-8 bg-slate-100/80">
          <div
            id="printable-certificate"
            className="relative bg-white rounded-2xl shadow-md overflow-hidden px-8 sm:px-16 py-10 sm:py-14 text-center"
          >
            {/* Top-left organic mint-green wave + blue contour */}
            <svg
              viewBox="0 0 360 360"
              className="pointer-events-none absolute -top-2 -left-2 w-40 sm:w-52 h-auto"
              aria-hidden="true"
            >
              <path
                d="M0 0 H300 C255 75, 260 115, 160 115 C95 115, 135 190, 110 245 C85 295, 35 295, 0 325 Z"
                fill="#63E388"
              />
              <path
                d="M320 0 C275 95, 195 75, 78 75 C-10 75, 0 132, 35 195 C72 260, 55 315, 0 350"
                fill="none"
                stroke="#2563EB"
                strokeWidth="1.8"
              />
            </svg>

            {/* Bottom-right layered sky-blue wave */}
            <svg
              viewBox="0 0 460 280"
              className="pointer-events-none absolute -bottom-1 -right-1 w-52 sm:w-72 h-auto"
              aria-hidden="true"
            >
              <path
                d="M460 280 H20 C115 215, 200 205, 290 165 C375 128, 418 75, 460 15 Z"
                fill="#5CC8F2"
              />
              <path
                d="M0 280 C100 208, 195 195, 285 155 C370 118, 415 62, 460 0"
                fill="none"
                stroke="#BAE6FD"
                strokeWidth="3"
              />
              <path
                d="M250 280 C325 225, 395 195, 460 130"
                fill="none"
                stroke="#7DD3FC"
                strokeWidth="2"
              />
            </svg>

            {/* Content Layer */}
            <div className="relative z-10 flex flex-col items-center">
              <div className="mb-8">
                <IfceCampusLogo />
              </div>

              <h2 className="font-display text-3xl sm:text-5xl font-light tracking-[0.06em] text-[#2E8B57] uppercase">
                CERTIFICADO
              </h2>

              <p className="mt-8 text-sm sm:text-lg text-slate-900 leading-relaxed max-w-2xl mx-auto">
                Certificamos que{' '}
                <strong className="font-bold">{certificate.participantName}</strong>
                {certificate.participantDocument ? ` (${certificate.participantDocument})` : ''}{' '}
                participou na qualidade de{' '}
                <strong className="font-bold">{certificate.participantRole}</strong> do(a){' '}
                {certificate.eventType.toLowerCase()}{' '}
                <strong className="font-bold">&ldquo;{certificate.eventTitle}&rdquo;</strong>,
                realizado no(a) <strong className="font-bold">{certificate.eventLocation}</strong>,
                em <strong className="font-bold">{certificate.eventDate}</strong>, integralizando
                carga horária total de{' '}
                <strong className="font-bold tabular-nums">{certificate.workloadHours}</strong>{' '}
                horas.
              </p>

              <div className="mt-14 w-full max-w-md mx-auto">
                <div className="border-t border-slate-500 pt-2.5">
                  <div className="text-sm sm:text-base text-slate-900">
                    {certificate.organizerName}
                  </div>
                  <div className="text-xs text-slate-600 mt-3">Organizador</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
