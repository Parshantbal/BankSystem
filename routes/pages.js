const express = require('express');
const QRCode = require('qrcode');

const FaceEnrollment = require('../models/FaceEnrollment');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const { isAuthenticated } = require('../middleware');
const { ensureDemoCard } = require('../util/cardService');
const {
  formatCurrency,
  formatRelativeTime,
  hashValue,
  readCookieValue,
} = require('../util/helpers');
const { hashPassword } = require('../util/passwordService');
const { verifyPassword } = require('../util/passwordService');
const { supportedLanguages } = require('../util/i18n');

const router = express.Router();
const languageOptions = supportedLanguages;

function mapTransactionForView(transaction, userId, t) {
  const isCredit =
    transaction.type === 'topup_demo' ||
    String(transaction.receiverUser?._id || transaction.receiverUser) === String(userId);
  const counterparty =
    transaction.type === 'transfer_out'
      ? transaction.receiverUser?.fullName || transaction.receiverUser?.phone || 'Registered user'
      : transaction.type === 'transfer_in'
      ? transaction.senderUser?.fullName || transaction.senderUser?.phone || 'Registered user'
      : t('SafeBank wallet');

  const titleMap = {
    topup_demo: t('Wallet top-up'),
    transfer_out: t('Sent to {name}', { name: counterparty }),
    transfer_in: t('Received from {name}', { name: counterparty }),
  };

  return {
    id: transaction._id,
    title: titleMap[transaction.type] || t('Wallet activity'),
    amountLabel: `${isCredit ? '+' : '-'}${formatCurrency(transaction.amount)}`,
    amountTone: isCredit ? 'credit' : 'debit',
    status: t(transaction.status),
    reference: transaction.reference,
    riskFlag: transaction.riskFlag,
    riskReason: transaction.riskReason,
    createdAtLabel: formatRelativeTime(transaction.createdAt),
  };
}

async function getSharedAccountState(userId, t) {
  const [card, devices, recentTransactions, fullUser] = await Promise.all([
    ensureDemoCard(userId),
    FaceEnrollment.find({ user: userId, status: 'active' }).sort({ updatedAt: -1 }),
    Transaction.find({
      $or: [
        { type: 'topup_demo', receiverUser: userId },
        { type: 'transfer_out', senderUser: userId },
        { type: 'transfer_in', receiverUser: userId },
      ],
    })
      .populate('senderUser receiverUser', 'fullName phone')
      .sort({ createdAt: -1 })
      .limit(20),
    User.findById(userId),
  ]);

  const flaggedCount = recentTransactions.filter((transaction) => transaction.riskFlag).length;

  return {
    user: fullUser,
    card,
    devices,
    flaggedCount,
    recentTransactions,
    decoratedTransactions: recentTransactions.map((transaction) =>
      mapTransactionForView(transaction, userId, t)
    ),
  };
}

function buildSecurityStrip({ card, devices, flaggedCount }, t) {
  if (card.isFrozen) {
    return {
      tone: 'warning',
      title: t('Protection mode is active'),
      body: t(
        'Your card is frozen. Transfers and virtual card actions are locked until you unfreeze it.'
      ),
    };
  }

  if (devices.length > 0) {
    return {
      tone: 'safe',
      title: t('Account secured'),
      body: t('Face lock is active on {count} trusted device(s). {extra}', {
        count: devices.length,
        extra:
          flaggedCount > 0
            ? t('{count} transaction(s) need a quick review.', { count: flaggedCount })
            : t('No suspicious activity detected.'),
      }),
    };
  }

  return {
    tone: 'safe',
    title: t('OTP protection is live'),
    body: t(
      'Your account is protected with OTP login. Enable face lock from Security for one-tap login on this device.'
    ),
  };
}

router.get('/', async (req, res) => {
  let featuredStats = {
    totalUsers: '24K+',
    payoutSpeed: '2 sec',
    trustScore: '99.4%',
  };

  try {
    const userCount = await User.countDocuments({ phoneVerified: true });
    featuredStats = {
      totalUsers: `${Math.max(userCount, 12)}+`,
      payoutSpeed: '2 sec',
      trustScore: '99.4%',
    };
  } catch (error) {
    console.warn('Landing page stats fallback used.', error.message);
  }

  res.render('landing', {
    pageTitle: 'SafeBank | Smart digital money control',
    activeTab: '',
    pageScripts: ['/scripts/app.js'],
    featuredStats,
  });
});

