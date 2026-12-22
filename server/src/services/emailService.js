import net from 'node:net';
import tls from 'node:tls';
import crypto from 'node:crypto';

const SMTP_TIMEOUT_MS = 12000;

let testMailSender = null;

/**
 * Allows automated tests to intercept outgoing emails cleanly without real SMTP calls.
 */
export function setEmailSenderForTests(fn) {
  testMailSender = typeof fn === 'function' ? fn : null;
}

/**
 * Reads SMTP configuration dynamically from environment variables.
 */
export function getSmtpConfig() {
  const host = String(process.env.SMTP_HOST || '').trim();
  const port = Number.parseInt(String(process.env.SMTP_PORT || '587'), 10) || 587;
  const secureEnv = String(process.env.SMTP_SECURE || '').trim().toLowerCase();
  const secure = secureEnv === 'true' || port === 465;
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '');
  const from = String(process.env.SMTP_FROM || user).trim();

  return { host, port, secure, user, pass, from };
}

export function isSmtpConfigured() {
  const cfg = getSmtpConfig();
  return Boolean(cfg.host && cfg.user && cfg.pass && cfg.from);
}

function createLineReader(socket) {
  let buffer = '';
  const waiters = [];
  const lines = [];
  let fatalError = null;

  const onData = (chunk) => {
    buffer += chunk.toString('utf8');
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx).replace(/\r$/, '');
      buffer = buffer.slice(idx + 1);
      if (waiters.length > 0) {
        const w = waiters.shift();
        w.resolve(line);
      } else {
        lines.push(line);
      }
    }
  };

  const onError = (err) => {
    fatalError = err;
    while (waiters.length > 0) {
      waiters.shift().reject(err);
    }
  };

  const onClose = () => {
    if (!fatalError) {
      fatalError = new Error('SMTP connection closed unexpectedly.');
    }
    while (waiters.length > 0) {
      waiters.shift().reject(fatalError);
    }
  };

  const attach = (sock) => {
    sock.on('data', onData);
    sock.on('error', onError);
    sock.on('close', onClose);
  };

  const detach = (sock) => {
    sock.off('data', onData);
    sock.off('error', onError);
    sock.off('close', onClose);
  };

  attach(socket);

  const readLine = () => {
    if (lines.length > 0) {
      return Promise.resolve(lines.shift());
    }
    if (fatalError) {
      return Promise.reject(fatalError);
    }
    return new Promise((resolve, reject) => {
      waiters.push({ resolve, reject });
    });
  };

  const readResponse = async () => {
    const first = await readLine();
    const code = Number.parseInt(first.slice(0, 3), 10);
    const messages = [first.slice(4)];
    let current = first;
    while (current.length >= 4 && current[3] === '-') {
      current = await readLine();
      messages.push(current.slice(4));
    }
    return { code, message: messages.join('\n') };
  };

  return {
    readResponse,
    rebindSocket: (newSocket) => {
      detach(socket);
      socket = newSocket;
      fatalError = null;
      attach(socket);
    },
  };
}

function sendCommand(socket, reader, cmd, expectedCodes) {
  return new Promise((resolve, reject) => {
    socket.write(`${cmd}\r\n`, 'utf8', (writeErr) => {
      if (writeErr) return reject(writeErr);
      reader
        .readResponse()
        .then((resp) => {
          if (expectedCodes && !expectedCodes.includes(resp.code)) {
            const err = new Error(`SMTP error (${resp.code}): ${resp.message}`);
            err.smtpCode = resp.code;
            return reject(err);
          }
          resolve(resp);
        })
        .catch(reject);
    });
  });
}

function extractEmailAddress(addr) {
  const cleaned = String(addr || '').replace(/[\r\n\0]+/g, '').trim();
  const match = /<([^>]+)>/.exec(cleaned);
  return (match ? match[1] : cleaned).replace(/[\r\n\0<>]+/g, '').trim();
}

function sanitizeHeaderValue(val) {
  return String(val || '').replace(/[\r\n\0]+/g, ' ').trim();
}

