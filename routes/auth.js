const crypto = require('crypto');
const express = require('express');

const User = require('../models/User');
const FaceEnrollment = require('../models/FaceEnrollment');
const {
  isAuthenticated,
  isGuest,
  validateFaceImage,
  validateOtpRequest,
  validateOtpVerification,
  validatePasswordLogin,
  validateSignupRequest,
} = require('../middleware');
const { ensureDemoCard } = require('../util/cardService');
const { compareFaceImage, removeFaceImage, saveFaceImage } = require('../util/faceService');

const { getFirebaseClientConfig, isFirebaseOtpEnabled } = require('../util/emailOtp');

const { buildDeviceLabel, hashValue, maskPhone, readCookieValue, toE164Phone } = require('../util/helpers');
const { hashPassword, verifyPassword } = require('../util/passwordService');
const {
  OTP_EXPIRY_MINUTES,
  OTP_RESEND_COOLDOWN_SECONDS,
  sendOtp,
  verifyOtp,
} = require('../util/otpService');

const router = express.Router();

function getOtpMode() {
  return isFirebaseOtpEnabled() ? 'firebase' : 'demo';
}

function buildVerifyViewModel(req) {
  const pendingAuth = req.session.pendingAuth;
  const verifyActions = {
    signup: '/signup/verify-otp',
    login: '/login/verify-otp',
    password_reset: '/forgot-password/verify-otp',
  };
  const verifyTitles = {
    signup: 'Verify your account OTP',
    login: 'Verify your login OTP',
    password_reset: 'Verify password reset OTP',
  };

  const verifyDescriptions = {
    signup: req.t('A 6-digit OTP has been sent to your email. It stays active for {{minutes}} minutes.', { minutes: OTP_EXPIRY_MINUTES }),
    login: req.t('A 6-digit OTP has been sent to your email. It stays active for {{minutes}} minutes.', { minutes: OTP_EXPIRY_MINUTES }),
    password_reset: req.t('A 6-digit OTP has been sent to your email so you can securely reset your password.'),
  };

  return {
    pageTitle: verifyTitles[pendingAuth.purpose] || 'Verify OTP',
    activeTab: '',
    pageScripts: ['/scripts/auth.js'],
    pageModuleScripts: [],
    pendingAuth,
    maskedPhone: maskPhone(pendingAuth.phone),
    phoneE164: toE164Phone(pendingAuth.phone),
    devOtp: pendingAuth.devOtp || null,
    otpMode: pendingAuth.otpMode || 'demo',
    otpExpiryMinutes: OTP_EXPIRY_MINUTES,
    resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    firebaseClientConfig: getFirebaseClientConfig(),
    verifyAction: verifyActions[pendingAuth.purpose] || '/login/verify-otp',
    verifyDescription: verifyDescriptions[pendingAuth.purpose],
  };
}

async function beginOtpSession({ phone, email, purpose, req }) {
  const otpMode = getOtpMode();
  const demoOtp = await sendOtp({ phone, email, purpose });
  return { otpMode, ...demoOtp };
}

async function verifyPendingOtp(req, pendingAuth) {
  return verifyOtp({
    email: pendingAuth.email,
    purpose: pendingAuth.purpose,
    code: req.body.code,
  });
}

function completeLogin(req, res, user, successMessage) {
  req.session.userId = String(user._id);
  req.session.pendingAuth = null;
  req.flash('success', successMessage);

  console.log('Session userId set:', req.session.userId);
  console.log('Redirecting to dashboard...');

  req.session.save((err) => {
    if (err) console.error('Session save error:', err);
    res.redirect('/dashboard');
  });
}

// ─── Signup ───────────────────────────────────────────────────────────────────

router.get('/signup', isGuest, (req, res) => {
  res.render('auth/signup', {
    pageTitle: 'Create Account',
    activeTab: '',
    pageScripts: ['/scripts/auth.js'],
  });
});

