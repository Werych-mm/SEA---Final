import nodemailer from 'nodemailer';
import { getAllowedCorsOrigins } from './config';

export type EmailProvider = 'brevo' | 'resend' | 'smtp' | 'none';

export function getMailerStatus(): { configured: boolean; provider: EmailProvider } {
  if (process.env.BREVO_API_KEY?.trim()) {
    return { configured: true, provider: 'brevo' };
  }
  if (process.env.RESEND_API_KEY?.trim()) {
    return { configured: true, provider: 'resend' };
  }
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (host && user && pass) {
    return { configured: true, provider: 'smtp' };
  }
  return { configured: false, provider: 'none' };
}

function getPublicLogoUrl(): string | null {
  const httpsOrigin = getAllowedCorsOrigins().find((origin) => origin.startsWith('https://'));
  return httpsOrigin ? `${httpsOrigin}/src/assets/favicon.png` : null;
}

function buildEmailContent(params: {
  userName: string;
  code: string;
  purpose: 'register' | 'email-change';
}) {
  const isEmailChange = params.purpose === 'email-change';
  const subject = isEmailChange
    ? 'SEA IFCE — Código de confirmação de alteração de e-mail'
    : 'SEA IFCE — Código de verificação de cadastro';
  const intro = isEmailChange
    ? 'Recebemos uma solicitação para atualizar o endereço de e-mail da sua conta no SEA IFCE Campus Cedro.'
    : 'Use o código de 5 dígitos abaixo para confirmar seu cadastro no SEA IFCE Campus Cedro:';

  const safeName = params.userName.replace(/[<>&"]/g, '');
  const logoUrl = getPublicLogoUrl();
  const logoHtml = logoUrl
    ? `<div style="text-align: center; margin-bottom: 14px;"><img src="${logoUrl}" alt="SEA IFCE" width="56" height="56" style="display: inline-block; width: 56px; height: 56px; border-radius: 9999px;" /></div>`
    : '';
  const text = `Olá, ${params.userName}!\n\n${intro}\n\nCódigo de verificação: ${params.code}\n\nEste código expira em 15 minutos.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #d1fae5; border-radius: 16px; padding: 24px; background: #ffffff;">
      ${logoHtml}
      <h2 style="color: #065f46; margin: 0 0 12px; text-align: center;">SEA • IFCE Campus Cedro</h2>
      <p style="color: #334155; font-size: 14px; line-height: 1.5;">Olá, <strong>${safeName}</strong>!</p>
      <p style="color: #475569; font-size: 14px; line-height: 1.5;">${intro}</p>
      <div style="margin: 24px 0; padding: 16px; border-radius: 12px; background: #ecfdf5; border: 1px solid #86efac; text-align: center;">
        <span style="font-family: monospace; font-size: 28px; font-weight: bold; letter-spacing: 8px; color: #064e3b;">${params.code}</span>
      </div>
      <p style="color: #64748b; font-size: 12px;">Este código é válido por 15 minutos. Caso não tenha solicitado, ignore esta mensagem.</p>
    </div>
  `;

  return { subject, text, html };
}

export async function sendVerificationEmail(params: {
  to: string;
  userName: string;
  code: string;
  purpose: 'register' | 'email-change';
}): Promise<{ emailSent: boolean; reason?: string }> {
  const { subject, text, html } = buildEmailContent(params);
  const fromEmail =
    process.env.SMTP_FROM?.trim() ||
    process.env.BREVO_SENDER_EMAIL?.trim() ||
    process.env.SMTP_USER?.trim() ||
    'no-reply@sea-ifce.local';

  // 1. Brevo HTTP API (Port 443 — works on Render Free Tier where SMTP ports are blocked)
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  if (brevoKey) {
    const brevoSenderEmail =
      process.env.BREVO_SENDER_EMAIL?.trim() ||
      process.env.SMTP_FROM?.trim() ||
      process.env.SMTP_USER?.trim() ||
      'no-reply@sea-ifce.local';
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'SEA IFCE Campus Cedro', email: brevoSenderEmail },
          to: [{ email: params.to, name: params.userName }],
          subject,
          htmlContent: html,
          textContent: text,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) {
        return { emailSent: true };
      }
      const errBody = await res.text().catch(() => '');
      console.error('Erro ao enviar e-mail via Brevo:', res.status, errBody);
      return { emailSent: false, reason: 'BREVO_SEND_ERROR' };
    } catch (err) {
      console.error('Erro de conexão com Brevo:', err);
      return { emailSent: false, reason: 'BREVO_CONNECTION_ERROR' };
    }
  }

  // 2. Resend HTTP API (Port 443 — works on Render Free Tier)
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    try {
      const resendFrom =
        process.env.RESEND_FROM?.trim() || `SEA IFCE Campus Cedro <${fromEmail}>`;
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resendFrom,
          to: [params.to],
          subject,
          html,
          text,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) {
        return { emailSent: true };
      }
      const errBody = await res.text().catch(() => '');
      console.error('Erro ao enviar e-mail via Resend:', res.status, errBody);
      return { emailSent: false, reason: 'RESEND_SEND_ERROR' };
    } catch (err) {
      console.error('Erro de conexão com Resend:', err);
      return { emailSent: false, reason: 'RESEND_CONNECTION_ERROR' };
    }
  }

  // 3. Direct SMTP (Nodemailer — works locally and on paid servers; Render Free Tier blocks ports 25/465/587)
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const rawPass = process.env.SMTP_PASS?.trim();
  const port = Number(process.env.SMTP_PORT || 587);

  if (!host || !user || !rawPass) {
    return { emailSent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }

  const pass = host.toLowerCase().includes('gmail') ? rawPass.replace(/\s+/g, '') : rawPass;

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
      connectionTimeout: 7_000,
      greetingTimeout: 7_000,
      socketTimeout: 10_000,
    });

    await transporter.sendMail({
      from: `"SEA IFCE Campus Cedro" <${fromEmail}>`,
      to: params.to,
      subject,
      text,
      html,
    });

    return { emailSent: true };
  } catch (err) {
    console.error('Erro ao enviar e-mail SMTP:', err);
    return { emailSent: false, reason: 'SMTP_SEND_ERROR' };
  }
}
