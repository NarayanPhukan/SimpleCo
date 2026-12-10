const nodemailer = require('nodemailer');

const BRAND_NAME = 'BabyyGurll Crochet';
const STORE_URL = (process.env.CLIENT_URL || 'https://babyygurlcrochet.vercel.app').replace(/\/$/, '');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRupees(amount) {
  const num = Math.round(Number(amount) || 0);
  return `₹${num.toLocaleString('en-IN')}`;
}

function getMailConfig() {
  const gmailWebhookUrl = (process.env.GMAIL_WEBHOOK_URL || process.env.EMAIL_WEBHOOK_URL || '').trim();
  const brevoApiKey = (process.env.BREVO_API_KEY || '').trim();
  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  const smtpUser = (process.env.SMTP_USER || process.env.EMAIL_USER || process.env.GMAIL_USER || 'babygurlcrochet@gmail.com').trim();
  const smtpPass = (process.env.SMTP_PASS || process.env.EMAIL_PASS || process.env.GMAIL_APP_PASSWORD || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\s+/g, '');
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpPort = Number(process.env.SMTP_PORT) || 587;
  const smtpSecure = process.env.SMTP_SECURE === 'true' || smtpPort === 465;

  const fromEmail = (process.env.EMAIL_FROM || smtpUser || 'babygurlcrochet@gmail.com').trim();
  const fromName = (process.env.EMAIL_FROM_NAME || BRAND_NAME).trim();

  if (gmailWebhookUrl) {
    return {
      configured: true,
      provider: 'gmail-webhook',
      gmailWebhookUrl,
      fromEmail,
      fromName,
      fromHeader: `"${fromName}" <${fromEmail}>`
    };
  }

  if (brevoApiKey) {
    return {
      configured: true,
      provider: 'brevo',
      brevoApiKey,
      fromEmail,
      fromName,
      fromHeader: `"${fromName}" <${fromEmail}>`
    };
  }

  if (resendApiKey) {
    return {
      configured: true,
      provider: 'resend',
      resendApiKey,
      fromEmail,
      fromName,
      fromHeader: `"${fromName}" <${fromEmail}>`
    };
  }

  if (smtpUser && smtpPass) {
    const isGmail = !smtpHost && /@gmail\.com$/i.test(smtpUser);
    return {
      configured: true,
      provider: isGmail ? 'gmail-smtp' : 'smtp',
      smtpUser,
      smtpPass,
      smtpHost: smtpHost || (isGmail ? 'smtp.gmail.com' : ''),
      smtpPort: isGmail && !process.env.SMTP_PORT ? 465 : smtpPort,
      smtpSecure: isGmail && !process.env.SMTP_PORT ? true : smtpSecure,
      isGmail,
      fromEmail: process.env.EMAIL_FROM || smtpUser,
      fromName,
      fromHeader: `"${fromName}" <${process.env.EMAIL_FROM || smtpUser}>`
    };
  }

  return {
    configured: false,
    provider: 'console-preview',
    fromEmail: process.env.EMAIL_FROM || 'babygurlcrochet@gmail.com',
    fromName,
    fromHeader: `"${fromName}" <${process.env.EMAIL_FROM || 'babygurlcrochet@gmail.com'}>`
  };
}

let cachedTransporter = null;
let cachedSignature = '';

function getSmtpTransporter(cfg) {
  const sig = `${cfg.provider}|${cfg.smtpHost}|${cfg.smtpPort}|${cfg.smtpSecure}|${cfg.smtpUser}|${cfg.smtpPass.length}`;
  if (cachedTransporter && cachedSignature === sig) {
    return cachedTransporter;
  }

  const timeouts = {
    connectionTimeout: 4000,
    greetingTimeout: 4000,
    socketTimeout: 5000
  };

  const transportOptions = cfg.isGmail && !process.env.SMTP_HOST
    ? {
        service: 'gmail',
        auth: { user: cfg.smtpUser, pass: cfg.smtpPass },
        ...timeouts
      }
    : {
        host: cfg.smtpHost,
        port: cfg.smtpPort,
        secure: cfg.smtpSecure,
        auth: { user: cfg.smtpUser, pass: cfg.smtpPass },
        ...timeouts
      };

  cachedTransporter = nodemailer.createTransport(transportOptions);
  cachedSignature = sig;
  return cachedTransporter;
}

