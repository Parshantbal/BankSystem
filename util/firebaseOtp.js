const fs = require('fs');
const path = require('path');

const { applicationDefault, cert, getApp, getApps, initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

const { normalizePhone } = require('./helpers');

const clientConfig = (() => {
  const config = {
    apiKey: process.env.FIREBASE_API_KEY,
    authDomain: process.env.FIREBASE_AUTH_DOMAIN,
    projectId: process.env.FIREBASE_PROJECT_ID,
    appId: process.env.FIREBASE_APP_ID,
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID,
  };

  return Object.values(config).every(Boolean) ? config : null;
})();

function parseServiceAccount() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  }

  if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH) {
    const serviceAccountPath = path.resolve(process.env.FIREBASE_SERVICE_ACCOUNT_PATH);
    return JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
  }

  return null;
}

function isFirebaseClientConfigured() {
  return Boolean(clientConfig);
}

function isFirebaseAdminConfigured() {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
}

function isFirebaseOtpEnabled() {
  return isFirebaseClientConfigured() && isFirebaseAdminConfigured();
}

function getFirebaseClientConfig() {
  return clientConfig;
}

function getFirebaseAdminApp() {
  if (!isFirebaseAdminConfigured()) {
    throw new Error('Firebase Admin is not configured.');
  }

  if (getApps().length > 0) {
    return getApp();
  }

  const serviceAccount = parseServiceAccount();
  const options = {
    projectId: process.env.FIREBASE_PROJECT_ID,
  };

  if (serviceAccount) {
    options.credential = cert(serviceAccount);
  } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    options.credential = applicationDefault();
  }

  return initializeApp(options);
}

function phonesMatch(verifiedPhone, expectedPhone) {
  const normalizedVerified = normalizePhone(verifiedPhone);
  const normalizedExpected = normalizePhone(expectedPhone);

  if (!normalizedVerified || !normalizedExpected) {
    return false;
  }

  return (
    normalizedVerified === normalizedExpected ||
    normalizedVerified.endsWith(normalizedExpected) ||
    normalizedExpected.endsWith(normalizedVerified)
  );
}

async function verifyFirebasePhoneToken(idToken, expectedPhone) {
  if (!idToken) {
    return {
      ok: false,
      message: 'Secure Firebase verification is missing. Please request a fresh OTP.',
    };
  }

  if (!isFirebaseOtpEnabled()) {
    return {
      ok: false,
      message: 'Firebase OTP is not configured on this app yet.',
    };
  }

  try {
    const decodedToken = await getAuth(getFirebaseAdminApp()).verifyIdToken(idToken);
    if (!phonesMatch(decodedToken.phone_number, expectedPhone)) {
      return {
        ok: false,
        message: 'The verified phone number did not match your current OTP session.',
      };
    }

    return {
      ok: true,
      decodedToken,
    };
  } catch (error) {
    return {
      ok: false,
      message: 'Firebase OTP verification failed. Please request a fresh OTP.',
    };
  }
}

module.exports = {
  getFirebaseClientConfig,
  isFirebaseClientConfigured,
  isFirebaseOtpEnabled,
  verifyFirebasePhoneToken,
};
