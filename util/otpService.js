const crypto = require('crypto');
const nodemailer = require('nodemailer');

const OTP_EXPIRY_MINUTES = 10;
const OTP_RESEND_COOLDOWN_SECONDS = 30;

const OTP_EXPIRY_MS = OTP_EXPIRY_MINUTES * 60 * 1000;
const MAX_ATTEMPTS = 5;

// { "email:purpose" -> { code, expiresAt, attempts, lastSentAt } }
const otpStore = new Map();

// ─── Nodemailer setup ─────────────────────────────────────────────────────────

function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: Number(process.env.EMAIL_PORT) || 587,
    secure: false,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });
}

// ─── Email bhejo ──────────────────────────────────────────────────────────────

async function sendOtpEmail(email, otp, purpose) {
  const purposeLabels = {
    signup: 'complete your signup',
    login: 'log in to your account',
    password_reset: 'reset your password',
  };
  const purposeLabel = purposeLabels[purpose] || 'verify your account';

  const transporter = createTransporter();
  await transporter.sendMail({
    from: process.env.EMAIL_FROM || 'SafeBank <noreply@safebank.com>',
    to: email,
    subject: `${otp} is your SafeBank OTP`,
    text: `Your SafeBank OTP to ${purposeLabel} is: ${otp}\n\nExpires in ${OTP_EXPIRY_MINUTES} minutes. Never share this code with anyone.`,
    html: `
      <div style="font-family:sans-serif;max-width:420px;margin:auto;padding:32px;border:1px solid #e5e7eb;border-radius:12px;">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:24px;">
          <div style="width:36px;height:36px;background:#185FA5;border-radius:8px;text-align:center;line-height:36px;">
            <span style="color:white;font-size:18px;font-weight:bold;">S</span>
          </div>
          <span style="font-size:18px;font-weight:600;color:#111827;">SafeBank</span>
        </div>
        <p style="color:#374151;font-size:15px;margin-bottom:4px;">Use this OTP to <strong>${purposeLabel}</strong>:</p>
        <div style="background:#F3F4F6;border-radius:8px;padding:20px;text-align:center;margin:16px 0;">
          <span style="font-size:40px;font-weight:700;letter-spacing:12px;color:#185FA5;">${otp}</span>
        </div>
        <p style="color:#6B7280;font-size:13px;margin-bottom:4px;">Expires in <strong>${OTP_EXPIRY_MINUTES} minutes</strong>.</p>
        <p style="color:#6B7280;font-size:13px;">Never share this code with anyone — SafeBank will never ask for your OTP.</p>
        <hr style="border:none;border-top:1px solid #E5E7EB;margin:20px 0;">
        <p style="color:#9CA3AF;font-size:11px;">If you didn't request this, you can safely ignore this email.</p>
      </div>
    `,
  });
}

// ─── Public API — same shape jo auth.js expect karta hai ─────────────────────

/**
 * OTP generate karo aur email bhejo.
 * auth.js call karta hai: sendOtp({ phone, purpose })
 * Hum email bhi accept karte hain: sendOtp({ email, purpose })
 */
async function sendOtp({ phone, email, purpose }) {
  const recipient = email;

  if (!recipient) {
    throw new Error('Email address is required to send OTP. Make sure user email is saved.');
  }

  const key = `${recipient}:${purpose}`;
  const existing = otpStore.get(key);

  // Resend cooldown check
  if (existing && existing.lastSentAt) {
    const secondsSinceLast = (Date.now() - existing.lastSentAt) / 1000;
    if (secondsSinceLast < OTP_RESEND_COOLDOWN_SECONDS) {
      const wait = Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - secondsSinceLast);
      throw new Error(`Please wait ${wait} seconds before requesting a new OTP.`);
    }
  }

  const otp = String(crypto.randomInt(100000, 999999));
  otpStore.set(key, {
    code: otp,
    expiresAt: Date.now() + OTP_EXPIRY_MS,
    attempts: 0,
    lastSentAt: Date.now(),
  });

  await sendOtpEmail(recipient, otp, purpose);

  return {
    otp: process.env.NODE_ENV !== 'production' ? otp : null, // dev mein screen pe dikhao
    deliveryMode: 'email',
  };
}

/**
 * OTP verify karo.
 * auth.js call karta hai: verifyOtp({ phone, purpose, code })
 * Hum email bhi accept karte hain: verifyOtp({ email, purpose, code })
 */
function verifyOtp({ phone, email, purpose, code }) {
  const recipient = email;

  if (!recipient) {
    return { ok: false, message: 'Session expired. Please start again.' };
  }

  const key = `${recipient}:${purpose}`;
  const record = otpStore.get(key);

  if (!record) {
    return { ok: false, message: 'OTP not found or already used. Please request a new one.' };
  }

  if (Date.now() > record.expiresAt) {
    otpStore.delete(key);
    return { ok: false, message: 'OTP has expired. Please request a new one.' };
  }

  record.attempts += 1;

  if (record.attempts > MAX_ATTEMPTS) {
    otpStore.delete(key);
    return { ok: false, message: 'Too many incorrect attempts. Please request a new OTP.' };
  }

  if (record.code !== String(code).trim()) {
    return { ok: false, message: `Incorrect OTP. ${MAX_ATTEMPTS - record.attempts + 1} attempts left.` };
  }

  otpStore.delete(key); // ek baar use karo, phir delete
  return { ok: true };
}

module.exports = {
  OTP_EXPIRY_MINUTES,
  OTP_RESEND_COOLDOWN_SECONDS,
  sendOtp,
  verifyOtp,
};