router.get('/dashboard', isAuthenticated, async (req, res) => {
  const state = await getSharedAccountState(req.session.userId, req.t);
  const securityStrip = buildSecurityStrip(state, req.t);
  const monthlyInflow = state.recentTransactions
    .filter((transaction) => ['topup_demo', 'transfer_in'].includes(transaction.type))
    .reduce((total, transaction) => total + transaction.amount, 0);
  const monthlyOutflow = state.recentTransactions
    .filter((transaction) => transaction.type === 'transfer_out')
    .reduce((total, transaction) => total + transaction.amount, 0);

  
  const balanceVerifiedAt = req.session.balanceVerifiedAt || null;
  const isBalanceVisible =
    balanceVerifiedAt && Date.now() -balanceVerifiedAt < 5 * 60 * 1000;

  res.render('dashboard', {
    pageTitle: 'Home',
    activeTab: 'home',
    pageScripts: ['/scripts/app.js'],
    ...state,
    securityStrip,
    monthlyInflow,
    monthlyOutflow,
    balanceVerifiedAt,
    isBalanceVisible,
  });
});

// ✅ Balance verify route
router.post('/dashboard/verify-balance', isAuthenticated, async (req, res) => {
  try {
    const password = String(req.body.password || '');

    if (!password) {
      return res.status(400).json({ ok: false, message: 'Please enter your password.' });
    }

    const user = await User.findById(req.session.userId);

    if (!user) {
      return res.status(404).json({ ok: false, message: 'User not found.' });
    }

    if (!user.passwordHash) {
      return res.status(400).json({
        ok: false,
        message: 'No password set. Please set a password from Profile first.',
      });
    }

    const isValid = verifyPassword(password, user.passwordHash);

    if (!isValid) {
      return res.status(401).json({ ok: false, message: 'Incorrect password. Please try again.' });
    }

    req.session.balanceVerifiedAt = Date.now();
    await req.session.save();

    return res.json({ ok: true });
  } catch (err) {
    console.error('Balance verify error:', err.message);
    return res.status(500).json({ ok: false, message: 'Something went wrong. Try again.' });
  }
});

// ✅ Hide balance route
router.get('/dashboard/hide-balance', isAuthenticated, (req, res) => {
  req.session.balanceVerifiedAt = null;
  req.session.save(() => res.redirect('/dashboard'));
});

router.get('/payments', isAuthenticated, async (req, res) => {
  const state = await getSharedAccountState(req.session.userId, req.t);

  res.render('payments', {
    pageTitle: 'Payments',
    activeTab: 'payments',
    pageScripts: ['/scripts/app.js'],
    ...state,
  });
});

router.get('/analytics', isAuthenticated, async (req, res) => {
  const state = await getSharedAccountState(req.session.userId, req.t);
  const chartDays = [];
  const today = new Date();

  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = new Date(today);
    day.setHours(0, 0, 0, 0);
    day.setDate(today.getDate() - offset);

    chartDays.push({
      key: day.toISOString().slice(0, 10),
      label: day,
      inflow: 0,
      outflow: 0,
    });
  }

  for (const transaction of state.recentTransactions) {
    const key = new Date(transaction.createdAt).toISOString().slice(0, 10);
    const bucket = chartDays.find((item) => item.key === key);

    if (!bucket) {
      continue;
    }

    if (transaction.type === 'transfer_out') {
      bucket.outflow += transaction.amount;
    } else {
      bucket.inflow += transaction.amount;
    }
  }

  const maxValue = Math.max(1, ...chartDays.flatMap((item) => [item.inflow, item.outflow]));

  const chartData = chartDays.map((item) => ({
    ...item,
    inflowHeight: `${Math.max(12, Math.round((item.inflow / maxValue) * 100))}%`,
    outflowHeight: `${Math.max(12, Math.round((item.outflow / maxValue) * 100))}%`,
  }));

  const totals = {
    inflow: state.recentTransactions
      .filter((transaction) => transaction.type !== 'transfer_out')
      .reduce((sum, transaction) => sum + transaction.amount, 0),
    outflow: state.recentTransactions
      .filter((transaction) => transaction.type === 'transfer_out')
      .reduce((sum, transaction) => sum + transaction.amount, 0),
    transfers: state.recentTransactions.filter((transaction) =>
      ['transfer_in', 'transfer_out'].includes(transaction.type)
    ).length,
    flagged: state.flaggedCount,
  };

  res.render('analytics', {
    pageTitle: 'Analytics',
    activeTab: 'analytics',
    pageScripts: ['/scripts/app.js'],
    ...state,
    chartData,
    totals,
  });
});