function formatMimeMessage({ from, to, subject, text, html }) {
  const boundary = `fids_boundary_${crypto.randomBytes(12).toString('hex')}`;
  const sanitizedFrom = sanitizeHeaderValue(from);
  const sanitizedTo = sanitizeHeaderValue(to);
  const sanitizedSubject = sanitizeHeaderValue(subject);
  const safeText = String(text || '').replace(/\r?\n\./g, '\r\n..');
  const safeHtml = String(html || '').replace(/\r?\n\./g, '\r\n..');

  return [
    `From: ${sanitizedFrom}`,
    `To: ${sanitizedTo}`,
    `Subject: ${sanitizedSubject}`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    safeText,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    safeHtml,
    '',
    `--${boundary}--`,
  ].join('\r\n');
}

/**
 * Sends a transactional email using Node built-in TLS/STARTTLS SMTP.
 */
export async function sendEmail({ to, subject, text, html }) {
  if (testMailSender) {
    return testMailSender({ to, subject, text, html });
  }

  const cfg = getSmtpConfig();
  if (!cfg.host || !cfg.user || !cfg.pass || !cfg.from) {
    const err = new Error(
      'Email OTP delivery is not configured on the server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM environment variables.'
    );
    err.code = 'EMAIL_SERVICE_NOT_CONFIGURED';
    err.statusCode = 503;
    throw err;
  }

  let socket = cfg.secure
    ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host })
    : net.connect({ host: cfg.host, port: cfg.port });

  socket.setTimeout(SMTP_TIMEOUT_MS, () => {
    socket.destroy(new Error('SMTP connection timed out.'));
  });

  await new Promise((resolve, reject) => {
    const readyEvent = cfg.secure ? 'secureConnect' : 'connect';
    socket.once(readyEvent, resolve);
    socket.once('error', reject);
  });

  const reader = createLineReader(socket);

  try {
    const greeting = await reader.readResponse();
    if (greeting.code !== 220) {
      throw new Error(`Unexpected SMTP greeting (${greeting.code}): ${greeting.message}`);
    }

    const ehloResp = await sendCommand(socket, reader, 'EHLO fids-erp.local', [250]);

    if (!cfg.secure) {
      if (!ehloResp.message.toUpperCase().includes('STARTTLS')) {
        throw new Error('SMTP server does not support STARTTLS; refusing cleartext SMTP authentication.');
      }
      await sendCommand(socket, reader, 'STARTTLS', [220]);
      const upgraded = tls.connect({ socket, servername: cfg.host });
      upgraded.setTimeout(SMTP_TIMEOUT_MS, () => {
        upgraded.destroy(new Error('SMTP TLS session timed out.'));
      });
      await new Promise((resolve, reject) => {
        upgraded.once('secureConnect', resolve);
        upgraded.once('error', reject);
      });
      socket = upgraded;
      reader.rebindSocket(socket);
      await sendCommand(socket, reader, 'EHLO fids-erp.local', [250]);
    }

    const plainToken = Buffer.from(`\u0000${cfg.user}\u0000${cfg.pass}`, 'utf8').toString('base64');
    try {
      await sendCommand(socket, reader, `AUTH PLAIN ${plainToken}`, [235]);
    } catch {
      await sendCommand(socket, reader, 'AUTH LOGIN', [334]);
      await sendCommand(socket, reader, Buffer.from(cfg.user, 'utf8').toString('base64'), [334]);
      await sendCommand(socket, reader, Buffer.from(cfg.pass, 'utf8').toString('base64'), [235]);
    }

    const fromAddr = extractEmailAddress(cfg.from);
    const toAddr = extractEmailAddress(to);
    await sendCommand(socket, reader, `MAIL FROM:<${fromAddr}>`, [250]);
    await sendCommand(socket, reader, `RCPT TO:<${toAddr}>`, [250, 251]);
    await sendCommand(socket, reader, 'DATA', [354]);

    const mime = formatMimeMessage({ from: cfg.from, to: toAddr, subject, text, html });
    await sendCommand(socket, reader, `${mime}\r\n.`, [250]);
    await sendCommand(socket, reader, 'QUIT', [221]).catch(() => {});
    socket.end();

    return { accepted: true, to: toAddr };
  } catch (err) {
    socket.destroy();
    if (!err.code) err.code = 'EMAIL_DELIVERY_FAILED';
    if (!err.statusCode) err.statusCode = 503;
    throw err;
  }
}
