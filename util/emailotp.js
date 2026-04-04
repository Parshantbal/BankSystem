const crypto = require('crypto');
const nodemailer = require('nodemailer');

// OTP in-memory store: { email: { code, expiresAt, attempts } }
// Production mein Redis ya MongoDB use karo
const otpStore = new Map();

const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ATTEMPTS = 5;

// ─── Nodemailer transporter ───────────────────────────────────────────────────

function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: Number(process.env.EMAIL_PORT) || 587,
    secure: false, // true for port 465
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });
}

// ─── Generate 6-digit OTP ─────────────────────────────────────────────────────

function generateOtp() {
  return String(crypto.randomInt(100000, 999999));
}

// ─── Send OTP email ───────────────────────────────────────────────────────────

async function sendOtpEmail(email, otp) {
  const transporter = createTransporter();

  await transporter.sendMail({
    from: process.env.EMAIL_FROM || 'SafeBank <noreply@safebank.com>',
    to: email,
    subject: `${otp} is your SafeBank OTP`,
    text: `Your SafeBank OTP is: ${otp}\n\nIt expires in 10 minutes. Never share this code with anyone.`,
    html: `
      <div style="font-family:sans-serif;max-width:420px;margin:auto;padding:32px;border:1px solid #e5e7eb;border-radius:12px;">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:24px;">
          <div style="width:36px;height:36px;background:#185FA5;border-radius:8px;display:flex;align-items:center;justify-content:center;">
            <span style="color:white;font-size:18px;font-weight:bold;">S</span>
          </div>
          <span style="font-size:18px;font-weight:600;color:#111827;">SafeBank</span>
        </div>
        <p style="color:#374151;font-size:15px;margin-bottom:8px;">Your one-time password is:</p>
        <div style="background:#F3F4F6;border-radius:8px;padding:16px;text-align:center;margin-bottom:20px;">
          <span style="font-size:36px;font-weight:700;letter-spacing:10px;color:#185FA5;">${otp}</span>
        </div>
        <p style="color:#6B7280;font-size:13px;margin-bottom:4px;">Expires in <strong>10 minutes</strong>.</p>
        <p style="color:#6B7280;font-size:13px;">Never share this code with anyone — SafeBank will never ask for it.</p>
        <hr style="border:none;border-top:1px solid #E5E7EB;margin:24px 0;">
        <p style="color:#9CA3AF;font-size:11px;">If you didn't request this, ignore this email or contact support.</p>
      </div>
    `,
  });
}

// ─── Public API (same shape as firebaseOtp.js exports) ───────────────────────

/**
 * Generate + store + email an OTP to the given email address.
 * Returns { success: true } or throws an error.
 */
async function sendOtp(email) {
  if (!email) throw new Error('Email address is required to send OTP.');

  const otp = generateOtp();
  const expiresAt = Date.now() + OTP_EXPIRY_MS;

  otpStore.set(email, { code: otp, expiresAt, attempts: 0 });

  await sendOtpEmail(email, otp);
  return { success: true };
}

/**
 * Verify an OTP for the given email.
 * Returns { valid: true } on success.
 * Returns { valid: false, reason: '...' } on failure.
 */
function verifyOtp(email, inputCode) {
  const record = otpStore.get(email);

  if (!record) {
    return { valid: false, reason: 'OTP not found or already used. Please request a new one.' };
  }

  if (Date.now() > record.expiresAt) {
    otpStore.delete(email);
    return { valid: false, reason: 'OTP has expired. Please request a new one.' };
  }

  record.attempts += 1;

  if (record.attempts > MAX_ATTEMPTS) {
    otpStore.delete(email);
    return { valid: false, reason: 'Too many incorrect attempts. Please request a new OTP.' };
  }

  if (record.code !== String(inputCode).trim()) {
    return { valid: false, reason: 'Incorrect OTP. Please try again.' };
  }

  otpStore.delete(email); // single-use
  return { valid: true };
}

/**
 * Drop-in compatibility: these replace the Firebase client-side config helpers.
 * Since we use server-side email OTP, no client config is needed.
 */
function getFirebaseClientConfig() {
  return null; // email OTP needs no client-side config
}

function isFirebaseOtpEnabled() {
  return false; // tells views to show email OTP flow instead
}

module.exports = {
  sendOtp,
  verifyOtp,
  getFirebaseClientConfig, // keeps app.js import working unchanged
  isFirebaseOtpEnabled,    // keeps app.js import working unchanged
};
