import nodemailer from 'nodemailer';

export async function sendVerificationEmail(params: {
  to: string;
  userName: string;
  code: string;
  purpose: 'register' | 'email-change';
}): Promise<{ emailSent: boolean; reason?: string }> {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const from = process.env.SMTP_FROM?.trim() || user || 'no-reply@sea-ifce.local';

  if (!host || !user || !pass) {
    return { emailSent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });

    const isEmailChange = params.purpose === 'email-change';
    const subject = isEmailChange
      ? 'SEA IFCE — Código de confirmação de alteração de e-mail'
      : 'SEA IFCE — Código de verificação de cadastro';
    const intro = isEmailChange
      ? 'Recebemos uma solicitação para atualizar o endereço de e-mail da sua conta no SEA IFCE Campus Cedro.'
      : 'Use o código de 5 dígitos abaixo para confirmar seu cadastro no SEA IFCE Campus Cedro:';

    await transporter.sendMail({
      from: `"SEA IFCE Campus Cedro" <${from}>`,
      to: params.to,
      subject,
      text: `Olá, ${params.userName}!\n\n${intro}\n\nCódigo de verificação: ${params.code}\n\nEste código expira em 15 minutos.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #d1fae5; border-radius: 16px; padding: 24px; background: #ffffff;">
          <h2 style="color: #065f46; margin: 0 0 12px;">SEA • IFCE Campus Cedro</h2>
          <p style="color: #334155; font-size: 14px; line-height: 1.5;">Olá, <strong>${params.userName.replace(/[<>&"]/g, '')}</strong>!</p>
          <p style="color: #475569; font-size: 14px; line-height: 1.5;">${intro}</p>
          <div style="margin: 24px 0; padding: 16px; border-radius: 12px; background: #ecfdf5; border: 1px solid #86efac; text-align: center;">
            <span style="font-family: monospace; font-size: 28px; font-weight: bold; letter-spacing: 8px; color: #064e3b;">${params.code}</span>
          </div>
          <p style="color: #64748b; font-size: 12px;">Este código é válido por 15 minutos. Caso não tenha solicitado, ignore esta mensagem.</p>
        </div>
      `,
    });

    return { emailSent: true };
  } catch (err) {
    console.error('Erro ao enviar e-mail SMTP:', err);
    return { emailSent: false, reason: 'SMTP_SEND_ERROR' };
  }
}
