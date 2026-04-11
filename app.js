const path = require('path');

const connectFlash = require('connect-flash');
const dotenv = require('dotenv');
const ejsMate = require('ejs-mate');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const mongoose = require('mongoose');
const MongoStore = require('connect-mongo').default;


const AppError = require('./util/AppError');
const { attachCurrentUser } = require('./middleware');
const { getFirebaseClientConfig, isFirebaseOtpEnabled } = require('./util/emailotp');
const { ensureDirectory, formatChartLabel, formatCurrency, formatDate } = require('./util/helpers');
const { supportedLanguages, translate } = require('./util/i18n');

dotenv.config();

const authRoutes = require('./routes/auth');
const pageRoutes = require('./routes/pages');
const walletRoutes = require('./routes/wallet');
const securityRoutes = require('./routes/security');
const scratchCardRoutes = require('./routes/scratchCard');
const aiRoutes = require('./routes/ai'); // ✅ import yahan

const app = express();
const port = process.env.PORT || 3000;
const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/safebank';

ensureDirectory(path.join(__dirname, 'storage', 'faces'));

mongoose
  .connect(mongoUri)
  .then(() => {
    console.log('Connected to MongoDB');
  })
  .catch((error) => {
    console.error('MongoDB connection error:', error.message);
  });

app.engine('ejs', ejsMate);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: false,
  })
);
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));


app.use(
  session({
    name: 'safebank.sid',
    secret: process.env.SESSION_SECRET || 'safebank-dev-secret',
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      mongoUrl: mongoUri,
      touchAfter: 24 * 3600,
    }),
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  })
);
app.use(connectFlash());
app.use(attachCurrentUser);
app.use((req, res, next) => {
  const currentLanguage =
    res.locals.currentUser?.preferredLanguage || req.session.language || 'English';

  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  res.locals.pageTitle = 'SafeBank';
  res.locals.activeTab = '';
  res.locals.pageScripts = [];
  res.locals.pageModuleScripts = [];
  res.locals.brandColor = '#185FA5';
  res.locals.formatCurrency = formatCurrency;
  res.locals.formatDate = formatDate;
  res.locals.formatChartLabel = formatChartLabel;
  res.locals.currentLanguage = currentLanguage;
  res.locals.supportedLanguages = supportedLanguages;
  res.locals.firebaseClientConfig = getFirebaseClientConfig();
  res.locals.firebaseOtpEnabled = isFirebaseOtpEnabled();
  res.locals.t = (phrase, values = {}) => translate(currentLanguage, phrase, values);
  req.currentLanguage = currentLanguage;
  req.t = res.locals.t;
  next();
});

app.use('/', authRoutes);
app.use('/', pageRoutes);
app.use('/wallet', walletRoutes);
app.use('/security', securityRoutes);
app.use('/', scratchCardRoutes);
app.use('/', aiRoutes); 

app.use((req, res, next) => {
  next(new AppError('Page not found.', 404));
});

app.use((error, req, res, next) => {
  const statusCode = error.statusCode || 500;
  const message = error.message || 'Something went wrong.';

  if (res.headersSent) {
    return next(error);
  }

  return res.status(statusCode).render('error', {
    pageTitle: 'Something went wrong',
    activeTab: '',
    statusCode,
    message,
    isAuthenticated: res.locals.isAuthenticated || false,
  });
});

if (require.main === module) {
  app.listen(port, () => {
    console.log(`SafeBank is live on http://localhost:${port}`);
  });
}

module.exports = app;