router.post('/signup/request-otp', isGuest, validateSignupRequest, async (req, res) => {
  const { fullName, phone, email, password } = req.body;
 
  const passwordHash = await hashPassword(password);

  const existingUser = await User.findOne({ phone });
  if (existingUser && existingUser.phoneVerified) {
    req.flash('error', 'This number already has an account. Please log in instead.');
    return res.redirect('/login');
  }

  const user =
    existingUser ||
    new User({
      fullName,
      phone,
      email: email || undefined,
      passwordHash,
      status: 'pending',
      phoneVerified: false,
    });

  user.fullName = fullName;
  user.email = email || undefined;
  user.passwordHash = passwordHash;
  user.status = 'pending';
  user.phoneVerified = false;
  await user.save();

  if (!email) {
    req.flash('error', 'Please provide an email address to receive the OTP.');
    return res.redirect('/signup');
  }

  let otpResult;
  try {
    otpResult = await beginOtpSession({ phone, email, purpose: 'signup', req });
  } catch (error) {
    req.flash('error', error.message);
    return res.redirect('/signup');
  }

  req.session.pendingAuth = {
    userId: String(user._id),
    phone,
    email,
    purpose: 'signup',
    fullName,
    otpMode: otpResult.otpMode,
    devOtp: otpResult.otp,
  };

  req.flash('success', `OTP sent to ${email}. Check your inbox.`);
  return res.redirect('/verify-otp');
});

// ─── Login ────────────────────────────────────────────────────────────────────

router.get('/login', isGuest, (req, res) => {
  res.render('auth/login', {
    pageTitle: 'Login',
    activeTab: '',
    pageScripts: ['/scripts/auth.js'],
  });
});

router.get('/forgot-password', isGuest, (req, res) => {
  res.render('auth/forgot-password', {
    pageTitle: 'Forgot Password',
    activeTab: '',
    pageScripts: ['/scripts/auth.js'],
  });
});

router.post('/login', isGuest, validatePasswordLogin, async (req, res) => {
  const { phone, password } = req.body;
  const user = await User.findOne({ phone });

  if (!user || !user.phoneVerified) {
    req.flash('error', 'No verified account was found for this phone number. Please create an account first.');
    return res.redirect('/signup');
  }

  if (!user.passwordHash) {
    req.flash('error', req.t('This account does not have a password yet. Use Forgot Password or OTP login.'));
    return res.redirect('/login');
  }

 
  if (!await verifyPassword(password, user.passwordHash)) {
    req.flash('error', req.t('Phone number or password is incorrect.'));
    return res.redirect('/login');
  }

  user.lastLoginAt = new Date();
  user.status = 'active';
  await user.save();
  await ensureDemoCard(user._id);

  return completeLogin(req, res, user, 'Welcome back to SafeBank.');
});

// ─── Email + Password login ───────────────────────────────────────────────────

router.post('/login/email', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  console.log('Email entered:', email);
  console.log('Password entered:', password);

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    req.flash('error', 'Please enter a valid email address.');
    return res.redirect('/login');
  }

  if (!password) {
    req.flash('error', 'Please enter your password.');
    return res.redirect('/login');
  }

  try {
    const user = await User.findOne({ email });
    console.log('User found:', user ? user.email : 'NOT FOUND');

    if (!user) {
      req.flash('error', 'No account found with this email. Please create an account first.');
      return res.redirect('/signup');
    }

    if (!user.phoneVerified) {
      req.flash('error', 'Your account is not verified yet. Please complete OTP verification.');
      return res.redirect('/signup');
    }

    if (!user.passwordHash) {
      req.flash('error', 'This account does not have a password yet. Use Forgot Password to set one.');
      return res.redirect('/login');
    }

   
    const isValid = await verifyPassword(password, user.passwordHash);
    console.log('Password valid:', isValid);

    if (!isValid) {
      req.flash('error', 'Email or password is incorrect.');
      return res.redirect('/login');
    }

    console.log('Reached completeLogin call');

    user.lastLoginAt = new Date();
    user.status = 'active';
    await user.save();
    await ensureDemoCard(user._id);

    return completeLogin(req, res, user, 'Welcome back to SafeBank.');

  } catch (err) {
    console.error('Email login error:', err.message);
    req.flash('error', 'Something went wrong. Please try again.');
    return res.redirect('/login');
  }
});

