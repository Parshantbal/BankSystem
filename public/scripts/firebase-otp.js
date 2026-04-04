import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

function readFirebaseConfig() {
  const node = document.getElementById('firebase-client-config');
  if (!node) {
    return null;
  }

  try {
    return JSON.parse(node.textContent);
  } catch (error) {
    return null;
  }
}

function mapFirebaseError(error) {
  const code = String(error?.code || '');

  if (code.includes('invalid-phone-number')) {
    return 'This phone number is not valid for Firebase OTP.';
  }

  if (code.includes('too-many-requests')) {
    return 'Too many OTP attempts were made. Please wait a moment and try again.';
  }

  if (code.includes('network-request-failed')) {
    return 'Network issue while contacting Firebase. Please try again.';
  }

  if (code.includes('captcha-check-failed')) {
    return 'The security check did not complete. Please try again.';
  }

  if (code.includes('invalid-verification-code')) {
    return 'The OTP code is incorrect. Please try again.';
  }

  if (code.includes('code-expired')) {
    return 'The OTP code expired. Request a new one to continue.';
  }

  return 'Firebase could not complete phone verification. Please try again.';
}

function updateCountdown(node, seconds) {
  if (!node) {
    return;
  }

  node.innerHTML = `You can request a new code in <span>${seconds}</span>s`;

  if (window.SafeBankCountdown?.start) {
    window.SafeBankCountdown.start(node, seconds);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const shell = document.querySelector('[data-firebase-otp-shell]');
  if (!shell) {
    return;
  }

  const config = readFirebaseConfig();
  const form = shell.querySelector('[data-firebase-otp-form]');
  const codeInput = shell.querySelector('[data-firebase-code]');
  const resendButton = shell.querySelector('[data-firebase-resend]');
  const submitButton = shell.querySelector('[data-firebase-submit]');
  const idTokenField = shell.querySelector('[data-firebase-id-token]');
  const statusNode = shell.querySelector('[data-firebase-status]');
  const countdownNode = shell.querySelector('[data-countdown]');
  const phoneE164 = String(shell.dataset.phoneE164 || '');
  const cooldown = Number(shell.dataset.cooldown || 30);

  if (!config || !form || !codeInput || !resendButton || !submitButton || !idTokenField || !statusNode || !phoneE164) {
    if (statusNode) {
      statusNode.textContent = 'Firebase OTP is not configured correctly on this app yet.';
      statusNode.dataset.state = 'error';
    }
    return;
  }

  const app = initializeApp(config);
  const auth = getAuth(app);
  auth.languageCode = 'en';

  let confirmationResult = null;
  let recaptchaVerifier = null;
  let resendTimer = null;
  let sending = false;

  function setStatus(message, state = 'info') {
    statusNode.textContent = message;
    statusNode.dataset.state = state;
  }

  function resetRecaptchaContainer() {
    const recaptchaContainer = document.getElementById('firebase-recaptcha');
    if (recaptchaContainer) {
      recaptchaContainer.innerHTML = '';
    }
  }

  async function ensureRecaptcha() {
    if (recaptchaVerifier) {
      return recaptchaVerifier;
    }

    recaptchaVerifier = new RecaptchaVerifier(auth, 'firebase-recaptcha', {
      size: 'invisible',
    });

    await recaptchaVerifier.render();
    return recaptchaVerifier;
  }

  function lockResendForCooldown() {
    resendButton.disabled = true;
    updateCountdown(countdownNode, cooldown);

    if (resendTimer) {
      window.clearTimeout(resendTimer);
    }

    resendTimer = window.setTimeout(() => {
      resendButton.disabled = false;
    }, cooldown * 1000);
  }

  async function requestOtp(isInitialRequest = false) {
    if (sending) {
      return;
    }

    sending = true;
    resendButton.disabled = true;

    setStatus(
      isInitialRequest ? 'Requesting your Firebase OTP...' : 'Requesting a new Firebase OTP...',
      'info'
    );

    try {
      const verifier = await ensureRecaptcha();
      confirmationResult = await signInWithPhoneNumber(auth, phoneE164, verifier);
      setStatus('OTP sent. Enter the 6-digit code to continue.', 'success');
      lockResendForCooldown();
    } catch (error) {
      if (recaptchaVerifier) {
        recaptchaVerifier.clear();
        recaptchaVerifier = null;
      }
      resetRecaptchaContainer();
      resendButton.disabled = false;
      setStatus(mapFirebaseError(error), 'error');
    } finally {
      sending = false;
    }
  }

  resendButton.addEventListener('click', (event) => {
    event.preventDefault();
    requestOtp(false);
  });

  form.addEventListener('submit', async (event) => {
    if (form.dataset.firebaseVerified === 'true') {
      return;
    }

    event.preventDefault();

    const code = codeInput.value.replace(/\D/g, '').slice(0, 6);
    codeInput.value = code;

    if (code.length !== 6) {
      setStatus('Enter the full 6-digit OTP code.', 'error');
      return;
    }

    if (!confirmationResult) {
      setStatus('Request the Firebase OTP first.', 'error');
      return;
    }

    submitButton.disabled = true;
    setStatus('Verifying OTP...', 'info');

    try {
      const verification = await confirmationResult.confirm(code);
      idTokenField.value = await verification.user.getIdToken(true);
      form.dataset.firebaseVerified = 'true';
      form.submit();
    } catch (error) {
      submitButton.disabled = false;
      setStatus(mapFirebaseError(error), 'error');
    }
  });

  requestOtp(true);
});