router.get('/security', isAuthenticated, async (req, res) => {
  const state = await getSharedAccountState(req.session.userId, req.t);
  const currentDeviceToken = readCookieValue(req.headers.cookie, 'safebank_device');
  const currentDeviceHash = currentDeviceToken ? hashValue(currentDeviceToken) : null;

  const trustedDevices = state.devices.map((device) => ({
    id: device._id,
    label: device.deviceLabel,
    lastUsedAt: device.lastUsedAt,
    isCurrentDevice: currentDeviceHash && device.deviceTokenHash === currentDeviceHash,
  }));

  res.render('security', {
    pageTitle: 'Security',
    activeTab: 'security',
    pageScripts: ['/scripts/face.js'],
    ...state,
    trustedDevices,
    securityStrip: buildSecurityStrip(state, req.t),
  });
});

router.get('/profile', isAuthenticated, async (req, res) => {
  const state = await getSharedAccountState(req.session.userId, req.t);
  const qrPayload = JSON.stringify({
    app: 'SafeBank',
    name: state.user.fullName,
    phone: state.user.phone,
    type: 'wallet-profile',
  });
  const qrCodeDataUrl = await QRCode.toDataURL(qrPayload, {
    color: {
      dark: '#185FA5',
      light: '#FFFFFF',
    },
    margin: 1,
    width: 220,
  });

  res.render('profile', {
    pageTitle: 'Profile',
    activeTab: 'profile',
    pageScripts: ['/scripts/app.js'],
    ...state,
    qrCodeDataUrl,
    languageOptions,
  });
});

router.post('/profile/language', isAuthenticated, async (req, res) => {
  const language = String(req.body.language || '').trim();
  const validLanguages = languageOptions.map((item) => item.value);

  if (!validLanguages.includes(language)) {
    req.flash('error', req.t('Please choose a valid language option.'));
    return res.redirect('/profile');
  }

  await User.findByIdAndUpdate(req.session.userId, {
    preferredLanguage: language,
  });
  req.session.language = language;

  req.flash('success', req.t('Language updated to {language}.', { language }));
  return res.redirect('/profile');
});

router.post('/profile/password', isAuthenticated, async (req, res) => {
  const currentPassword = String(req.body.currentPassword || '');
  const password = String(req.body.password || '');
  const confirmPassword = String(req.body.confirmPassword || '');
  const user = await User.findById(req.session.userId);

  if (!user?.passwordHash) {
    req.flash('error', req.t('Use Forgot Password to create your first password.'));
    return res.redirect('/profile');
  }

  if (!currentPassword || !verifyPassword(currentPassword, user.passwordHash)) {
    req.flash('error', req.t('Current password is incorrect.'));
    return res.redirect('/profile');
  }

  if (password.length < 6) {
    req.flash('error', req.t('Create a password with at least 6 characters.'));
    return res.redirect('/profile');
  }

  if (password !== confirmPassword) {
    req.flash('error', req.t('Password and confirm password must match.'));
    return res.redirect('/profile');
  }

  await User.findByIdAndUpdate(req.session.userId, {
    passwordHash: hashPassword(password),
  });

  req.flash('success', req.t('Your password has been updated successfully.'));
  return res.redirect('/profile');
});

router.get('/transactions', isAuthenticated, async (req, res) => {
  const state = await getSharedAccountState(req.session.userId, req.t);

  res.render('transactions', {
    pageTitle: 'Transactions',
    activeTab: 'payments',
    pageScripts: ['/scripts/app.js'],
    ...state,
  });
});

// ✅ Balance password verify — client side reveal ke liye
router.post('/verify-balance-password', isAuthenticated, async (req, res) => {
  try {
    const password = String(req.body.password || '').trim();

    if (!password) {
      return res.status(400).json({ ok: false, message: 'Please enter your password.' });
    }

    const user = await User.findById(req.session.userId);

    if (!user || !user.passwordHash) {
      return res.status(400).json({ ok: false, message: 'No password set on this account.' });
    }

    const isValid = verifyPassword(password, user.passwordHash);

    if (!isValid) {
      return res.status(401).json({ ok: false, message: 'Incorrect password. Please try again.' });
    }

    return res.json({ ok: true });

  } catch (err) {
    console.error('Verify balance password error:', err.message);
    return res.status(500).json({ ok: false, message: 'Something went wrong. Try again.' });
  }
});

module.exports = router;