// ─── Forgot Password ──────────────────────────────────────────────────────────

router.post('/forgot-password/request-otp', isGuest, async (req, res) => {
  const rawPhone = req.body.phone ? String(req.body.phone).trim() : '';
  const rawEmail = req.body.email ? String(req.body.email).trim().toLowerCase() : '';

  // Decide lookup mode — whichever field was filled
  const byEmail = !rawPhone && !!rawEmail;

  let user = null;

  if (byEmail) {
    // Email-based lookup
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      req.flash('error', 'Please enter a valid email address.');
      return res.redirect('/forgot-password');
    }
    user = await User.findOne({ email: rawEmail, phoneVerified: true });
  } else {
    // Phone-based lookup (existing flow)
    const { normalizePhone } = require('./util/helpers');
    const phone = normalizePhone(rawPhone);
    if (!phone) {
      req.flash('error', 'Please enter a valid phone number.');
      return res.redirect('/forgot-password');
    }
    user = await User.findOne({ phone, phoneVerified: true });
  }

  if (!user) {
    req.flash('error', 'No verified account was found. Please check your details or create an account.');
    return res.redirect('/forgot-password');
  }

  if (!user.email) {
    req.flash('error', 'No email address is linked to this account. Please contact support.');
    return res.redirect('/forgot-password');
  }

  let otpResult;
  try {
    otpResult = await beginOtpSession({ phone: user.phone, email: user.email, purpose: 'password_reset', req });
  } catch (error) {
    req.flash('error', error.message);
    return res.redirect('/forgot-password');
  }

  req.session.pendingAuth = {
    userId: String(user._id),
    phone: user.phone,
    email: user.email,
    purpose: 'password_reset',
    otpMode: otpResult.otpMode,
    devOtp: otpResult.otp,
  };

  req.flash('success', `OTP sent to ${user.email}. Check your inbox.`);
  return res.redirect('/verify-otp');
});

router.post('/login/request-otp', isGuest, validateOtpRequest, async (req, res) => {
  const { phone } = req.body;
  const user = await User.findOne({ phone });

  if (!user || !user.phoneVerified) {
    req.flash('error', 'No verified account was found for this phone number. Please create an account first.');
    return res.redirect('/signup');
  }

  if (!user.email) {
    req.flash('error', 'No email address is linked to this account. Please log in with password.');
    return res.redirect('/login');
  }

  let otpResult;
  try {
    otpResult = await beginOtpSession({ phone, email: user.email, purpose: 'login', req });
  } catch (error) {
    req.flash('error', error.message);
    return res.redirect('/login');
  }

  req.session.pendingAuth = {
    userId: String(user._id),
    phone,
    email: user.email,
    purpose: 'login',
    otpMode: otpResult.otpMode,
    devOtp: otpResult.otp,
  };

  req.flash('success', `OTP sent to ${user.email}. Check your inbox.`);
  return res.redirect('/verify-otp');
});

// ─── OTP Verify ───────────────────────────────────────────────────────────────

router.get('/verify-otp', isGuest, (req, res) => {
  if (!req.session.pendingAuth) {
    req.flash('error', 'Start with signup or login before verifying OTP.');
    return res.redirect('/login');
  }

  return res.render('auth/verify-otp', buildVerifyViewModel(req));
});

router.post('/otp/resend', isGuest, async (req, res) => {
  const pendingAuth = req.session.pendingAuth;
  if (!pendingAuth) {
    req.flash('error', 'The OTP session expired. Please start again.');
    return res.redirect('/login');
  }

  let otpResult;
  try {
    otpResult = await sendOtp({
      phone: pendingAuth.phone,
      email: pendingAuth.email,
      purpose: pendingAuth.purpose,
    });
  } catch (error) {
    req.flash('error', error.message);
    return res.redirect('/verify-otp');
  }

  req.session.pendingAuth = { ...pendingAuth, devOtp: otpResult.otp };
  req.flash('success', `A new OTP has been sent to ${pendingAuth.email}.`);
  return res.redirect('/verify-otp');
});

