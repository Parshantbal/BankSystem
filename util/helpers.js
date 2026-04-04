const crypto = require('crypto');
const fs = require('fs');

const allowedRedirects = new Set([
  '/',
  '/login',
  '/signup',
  '/forgot-password',
  '/forgot-password/reset',
  '/verify-otp',
  '/face-login',
  '/dashboard',
  '/payments',
  '/analytics',
  '/security',
  '/profile',
  '/transactions',
]);

function ensureDirectory(directoryPath) {
  if (!fs.existsSync(directoryPath)) {
    fs.mkdirSync(directoryPath, { recursive: true });
  }
}

function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return null;
  }

  return digits;
}

function toE164Phone(phone) {
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) {
    return null;
  }

  return normalizedPhone.length === 10 ? `+91${normalizedPhone}` : `+${normalizedPhone}`;
}

function normalizeAmount(value) {
  const amount = Number.parseFloat(value);
  if (!Number.isFinite(amount)) {
    return null;
  }

  return Number(amount.toFixed(2));
}

function randomDigits(length = 6) {
  let output = '';
  for (let index = 0; index < length; index += 1) {
    output += crypto.randomInt(0, 10);
  }

  return output;
}

function hashValue(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function generateReference(prefix = 'SB') {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;
}

function formatCurrency(value) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

function formatDate(value) {
  if (!value) {
    return 'Not available';
  }

  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function formatChartLabel(value) {
  if (!value) {
    return '';
  }

  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(value));
}

function formatRelativeTime(value) {
  if (!value) {
    return 'Just now';
  }

  const timestamp = new Date(value).getTime();
  const diffInMinutes = Math.max(1, Math.round((Date.now() - timestamp) / 60000));

  if (diffInMinutes < 60) {
    return `${diffInMinutes} min ago`;
  }

  const diffInHours = Math.round(diffInMinutes / 60);
  if (diffInHours < 24) {
    return `${diffInHours} hr ago`;
  }

  const diffInDays = Math.round(diffInHours / 24);
  return `${diffInDays} day${diffInDays > 1 ? 's' : ''} ago`;
}

function safeRedirect(target, fallback = '/dashboard') {
  if (typeof target !== 'string' || !target.startsWith('/')) {
    return fallback;
  }

  return allowedRedirects.has(target) ? target : fallback;
}

function createMaskedCard() {
  const last4 = String(crypto.randomInt(1000, 10000));
  return {
    maskedNumber: `**** **** **** ${last4}`,
    maskedCvv: '***',
  };
}

function maskPhone(phone) {
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) {
    return phone;
  }

  return `${'*'.repeat(Math.max(0, normalizedPhone.length - 4))}${normalizedPhone.slice(-4)}`;
}

function readCookieValue(cookieHeader, cookieName) {
  if (!cookieHeader) {
    return null;
  }

  const cookiePair = cookieHeader
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${cookieName}=`));

  if (!cookiePair) {
    return null;
  }

  return decodeURIComponent(cookiePair.split('=').slice(1).join('='));
}

function buildDeviceLabel(userAgent, override) {
  const trimmed = String(override || '').trim();
  if (trimmed) {
    return trimmed.slice(0, 60);
  }

  if (!userAgent) {
    return 'Trusted browser';
  }

  const compact = userAgent.replace(/\s+/g, ' ').trim();
  return compact.slice(0, 60) || 'Trusted browser';
}

module.exports = {
  buildDeviceLabel,
  createMaskedCard,
  ensureDirectory,
  formatChartLabel,
  formatCurrency,
  formatDate,
  formatRelativeTime,
  generateReference,
  hashValue,
  maskPhone,
  normalizeAmount,
  normalizePhone,
  randomDigits,
  readCookieValue,
  safeRedirect,
  toE164Phone,
};