function getEmailStatus() {
  const cfg = getMailConfig();
  return {
    configured: cfg.configured,
    provider: cfg.provider,
    fromEmail: cfg.fromEmail,
    fromName: cfg.fromName
  };
}

function wrapEmailLayout({ eyebrow, heading, intro, bodyHtml, footerNote }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#faf9f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#202020;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#faf9f5;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e4ddd3;border-radius:10px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px 20px;border-bottom:1px solid #efe9df;text-align:center;background-color:#fcfbf8;">
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:24px;letter-spacing:0.4px;color:#202020;font-weight:400;">
                BabyyGurll
              </div>
              <div style="font-size:10px;letter-spacing:2.4px;text-transform:uppercase;color:#77736e;margin-top:4px;">
                THE CROCHET ATELIER
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              ${eyebrow ? `<div style="font-size:11px;letter-spacing:1.8px;text-transform:uppercase;color:#77736e;margin-bottom:8px;">${escapeHtml(eyebrow)}</div>` : ''}
              <h1 style="margin:0 0 12px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.25;font-weight:400;color:#202020;">
                ${escapeHtml(heading)}
              </h1>
              ${intro ? `<p style="margin:0 0 22px;font-size:14.5px;line-height:1.6;color:#555047;">${intro}</p>` : ''}
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;background-color:#faf9f5;border-top:1px solid #efe9df;font-size:12px;line-height:1.6;color:#77736e;text-align:center;">
              <div>${footerNote || 'Handmade with milk cotton yarn & love in North Lakhimpur, Assam.'}</div>
              <div style="margin-top:6px;">
                <a href="${escapeHtml(STORE_URL)}" style="color:#202020;text-decoration:underline;">Visit BabyyGurll Crochet</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendEmail({ to, subject, html, text }) {
  const cleanTo = String(to || '').trim().toLowerCase();
  if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    return { sent: false, configured: false, provider: 'invalid-recipient', error: 'Valid recipient email is required' };
  }

  const cfg = getMailConfig();
  if (!cfg.configured) {
    console.log(`[Email Preview] To: ${cleanTo} | Subject: ${subject}`);
    if (text) console.log(`[Email Preview Body]\n${text}`);
    return {
      sent: false,
      configured: false,
      preview: true,
      provider: cfg.provider
    };
  }

  if (cfg.provider === 'gmail-webhook') {
    try {
      const response = await fetch(cfg.gmailWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(7000),
        body: JSON.stringify({
          to: cleanTo,
          subject,
          html,
          text,
          fromName: cfg.fromName
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.success === false) {
        const msg = data?.error || data?.message || `Webhook HTTP ${response.status}`;
        console.error('[Email Error · Gmail Webhook]', msg);
        return { sent: false, configured: true, provider: 'gmail-webhook', error: msg };
      }
      return { sent: true, configured: true, provider: 'gmail-webhook' };
    } catch (err) {
      console.error('[Email Error · Gmail Webhook]', err.message);
      return { sent: false, configured: true, provider: 'gmail-webhook', error: err.message };
    }
  }

  if (cfg.provider === 'brevo') {
    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': cfg.brevoApiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        signal: AbortSignal.timeout(7000),
        body: JSON.stringify({
          sender: { name: cfg.fromName, email: cfg.fromEmail },
          to: [{ email: cleanTo }],
          subject,
          htmlContent: html,
          textContent: text
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = data?.message || data?.code || `Brevo HTTP ${response.status}`;
        console.error('[Email Error · Brevo]', msg);
        return { sent: false, configured: true, provider: 'brevo', error: msg };
      }
      return { sent: true, configured: true, provider: 'brevo', messageId: data.messageId };
    } catch (err) {
      console.error('[Email Error · Brevo]', err.message);
      return { sent: false, configured: true, provider: 'brevo', error: err.message };
    }
  }

  if (cfg.provider === 'resend') {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.resendApiKey}`,
          'Content-Type': 'application/json'
        },
        signal: AbortSignal.timeout(7000),
        body: JSON.stringify({
          from: cfg.fromHeader,
          to: [cleanTo],
          subject,
          html,
          text
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = data?.message || data?.error || `Resend HTTP ${response.status}`;
        console.error('[Email Error · Resend]', msg);
        return { sent: false, configured: true, provider: 'resend', error: msg };
      }
      return { sent: true, configured: true, provider: 'resend', messageId: data.id };
    } catch (err) {
      console.error('[Email Error · Resend]', err.message);
      return { sent: false, configured: true, provider: 'resend', error: err.message };
    }
  }

  try {
    const transporter = getSmtpTransporter(cfg);
    const info = await Promise.race([
      transporter.sendMail({
        from: cfg.fromHeader,
        to: cleanTo,
        subject,
        html,
        text
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('SMTP connection timed out (Render free tier blocks outbound SMTP ports 465/587 — use GMAIL_WEBHOOK_URL, BREVO_API_KEY, or RESEND_API_KEY over HTTPS)')), 5500)
      )
    ]);
    return {
      sent: true,
      configured: true,
      provider: cfg.provider,
      messageId: info.messageId
    };
  } catch (err) {
    console.error(`[Email Error · ${cfg.provider}]`, err.message);
    return {
      sent: false,
      configured: true,
      provider: cfg.provider,
      error: err.message
    };
  }
}

const OTP_PURPOSE_META = {
  register: {
    eyebrow: 'NEW ACCOUNT VERIFICATION',
    heading: 'Confirm your email address.',
    intro: 'Use this one-time verification code to finish creating your BabyyGurll Crochet account.',
    subject: 'Your BabyyGurll Crochet account verification code'
  },
  login: {
    eyebrow: 'SIGN IN VERIFICATION',
    heading: 'Welcome back to our little corner.',
    intro: 'Enter this 6-digit security code to verify your sign-in to BabyyGurll Crochet.',
    subject: 'Your BabyyGurll Crochet sign-in OTP'
  },
  checkout: {
    eyebrow: 'CHECKOUT SECURITY VERIFICATION',
    heading: 'Verify your email before checkout.',
    intro: 'Please enter this code on the checkout page to verify your delivery email before payment.',
    subject: 'Your BabyyGurll Crochet checkout verification code'
  },
  tracking: {
    eyebrow: 'ORDER TRACKING VERIFICATION',
    heading: 'Unlock your live package timeline.',
    intro: 'Enter this verification code on the tracking page to view your handmade package status.',
    subject: 'Your BabyyGurll Crochet order tracking OTP'
  },
  reset: {
    eyebrow: 'PASSWORD RESET',
    heading: 'Reset your password securely.',
    intro: 'Use this one-time code to verify your identity and choose a new password.',
    subject: 'Reset your BabyyGurll Crochet password'
  }
};

async function sendOtpEmail({ to, otp, purpose = 'reset', recipientName = '', orderId = '' }) {
  const meta = OTP_PURPOSE_META[purpose] || OTP_PURPOSE_META.reset;
  const greetingName = recipientName ? `Hi ${escapeHtml(recipientName)}, ` : '';
  const orderSnippet = orderId
    ? `<div style="margin-bottom:18px;padding:10px 14px;background:#faf9f5;border:1px solid #e4ddd3;border-radius:6px;font-size:13px;color:#555047;">Order reference: <strong style="color:#202020;">#${escapeHtml(orderId)}</strong></div>`
    : '';

  const bodyHtml = `
    ${orderSnippet}
    <div style="margin:20px 0;padding:24px 16px;background-color:#faf9f5;border:1px dashed #c8bfb2;border-radius:8px;text-align:center;">
      <div style="font-size:11px;letter-spacing:1.8px;text-transform:uppercase;color:#77736e;margin-bottom:8px;">
        6-DIGIT VERIFICATION CODE
      </div>
      <div style="font-family:'Courier New',Courier,monospace;font-size:34px;font-weight:700;letter-spacing:8px;color:#202020;">
        ${escapeHtml(otp)}
      </div>
    </div>
    <p style="margin:0 0 10px;font-size:13.5px;line-height:1.6;color:#555047;">
      This code is valid for <strong>10 minutes</strong>. For your security, never share this verification code with anyone.
    </p>
    <p style="margin:0;font-size:12.5px;line-height:1.6;color:#77736e;">
      If you did not request this code, you can safely ignore this email.
    </p>
  `;

  const html = wrapEmailLayout({
    eyebrow: meta.eyebrow,
    heading: meta.heading,
    intro: `${greetingName}${meta.intro}`,
    bodyHtml
  });

  const text = `${meta.heading}\n\n${greetingName}${meta.intro}\n${orderId ? `Order: #${orderId}\n` : ''}\nYour 6-digit OTP code: ${otp}\nValid for 10 minutes.\n\n— ${BRAND_NAME}`;

  return sendEmail({
    to,
    subject: `${meta.subject} (${otp})`,
    html,
    text
  });
}

async function sendWelcomeEmail({ to, name }) {
  const safeName = escapeHtml(name || 'Lovely Friend');
  const bodyHtml = `
    <div style="padding:18px 20px;background-color:#faf9f5;border:1px solid #e4ddd3;border-radius:8px;margin-bottom:20px;">
      <p style="margin:0;font-size:14px;line-height:1.65;color:#202020;">
        Your verified account is ready. Save your favourite crochet pieces, store your delivery addresses, and track every handcrafted stitch from our studio to your doorstep.
      </p>
    </div>
    <div style="text-align:center;margin-top:24px;">
      <a href="${escapeHtml(STORE_URL)}" style="display:inline-block;padding:12px 24px;background-color:#202020;color:#ffffff;text-decoration:none;border-radius:4px;font-size:13px;letter-spacing:0.6px;">
        Explore the Collection →
      </a>
    </div>
  `;

  const html = wrapEmailLayout({
    eyebrow: 'WELCOME TO BABYYGURLL CROCHET',
    heading: `So lovely to have you, ${safeName}.`,
    intro: 'Thank you for verifying your email and joining our handmade crochet world.',
    bodyHtml
  });

  const text = `Welcome to ${BRAND_NAME}, ${name || 'Friend'}!\n\nYour email has been verified and your account is ready.\nVisit us anytime: ${STORE_URL}`;

  return sendEmail({
    to,
    subject: `Welcome to ${BRAND_NAME}`,
    html,
    text
  });
}

function hasCourierAndAwbAssigned(order) {
  if (!order) return false;
  const courier = String(order.shiprocketCourier || order.carrier || '').trim();
  const awb = String(order.trackingNumber || order.shiprocketAwb || '').trim();
  const hasCourier = Boolean(courier && !/^not assigned/i.test(courier));
  const hasAwb = Boolean(
    awb &&
    !/^not assigned/i.test(awb) &&
    !/^TRK-.*-IN$/i.test(awb) &&
    !/^AWB-BGC-/i.test(awb)
  );
  return hasCourier && hasAwb;
}

async function sendOrderConfirmationEmail({ order }) {
  if (!order || !order.userEmail) return { sent: false, skipped: true };
  const addr = order.shippingAddress || {};
  const items = Array.isArray(order.items) ? order.items : [];
  const trackUrl = `${STORE_URL}/track/${encodeURIComponent(order.orderId || '')}`;

  const itemRowsHtml = items
    .map(
      (it) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #efe9df;font-size:13.5px;color:#202020;">
          <strong>${escapeHtml(it.name)}</strong>
          <div style="font-size:12px;color:#77736e;margin-top:2px;">
            ${escapeHtml(it.color || 'Pastel Harmony')} · Qty ${escapeHtml(it.quantity || 1)}
          </div>
        </td>
        <td align="right" style="padding:10px 0;border-bottom:1px solid #efe9df;font-size:13.5px;color:#202020;white-space:nowrap;">
          ${formatRupees((Number(it.price) || 0) * (Number(it.quantity) || 1))}
        </td>
      </tr>`
    )
    .join('');

  const showEtaOnConfirmation = Boolean(hasCourierAndAwbAssigned(order) && order.estimatedDelivery);

  const bodyHtml = `
    <div style="padding:16px 18px;background:#faf9f5;border:1px solid #e4ddd3;border-radius:8px;margin-bottom:20px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;">
        <tr>
          <td style="color:#77736e;padding-bottom:4px;">ORDER NUMBER</td>
          <td align="right" style="color:#77736e;padding-bottom:4px;">${showEtaOnConfirmation ? 'ESTIMATED DELIVERY' : 'SHIPPING STATUS'}</td>
        </tr>
        <tr>
          <td style="color:#202020;font-weight:700;">#${escapeHtml(order.orderId)}</td>
          <td align="right" style="color:#202020;font-weight:600;">${escapeHtml(showEtaOnConfirmation ? order.estimatedDelivery : 'Courier Pending Assignment')}</td>
        </tr>
      </table>
    </div>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:18px;">
      ${itemRowsHtml}
      <tr>
        <td style="padding-top:12px;font-size:13px;color:#555047;">Subtotal</td>
        <td align="right" style="padding-top:12px;font-size:13px;color:#555047;">${formatRupees(order.subtotal)}</td>
      </tr>
      <tr>
        <td style="padding-top:6px;font-size:13px;color:#555047;">Shipping</td>
        <td align="right" style="padding-top:6px;font-size:13px;color:#555047;">${Number(order.shipping) > 0 ? formatRupees(order.shipping) : 'Complimentary'}</td>
      </tr>
      ${Number(order.discount) > 0 ? `
      <tr>
        <td style="padding-top:6px;font-size:13px;color:#1e5422;">Promo Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''}</td>
        <td align="right" style="padding-top:6px;font-size:13px;color:#1e5422;">−${formatRupees(order.discount)}</td>
      </tr>` : ''}
      <tr>
        <td style="padding-top:12px;border-top:1px solid #e4ddd3;font-size:15px;font-weight:700;color:#202020;">Total Paid</td>
        <td align="right" style="padding-top:12px;border-top:1px solid #e4ddd3;font-size:15px;font-weight:700;color:#202020;">${formatRupees(order.total)}</td>
      </tr>
    </table>

    <div style="padding:14px 16px;border:1px solid #e4ddd3;border-radius:6px;font-size:13px;line-height:1.6;color:#555047;margin-bottom:24px;">
      <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#77736e;margin-bottom:4px;">DELIVERING TO</div>
      <strong style="color:#202020;">${escapeHtml(addr.recipientName || 'Customer')}</strong><br />
      ${escapeHtml(addr.street || '')}, ${escapeHtml(addr.city || '')}, ${escapeHtml(addr.state || '')} — ${escapeHtml(addr.zip || '')}<br />
      ${addr.phone ? `Phone: ${escapeHtml(addr.phone)}` : ''}
    </div>

    <div style="text-align:center;">
      <a href="${escapeHtml(trackUrl)}" style="display:inline-block;padding:12px 24px;background-color:#202020;color:#ffffff;text-decoration:none;border-radius:4px;font-size:13px;">
        Track Your Order Live →
      </a>
    </div>
  `;

  const html = wrapEmailLayout({
    eyebrow: 'ORDER CONFIRMED',
    heading: 'Thank you for your bespoke order.',
    intro: `We’ve received your order <strong>#${escapeHtml(order.orderId)}</strong> and assigned your milk cotton yarn skeins to our crochet studio.`,
    bodyHtml
  });

  const text = `Thank you for ordering from ${BRAND_NAME}!\n\nOrder: #${order.orderId}\nTotal: ${formatRupees(order.total)}\nDelivering to: ${addr.recipientName || ''}, ${addr.street || ''}, ${addr.city || ''} - ${addr.zip || ''}\n\nTrack live: ${trackUrl}`;

  return sendEmail({
    to: order.userEmail,
    subject: `Order Confirmed #${order.orderId} — ${BRAND_NAME}`,
    html,
    text
  });
}

async function sendOrderStatusEmail({ order, title, note }) {
  if (!order || !order.userEmail) return { sent: false, skipped: true };
  const trackUrl = `${STORE_URL}/track/${encodeURIComponent(order.orderId || '')}`;
  const isCancelled = order.statusCode === 'cancelled';
  const courierText = order.shiprocketCourier || order.carrier || 'Not assigned yet';
  const awbText = order.trackingNumber || 'Not assigned yet';
  const hasDispatchEta = Boolean(hasCourierAndAwbAssigned(order) && order.estimatedDelivery);
  const pickupOrLocationRow = !isCancelled
    ? order.shiprocketPickedUp && order.shiprocketCurrentLocation
      ? `<tr><td style="color:#77736e;padding:4px 0;">Current Location</td><td align="right" style="color:#202020;font-weight:600;padding:4px 0;">${escapeHtml(order.shiprocketCurrentLocation)}</td></tr>`
      : order.shiprocketPickupScheduledDate
        ? `<tr><td style="color:#77736e;padding:4px 0;">Pickup Scheduled</td><td align="right" style="color:#202020;font-weight:600;padding:4px 0;">${escapeHtml(order.shiprocketPickupScheduledDate)}</td></tr>`
        : ''
    : '';

  const bodyHtml = `
    <div style="padding:18px 20px;background:${isCancelled ? '#fdf3f2' : '#faf9f5'};border:1px solid ${isCancelled ? '#e9c4c0' : '#e4ddd3'};border-radius:8px;margin-bottom:20px;">
      <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#77736e;margin-bottom:6px;">
        CURRENT STATUS · #${escapeHtml(order.orderId)}
      </div>
      <div style="font-size:18px;font-weight:600;color:${isCancelled ? '#9a342a' : '#202020'};margin-bottom:8px;">
        ${escapeHtml(order.statusLabel || title || 'Order Updated')}
      </div>
      ${note ? `<p style="margin:0;font-size:13.5px;line-height:1.55;color:#555047;">${escapeHtml(note)}</p>` : ''}
    </div>

    ${!isCancelled ? `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:14px 16px;border:1px solid #e4ddd3;border-radius:6px;margin-bottom:22px;font-size:13px;">
      <tr>
        <td style="color:#77736e;padding:4px 0;">Courier Partner</td>
        <td align="right" style="color:#202020;font-weight:600;padding:4px 0;">${escapeHtml(courierText)}</td>
      </tr>
      <tr>
        <td style="color:#77736e;padding:4px 0;">AWB Number</td>
        <td align="right" style="color:#202020;font-weight:600;padding:4px 0;">${escapeHtml(awbText)}</td>
      </tr>
      ${pickupOrLocationRow}
      ${hasDispatchEta ? `
      <tr>
        <td style="color:#77736e;padding:4px 0;">Estimated Delivery</td>
        <td align="right" style="color:#202020;font-weight:600;padding:4px 0;">${escapeHtml(order.estimatedDelivery)}</td>
      </tr>` : ''}
    </table>` : ''}

    <div style="text-align:center;">
      <a href="${escapeHtml(trackUrl)}" style="display:inline-block;padding:12px 24px;background-color:#202020;color:#ffffff;text-decoration:none;border-radius:4px;font-size:13px;">
        View Live Order Status →
      </a>
    </div>
  `;

  const html = wrapEmailLayout({
    eyebrow: 'ORDER STATUS UPDATE',
    heading: title || `Update for Order #${order.orderId}`,
    intro: `Here is the latest update on your BabyyGurll Crochet order <strong>#${escapeHtml(order.orderId)}</strong>.`,
    bodyHtml
  });

  const text = `Order #${order.orderId} Update: ${order.statusLabel || title}\n${note ? `${note}\n` : ''}Courier: ${courierText}\nAWB: ${awbText}\nTrack online: ${trackUrl}`;

  const baseSubject = title || order.statusLabel || 'Order Update';
  const subjectWithOrder = baseSubject.includes(String(order.orderId || ''))
    ? `${baseSubject} — ${BRAND_NAME}`
    : `${baseSubject} (#${order.orderId}) — ${BRAND_NAME}`;

  return sendEmail({
    to: order.userEmail,
    subject: subjectWithOrder,
    html,
    text
  });
}

async function sendCustomerUpdateEmail({ to, name, title, message, ctaLabel = 'Visit BabyyGurll Crochet →', ctaUrl }) {
  const safeName = escapeHtml(name || 'Lovely Friend');
  const safeTitle = String(title || 'Update from BabyyGurll Crochet').trim();
  const safeMsgHtml = escapeHtml(String(message || '')).replace(/\n/g, '<br />');
  const targetUrl = ctaUrl || STORE_URL;

  const bodyHtml = `
    <div style="padding:18px 20px;background-color:#faf9f5;border:1px solid #e4ddd3;border-radius:8px;margin-bottom:22px;">
      <p style="margin:0 0 10px;font-size:13.5px;color:#77736e;">Hi ${safeName},</p>
      <p style="margin:0;font-size:14.5px;line-height:1.65;color:#202020;">
        ${safeMsgHtml}
      </p>
    </div>
    <div style="text-align:center;">
      <a href="${escapeHtml(targetUrl)}" style="display:inline-block;padding:12px 24px;background-color:#202020;color:#ffffff;text-decoration:none;border-radius:4px;font-size:13px;letter-spacing:0.4px;">
        ${escapeHtml(ctaLabel)}
      </a>
    </div>
  `;

  const html = wrapEmailLayout({
    eyebrow: 'BABYYGURLL STUDIO UPDATE',
    heading: safeTitle,
    intro: '',
    bodyHtml
  });

  const text = `Hi ${name || 'Friend'},\n\n${safeTitle}\n\n${message}\n\nVisit us: ${targetUrl}\n— ${BRAND_NAME}`;

  return sendEmail({
    to,
    subject: `${safeTitle} — ${BRAND_NAME}`,
    html,
    text
  });
}

module.exports = {
  getEmailStatus,
  sendEmail,
  sendOtpEmail,
  sendWelcomeEmail,
  sendOrderConfirmationEmail,
  sendOrderStatusEmail,
  sendCustomerUpdateEmail
};