router.post('/signup/verify-otp', isGuest, validateOtpVerification, async (req, res) => {
  const pendingAuth = req.session.pendingAuth;
  if (!pendingAuth || pendingAuth.purpose !== 'signup') {
    req.flash('error', 'Your signup session expired. Please start again.');
    return res.redirect('/signup');
  }

  const otpCheck = await verifyPendingOtp(req, pendingAuth);
  if (!otpCheck.ok) {
    req.flash('error', otpCheck.message);
    return res.redirect('/verify-otp');
  }

  const user = await User.findById(pendingAuth.userId);
  if (!user) {
    req.flash('error', 'Your signup session expired. Please start again.');
    req.session.pendingAuth = null;
    return res.redirect('/signup');
  }

  user.phoneVerified = true;
  user.status = 'active';
  user.lastLoginAt = new Date();
  await user.save();
  await ensureDemoCard(user._id);

  return completeLogin(req, res, user, 'Your SafeBank account is ready.');
});

router.post('/login/verify-otp', isGuest, validateOtpVerification, async (req, res) => {
  const pendingAuth = req.session.pendingAuth;
  if (!pendingAuth || pendingAuth.purpose !== 'login') {
    req.flash('error', 'Your login session expired. Please request a fresh OTP.');
    return res.redirect('/login');
  }

  const otpCheck = await verifyPendingOtp(req, pendingAuth);
  if (!otpCheck.ok) {
    req.flash('error', otpCheck.message);
    return res.redirect('/verify-otp');
  }

  const user = await User.findById(pendingAuth.userId);
  if (!user || !user.phoneVerified) {
    req.flash('error', 'No verified account was found. Please create an account first.');
    req.session.pendingAuth = null;
    return res.redirect('/signup');
  }

  user.lastLoginAt = new Date();
  user.status = 'active';
  await user.save();
  await ensureDemoCard(user._id);

  return completeLogin(req, res, user, 'Welcome back to SafeBank.');
});

router.post('/forgot-password/verify-otp', isGuest, validateOtpVerification, async (req, res) => {
  const pendingAuth = req.session.pendingAuth;
  if (!pendingAuth || pendingAuth.purpose !== 'password_reset') {
    req.flash('error', 'Your password reset session expired. Please start again.');
    return res.redirect('/forgot-password');
  }

  const otpCheck = await verifyPendingOtp(req, pendingAuth);
  if (!otpCheck.ok) {
    req.flash('error', otpCheck.message);
    return res.redirect('/verify-otp');
  }

  req.session.passwordReset = { userId: pendingAuth.userId, phone: pendingAuth.phone };
  req.session.pendingAuth = null;
  req.flash('success', 'OTP verified. Create your new password now.');
  return res.redirect('/forgot-password/reset');
});

router.get('/forgot-password/reset', isGuest, (req, res) => {
  if (!req.session.passwordReset) {
    req.flash('error', 'Start the forgot password flow first.');
    return res.redirect('/forgot-password');
  }

  res.render('auth/reset-password', {
    pageTitle: 'Reset Password',
    activeTab: '',
    pageScripts: ['/scripts/auth.js'],
    maskedPhone: maskPhone(req.session.passwordReset.phone),
  });
});

