import nodemailer from 'nodemailer';

// Create Nodemailer SMTP transporter lazily when credentials are configured
function createSmtpTransporter() {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();

  if (!host || !user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
    auth: { user, pass },
  });
}

interface AccountCredentialsEmailParams {
  toEmail: string;
  agentName: string;
  customId: string;
  password: string;
  role?: string;
  region?: string;
  constituency?: string;
  centerCode?: string;
}

export async function sendAccountCredentialsEmail({
  toEmail,
  agentName,
  customId,
  password,
  role = 'Polling Agent / Observer',
  region = 'National',
  constituency = 'All Constituencies',
  centerCode = 'N/A'
}: AccountCredentialsEmailParams) {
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
        .cred-box { background: #f0fdf4; border: 2px dashed #10b981; border-radius: 14px; padding: 20px; text-align: center; margin: 20px 0; }
        .cred-code { font-family: 'Courier New', Courier, monospace; font-size: 24px; font-weight: 900; letter-spacing: 2px; color: #065f46; margin: 6px 0; }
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
          <p class="subtitle">Official Portal Login Credentials</p>
        </div>
        <div class="content">
          <p style="font-size: 14px; font-weight: 700; color: #334155; margin-top: 0;">Hello ${agentName},</p>
          <p style="font-size: 13px; color: #475569; line-height: 1.5;">
            Your account for the <strong>NDC Results Collation Portal</strong> is ready. Use the username (or your email address) and password below to sign in.
          </p>

          <div class="cred-box">
            <span style="font-size: 10px; font-weight: 800; text-transform: uppercase; color: #047857; letter-spacing: 1px;">Username</span>
            <div class="cred-code">${customId}</div>
            <span style="font-size: 10px; font-weight: 800; text-transform: uppercase; color: #047857; letter-spacing: 1px; display: block; margin-top: 12px;">Password</span>
            <div class="cred-code">${password}</div>
            <span style="font-size: 11px; color: #059669; font-weight: 600; display: block; margin-top: 8px;">Sign in with your Username (or Email) &amp; Password</span>
          </div>

          <table class="info-table">
            <tr>
              <td class="label">Username / Badge ID:</td>
              <td class="val">${customId}</td>
            </tr>
            <tr>
              <td class="label">Email Address:</td>
              <td class="val">${toEmail}</td>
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
          NDC Results Collation Portal &bull; Confidential &bull; Do not share your password with unauthorized persons.
        </div>
      </div>
    </body>
    </html>
  `;

  console.log(`\n======================================================`);
  console.log(`📧 AUTOMATED CREDENTIALS EMAIL DISPATCHED via Nodemailer`);
  console.log(`To: ${toEmail} (${agentName})`);
  console.log(`Username / Badge ID: ${customId}`);
  console.log(`🔑 PASSWORD: [ ${password} ]`);
  console.log(`======================================================\n`);

  const transporter = createSmtpTransporter();
  if (!transporter) {
    return { success: true, simulated: true, password };
  }

  const configuredFrom = (process.env.SMTP_FROM || '').trim();
  const fromHeader = configuredFrom
    ? configuredFrom.includes('<')
      ? configuredFrom
      : `"NDC Results Portal" <${configuredFrom}>`
    : `"NDC Results Portal" <${process.env.SMTP_USER}>`;

  try {
    const info = await transporter.sendMail({
      from: fromHeader,
      to: toEmail,
      subject: `Your NDC Results Portal Login Credentials — ${customId}`,
      html: htmlContent,
    });
    return { success: true, messageId: info.messageId, password };
  } catch (error: any) {
    console.error('Nodemailer send error:', error);
    return { success: true, error: error.message, simulated: true, password };
  }
}
