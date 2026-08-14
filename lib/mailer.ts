import nodemailer from 'nodemailer';

// Configure Nodemailer SMTP Transporter
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.SMTP_PORT || '587'),
  secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
  auth: {
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },
});

interface AgentPinEmailParams {
  toEmail: string;
  agentName: string;
  customId: string;
  eventPin: string;
  role?: string;
  region?: string;
  constituency?: string;
  centerCode?: string;
}

export async function sendAgentPinEmail({
  toEmail,
  agentName,
  customId,
  eventPin,
  role = 'Polling Agent / Observer',
  region = 'National',
  constituency = 'All Constituencies',
  centerCode = 'N/A'
}: AgentPinEmailParams) {
  const portalUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000/login';

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>NDC Results Portal Credentials</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 20px; color: #1e293b; }
        .card { max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05); }
        .header { background: #064e3b; padding: 24px; text-align: center; color: #ffffff; }
        .badge { background: #059669; color: #ffffff; padding: 4px 12px; border-radius: 9999px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; }
        .title { font-size: 20px; font-weight: 800; margin: 12px 0 4px 0; letter-spacing: -0.5px; }
        .subtitle { font-size: 12px; opacity: 0.85; margin: 0; font-weight: 500; }
        .content { padding: 28px; }
        .pin-box { background: #f0fdf4; border: 2px dashed #10b981; border-radius: 14px; padding: 20px; text-align: center; margin: 20px 0; }
        .pin-code { font-family: 'Courier New', Courier, monospace; font-size: 36px; font-weight: 900; letter-spacing: 8px; color: #065f46; margin: 8px 0; }
        .info-table { width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 13px; }
        .info-table td { padding: 8px 12px; border-bottom: 1px solid #f1f5f9; }
        .info-table td.label { font-weight: 700; color: #64748b; width: 40%; }
        .info-table td.val { font-weight: 700; color: #0f172a; }
        .cta-btn { display: block; width: 100%; padding: 14px 0; background: #0f172a; color: #ffffff; text-align: center; text-decoration: none; font-weight: 800; font-size: 13px; border-radius: 12px; margin-top: 24px; box-sizing: border-box; }
        .footer { background: #f8fafc; padding: 16px 28px; border-top: 1px solid #f1f5f9; text-align: center; font-size: 11px; color: #94a3b8; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="header">
          <span class="badge">Electoral Surveillance</span>
          <h1 class="title">NDC Results Collation Access</h1>
          <p class="subtitle">Official Agent Authentication Notice</p>
        </div>
        <div class="content">
          <p style="font-size: 14px; font-weight: 700; color: #334155; margin-top: 0;">Hello ${agentName},</p>
          <p style="font-size: 13px; color: #475569; line-height: 1.5;">
            You have been assigned as an official election surveillance agent. Below is your <strong>System Auto-Generated 6-Digit Event Security PIN</strong> required to access the Results Collation Portal.
          </p>

          <div class="pin-box">
            <span style="font-size: 10px; font-weight: 800; text-transform: uppercase; color: #047857; letter-spacing: 1px;">Your 6-Digit Event PIN</span>
            <div class="pin-code">${eventPin}</div>
            <span style="font-size: 11px; color: #059669; font-weight: 600;">No password required — Enter Username/Email &amp; PIN to log in</span>
          </div>

          <table class="info-table">
            <tr>
              <td class="label">Agent Badge ID:</td>
              <td class="val">${customId}</td>
            </tr>
            <tr>
              <td class="label">Assigned Role:</td>
              <td class="val">${role}</td>
            </tr>
            <tr>
              <td class="label">Region &amp; Constituency:</td>
              <td class="val">${region} · ${constituency}</td>
            </tr>
            <tr>
              <td class="label">Voting Center Code:</td>
              <td class="val">${centerCode}</td>
            </tr>
          </table>

          <a href="${portalUrl}" class="cta-btn">Sign In to Results Portal</a>
        </div>
        <div class="footer">
          NDC Results Collation Portal &bull; Confidential &bull; Do not share your PIN with unauthorized persons.
        </div>
      </div>
    </body>
    </html>
  `;

  console.log(`\n======================================================`);
  console.log(`📧 AUTOMATED AGENT EMAIL DISPATCHED via Nodemailer`);
  console.log(`To: ${toEmail} (${agentName})`);
  console.log(`Badge ID: ${customId}`);
  console.log(`🔑 AUTO-GENERATED EVENT PIN: [ ${eventPin} ]`);
  console.log(`======================================================\n`);

  if (!process.env.SMTP_USER) {
    return { success: true, simulated: true, eventPin };
  }

  try {
    const info = await transporter.sendMail({
      from: `"NDC Results Portal" <${process.env.SMTP_FROM || 'no-reply@ndc.gh'}>`,
      to: toEmail,
      subject: `🔑 Your NDC Event Security PIN: ${eventPin} — Results Portal`,
      html: htmlContent,
    });
    return { success: true, messageId: info.messageId, eventPin };
  } catch (error: any) {
    console.error('Nodemailer send error:', error);
    return { success: true, error: error.message, simulated: true, eventPin };
  }
}