router.post('/forgot-password/reset', isGuest, async (req, res) => {
  if (!req.session.passwordReset) {
    req.flash('error', 'Your password reset session expired. Please start again.');
    return res.redirect('/forgot-password');
  }

  const password = String(req.body.password || '');
  const confirmPassword = String(req.body.confirmPassword || '');

  if (password.length < 6) {
    req.flash('error', req.t('Create a password with at least 6 characters.'));
    return res.redirect('/forgot-password/reset');
  }

  if (password !== confirmPassword) {
    req.flash('error', req.t('Password and confirm password must match.'));
    return res.redirect('/forgot-password/reset');
  }

  const user = await User.findById(req.session.passwordReset.userId);
  if (!user) {
    req.flash('error', 'Account not found. Please start again.');
    req.session.passwordReset = null;
    return res.redirect('/forgot-password');
  }

  // ✅ FIX 4: await added — naya password bhi Promise store ho raha tha pehle
  user.passwordHash = await hashPassword(password);
  user.status = 'active';
  await user.save();

  req.session.passwordReset = null;
  req.flash('success', req.t('Your password has been reset. You can now log in with phone and password.'));
  return res.redirect('/login');
});

// ─── Face Login ───────────────────────────────────────────────────────────────

router.get('/face-login', isGuest, (req, res) => {
  res.render('auth/face-login', {
    pageTitle: 'Face Login',
    activeTab: '',
    pageScripts: ['/scripts/face.js'],
  });
});

router.post('/face/enroll', isAuthenticated, validateFaceImage, async (req, res) => {
  const userId = req.session.userId;
  const cookieName = 'safebank_device';
  const existingDeviceToken = readCookieValue(req.headers.cookie, cookieName);
  const deviceToken = existingDeviceToken || crypto.randomBytes(24).toString('hex');
  const deviceTokenHash = hashValue(deviceToken);
  const deviceLabel = buildDeviceLabel(req.headers['user-agent'], req.body.deviceLabel);

  const existingEnrollment = await FaceEnrollment.findOne({
    user: userId,
    deviceTokenHash,
    status: 'active',
  });

  const imagePath = await saveFaceImage({ userId, imageData: req.body.imageData });

  if (existingEnrollment) {
    await removeFaceImage(existingEnrollment.imagePath);
    existingEnrollment.imagePath = imagePath;
    existingEnrollment.deviceLabel = deviceLabel;
    existingEnrollment.lastUsedAt = new Date();
    await existingEnrollment.save();
  } else {
    await FaceEnrollment.create({
      user: userId,
      deviceTokenHash,
      deviceLabel,
      imagePath,
      lastUsedAt: new Date(),
    });
  }

  res.cookie(cookieName, deviceToken, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000,
    secure: process.env.NODE_ENV === 'production',
  });

  req.flash('success', 'Face lock is now enabled on this device.');
  return res.redirect('/security');
});

router.post('/face/verify-login', isGuest, validateOtpRequest, validateFaceImage, async (req, res) => {
  const phone = req.body.phone;
  const user = await User.findOne({ phone, phoneVerified: true, status: 'active' });

  if (!user) {
    req.flash('error', 'No verified account was found for this phone number.');
    return res.redirect('/login');
  }

  const deviceToken = readCookieValue(req.headers.cookie, 'safebank_device');
  if (!deviceToken) {
    req.flash('error', 'This device is not trusted for face login yet. Please use OTP first.');
    return res.redirect('/login');
  }

  const enrollment = await FaceEnrollment.findOne({
    user: user._id,
    deviceTokenHash: hashValue(deviceToken),
    status: 'active',
  });

  if (!enrollment) {
    req.flash('error', 'No face lock is registered on this device. Please log in with OTP and enable it first.');
    return res.redirect('/login');
  }

  const faceMatch = await compareFaceImage({
    storedImagePath: enrollment.imagePath,
    probeImageData: req.body.imageData,
  });

  if (!faceMatch.matched) {
    req.flash('error', `Face match could not be confirmed. Similarity score ${Math.round(faceMatch.similarity * 100)}%. Please use OTP if needed.`);
    return res.redirect('/face-login');
  }

  enrollment.lastUsedAt = new Date();
  await enrollment.save();

  user.lastLoginAt = new Date();
  await user.save();

  req.session.userId = String(user._id);
  req.flash('success', 'Face login verified successfully.');
  req.session.save(() => {
    res.redirect('/dashboard');
  });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/');
  });
});

module.exports = router;
