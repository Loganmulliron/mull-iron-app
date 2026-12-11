import net from 'node:net';
import tls from 'node:tls';

export type EmailMessage = {
  to: string[];
  cc: string[];
  subject: string;
  html: string;
  text: string;
};

export interface EmailSender {
  readonly provider: string;
  send(message: EmailMessage): Promise<void>;
}

function fromAddress(): string {
  return String(process.env.EMAIL_FROM ?? 'Mull Iron <office@example.com>');
}

function bare(address: string): string {
  const match = address.match(/<([^>]+)>/);
  return (match?.[1] ?? address).trim();
}

export function createEmailSender(): EmailSender {
  const provider = String(process.env.EMAIL_PROVIDER ?? 'console').toLowerCase();
  const key = String(process.env.EMAIL_API_KEY ?? '');
  if (provider === 'resend') return resendSender(key);
  if (provider === 'sendgrid') return sendGridSender(key);
  if (provider === 'graph') return graphSender(key);
  if (provider === 'smtp') return smtpSender();
  return {
    provider: 'console',
    async send(message) {
      console.log(`[email] ${message.subject} to ${message.to.join(', ')} cc ${message.cc.join(', ')}\n${message.text}`);
    },
  };
}

function resendSender(key: string): EmailSender {
  return {
    provider: 'resend',
    async send(message) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: fromAddress(), to: message.to, cc: message.cc, subject: message.subject, html: message.html, text: message.text }),
      });
      if (!response.ok) throw new Error(`Resend returned ${response.status}`);
    },
  };
}

function sendGridSender(key: string): EmailSender {
  return {
    provider: 'sendgrid',
    async send(message) {
      const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personalizations: [{ to: message.to.map((email) => ({ email })), cc: message.cc.map((email) => ({ email })) }],
          from: { email: bare(fromAddress()) },
          subject: message.subject,
          content: [
            { type: 'text/plain', value: message.text },
            { type: 'text/html', value: message.html },
          ],
        }),
      });
      if (!response.ok) throw new Error(`SendGrid returned ${response.status}`);
    },
  };
}

function graphSender(key: string): EmailSender {
  return {
    provider: 'graph',
    async send(message) {
      const response = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(bare(fromAddress()))}/sendMail`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            subject: message.subject,
            body: { contentType: 'HTML', content: message.html },
            toRecipients: message.to.map((address) => ({ emailAddress: { address } })),
            ccRecipients: message.cc.map((address) => ({ emailAddress: { address } })),
          },
          saveToSentItems: false,
        }),
      });
      if (!response.ok) throw new Error(`Microsoft Graph returned ${response.status}`);
    },
  };
}

function smtpSender(): EmailSender {
  return {
    provider: 'smtp',
    async send(message) {
      const host = String(process.env.SMTP_HOST ?? '');
      const port = Number(process.env.SMTP_PORT ?? 587);
      const user = String(process.env.SMTP_USER ?? '');
      const pass = String(process.env.SMTP_PASSWORD ?? '');
      if (!host) throw new Error('SMTP_HOST is not set.');
      const secure = port === 465;
      const boundary = 'mull-iron-mail';
      const body = [
        `From: ${fromAddress()}`,
        `To: ${message.to.join(', ')}`,
        message.cc.length ? `Cc: ${message.cc.join(', ')}` : '',
        `Subject: ${message.subject}`,
        'MIME-Version: 1.0',
        `Content-Type: multipart/alternative; boundary=${boundary}`,
        '',
        `--${boundary}`,
        'Content-Type: text/plain; charset=UTF-8',
        '',
        message.text,
        `--${boundary}`,
        'Content-Type: text/html; charset=UTF-8',
        '',
        message.html,
        `--${boundary}--`,
      ]
        .filter((line) => line !== '')
        .join('\r\n');
      await smtpSend({ host, port, secure, user, pass, from: bare(fromAddress()), to: [...message.to, ...message.cc], body });
    },
  };
}

function smtpSend(input: { host: string; port: number; secure: boolean; user: string; pass: string; from: string; to: string[]; body: string }): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = input.secure ? tls.connect({ host: input.host, port: input.port }) : net.connect({ host: input.host, port: input.port });
    let buffer = '';
    const queue = [
      `EHLO mull-iron`,
      ...(input.user ? [`AUTH LOGIN`, Buffer.from(input.user).toString('base64'), Buffer.from(input.pass).toString('base64')] : []),
      `MAIL FROM:<${input.from}>`,
      ...input.to.map((address) => `RCPT TO:<${address}>`),
      `DATA`,
      `${input.body}\r\n.`,
      `QUIT`,
    ];
    let step = 0;
    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      if (!buffer.includes('\n')) return;
      buffer = '';
      const command = queue[step];
      step += 1;
      if (!command) {
        socket.end();
        resolve();
        return;
      }
      socket.write(`${command}\r\n`);
    });
    socket.on('error', reject);
  });
}
