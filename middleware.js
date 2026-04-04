const User = require('./models/User');
const { normalizeAmount, normalizePhone, safeRedirect } = require('./util/helpers');

async function attachCurrentUser(req, res, next) {
  try {
    res.locals.currentUser = null;
    res.locals.isAuthenticated = false;

    if (req.session.userId) {
      const user = await User.findById(req.session.userId);

      if (user) {
        res.locals.currentUser = user;
        res.locals.isAuthenticated = true;
      } else {
        delete req.session.userId;
      }
    }

    next();
  } catch (error) {
    next(error);
  }
}

function isAuthenticated(req, res, next) {
  if (!req.session.userId) {
    req.flash('error', 'Please log in to continue.');
    return res.redirect('/login');
  }

  return next();
}

function isGuest(req, res, next) {
  if (req.session.userId) {
    return res.redirect('/dashboard');
  }

  return next();
}

function failValidation(req, res, message, fallback) {
  req.flash('error', message);
  return res.redirect(safeRedirect(req.body.redirectTo || req.query.redirectTo, fallback));
}

function validateSignupRequest(req, res, next) {
  const fullName = String(req.body.fullName || '').trim();
  const phone = normalizePhone(req.body.phone);
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const confirmPassword = String(req.body.confirmPassword || '');

  if (fullName.length < 2) {
    return failValidation(req, res, 'Please enter your full name.', '/signup');
  }

  if (!phone) {
    return failValidation(req, res, 'Please enter a valid phone number.', '/signup');
  }

  if (!email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return failValidation(req, res, 'Please enter a valid email address.', '/signup');
  }

  if (password.length < 6) {
    return failValidation(req, res, 'Create a password with at least 6 characters.', '/signup');
  }

  if (password !== confirmPassword) {
    return failValidation(req, res, 'Password and confirm password must match.', '/signup');
  }

  req.body.fullName = fullName;
  req.body.phone = phone;
  req.body.email = email;
  req.body.password = password;

  return next();
}

function validatePasswordLogin(req, res, next) {
  const phone = normalizePhone(req.body.phone);
  const password = String(req.body.password || '');

  if (!phone) {
    return failValidation(req, res, 'Please enter a valid phone number.', '/login');
  }

  if (!password) {
    return failValidation(req, res, 'Please enter your password.', '/login');
  }

  req.body.phone = phone;
  req.body.password = password;
  return next();
}

function validateOtpRequest(req, res, next) {
  const phone = normalizePhone(req.body.phone);
  if (!phone) {
    return failValidation(req, res, 'Please enter a valid phone number.', '/login');
  }

  req.body.phone = phone;
  return next();
}

function validateOtpVerification(req, res, next) {
  const code = String(req.body.code || '').replace(/\D/g, '').slice(0, 6);
  if (code.length !== 6) {
    return failValidation(req, res, 'Please enter the 6-digit OTP.', '/verify-otp');
  }

  req.body.code = code;
  return next();
}

function validateAddMoney(req, res, next) {
  const amount = normalizeAmount(req.body.amount);
  if (!amount || amount <= 0 || amount > 50000) {
    return failValidation(req, res, 'Add an amount between 1 and 50,000.', '/payments');
  }

  req.body.amount = amount;
  return next();
}

function validateTransfer(req, res, next) {
  const amount = normalizeAmount(req.body.amount);
  const receiverPhone = normalizePhone(req.body.receiverPhone);

  if (!receiverPhone) {
    return failValidation(req, res, 'Enter a valid receiver phone number.', '/payments');
  }

  if (!amount || amount <= 0 || amount > 50000) {
    return failValidation(req, res, 'Transfer amount must be between 1 and 50,000.', '/payments');
  }

  req.body.amount = amount;
  req.body.receiverPhone = receiverPhone;
  return next();
}

function validateFaceImage(req, res, next) {
  if (!String(req.body.imageData || '').startsWith('data:image/')) {
    return failValidation(
      req,
      res,
      'Face capture is missing. Please allow camera access and capture again.',
      req.body.redirectTo || '/security'
    );
  }

  return next();
}

module.exports = {
  attachCurrentUser,
  isAuthenticated,
  isGuest,
  validateAddMoney,
  validateFaceImage,
  validateOtpRequest,
  validateOtpVerification,
  validatePasswordLogin,
  validateSignupRequest,
  validateTransfer,
};
