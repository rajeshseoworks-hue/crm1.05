const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const methodOverride = require('method-override');
const path = require('path');
const csrf = require('csurf');
const ejs = require('ejs');
const compression = require('compression');
const helmet = require('helmet');

const { sanitizeBody } = require('./utils/sanitize');
const authRoutes = require('./routes/auth');
const dashboardRoutes = require('./routes/dashboard');
const leadsRoutes = require('./routes/leads');
const projectsRoutes = require('./routes/projects');
const usersRoutes = require('./routes/users');
const reportsRoutes = require('./routes/reports');
const customFieldsRoutes = require('./routes/customFields');
const profileRoutes = require('./routes/profile');
const statusesRoutes = require('./routes/statuses');
const sourcesRoutes = require('./routes/sources');
const waTemplatesRoutes = require('./routes/waTemplates');
const integrationsRoutes = require('./routes/integrations');
const webhooksRoutes = require('./routes/webhooks');
const pushRoutes = require('./routes/push');
const leaderboardRoutes = require('./routes/leaderboard');
const adminToolsRoutes = require('./routes/admin-tools');
const facebookRoutes = require('./routes/facebook');
const capiRoutes = require('./routes/capi');

const app = express();

app.use(compression());

const isProd = process.env.NODE_ENV === 'production';
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "cdn.jsdelivr.net"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "cdn.jsdelivr.net", "fonts.googleapis.com"],
      fontSrc: ["'self'", "data:", "cdn.jsdelivr.net", "fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"],
      frameSrc: ["'none'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: isProd ? ["'self'"] : ["*"],
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: false,
  frameguard: isProd ? { action: 'sameorigin' } : false,
  hsts: isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
}));

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
if (process.env.NODE_ENV === 'production') {
  app.set('view cache', true);
}

const layoutPath = path.join(__dirname, 'views', 'layouts', 'main.ejs');
app.use((req, res, next) => {
  const originalRender = res.render.bind(res);
  res.render = function(view, data, cb) {
    const viewData = Object.assign({}, res.locals, data || {});
    if (view.startsWith('auth/') || view === 'error') {
      return originalRender(view, viewData, cb);
    }
    const viewFile = path.join(__dirname, 'views', view + '.ejs');
    ejs.renderFile(viewFile, viewData, {}, (err, body) => {
      if (err) {
        console.error('View error:', err);
        return res.status(500).send('Render error: ' + err.message);
      }
      ejs.renderFile(layoutPath, Object.assign({}, viewData, { body }), {}, (err2, html) => {
        if (err2) {
          console.error('Layout error:', err2);
          return res.status(500).send('Layout error: ' + err2.message);
        }
        if (cb) return cb(null, html);
        res.send(html);
      });
    });
  };
  next();
});

const ONE_YEAR = 365 * 24 * 60 * 60 * 1000;
app.use(express.static(path.join(__dirname, '..', 'public'), {
  maxAge: process.env.NODE_ENV === 'production' ? ONE_YEAR : 0,
  etag: true,
  lastModified: true,
}));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(sanitizeBody);
app.use('/api/webhook', webhooksRoutes);
app.use(methodOverride('_method'));

const sessionSecret = process.env.SESSION_SECRET || 'fallback-secret-change-me';

// Use secure cookies only when explicitly running over HTTPS (APP_URL starts with https).
// This prevents login breakage on Hostinger if the proxy isn't forwarding HTTPS headers yet.
const useSecureCookies = process.env.NODE_ENV === 'production' &&
  !!(process.env.APP_URL && process.env.APP_URL.startsWith('https'));

// v1.0.5 — Persistent session store on disk.
// MemoryStore (default) wipes all sessions on every Node restart, so users were
// kicked out long before their cookie expired. Storing sessions as files in
// `tmp/sessions/` survives Hostinger's frequent process restarts and is safe on
// both MySQL (prod) and PostgreSQL (dev) — no schema needed.
const FileStore = require('session-file-store')(session);
const fs = require('fs');
const SESSIONS_DIR = require('path').join(__dirname, '..', 'tmp', 'sessions');
try { fs.mkdirSync(SESSIONS_DIR, { recursive: true }); } catch (_) {}

const sessionStore = new FileStore({
  path: SESSIONS_DIR,
  ttl: 30 * 24 * 60 * 60,           // 30 days, in seconds
  retries: 5,
  reapInterval: 60 * 60,            // clean up expired files hourly
  reapAsync: true,
  fallbackSessionFn: () => ({ cookie: { maxAge: 30 * 24 * 60 * 60 * 1000 } }),
  logFn: () => {},                  // silence non-critical noise
});

app.set('trust proxy', 1);
app.use(session({
  name: 'sid',
  secret: sessionSecret,
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  rolling: true,                    // refresh expiry on every request
  cookie: {
    secure: useSecureCookies,
    httpOnly: true,
    maxAge: 30 * 24 * 60 * 60 * 1000, // default 30 days; login may shorten it
    sameSite: 'lax',
    path: '/',
  }
}));

app.use(flash());

const appVersionInfo = require('./version');
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  res.locals.appVersion = appVersionInfo.version;
  next();
});

app.use('/auth', authRoutes);

// v1.0.5 — Validate the session against the current password hash.
// If the user changes their password, all old sessions are invalidated automatically.
// Cached for 60s per session to avoid hitting the DB on every request.
const { queryOne: _qo } = require('./db/connection');
app.use(async (req, res, next) => {
  // Belt-and-braces: never run the redirect-on-mismatch on auth paths themselves.
  if (req.path.startsWith('/auth/')) return next();
  if (!req.session.user || !req.session.user.pw_fp) return next();
  const last = req.session._pwCheckedAt || 0;
  if (Date.now() - last < 60 * 1000) return next();
  try {
    const u = await _qo("SELECT password_hash, status FROM users WHERE id = ?", [req.session.user.id]);
    if (!u || u.status !== 'active' || !u.password_hash || u.password_hash.slice(-12) !== req.session.user.pw_fp) {
      return req.session.destroy(() => res.redirect('/auth/login'));
    }
    req.session._pwCheckedAt = Date.now();
  } catch (_) { /* DB hiccup — let the request through, re-check next time */ }
  next();
});

app.use((req, res, next) => {
  const publicPaths = ['/auth/login', '/auth/logout', '/'];
  if (!req.session.user && !publicPaths.includes(req.path)) {
    req.flash('error', 'Please log in to access this page.');
    return res.redirect('/auth/login');
  }
  next();
});

app.get('/', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  res.redirect('/auth/login');
});

const csrfProtection = csrf();

app.use((req, res, next) => {
  csrfProtection(req, res, (err) => {
    if (err && err.code === 'EBADCSRFTOKEN') {
      req.flash('error', 'Invalid form submission. Please try again.');
      return res.redirect('back');
    }
    if (!err) res.locals.csrfToken = req.csrfToken ? req.csrfToken() : '';
    next(err && err.code !== 'EBADCSRFTOKEN' ? err : undefined);
  });
});

app.use((req, res, next) => {
  if (req.session.user) {
    const cached = req.session._waTpl;
    const cacheAge = req.session._waTplAt ? (Date.now() - req.session._waTplAt) : Infinity;
    if (cached !== undefined && cacheAge < 5 * 60 * 1000) {
      res.locals.waTemplateBody = cached || null;
      return next();
    }
    const { queryOne } = require('./db/connection');
    queryOne(
      'SELECT body FROM whatsapp_templates WHERE user_id = ? AND is_active = true LIMIT 1',
      [req.session.user.id]
    ).then(activeTpl => {
      const body = activeTpl ? activeTpl.body : null;
      req.session._waTpl = body;
      req.session._waTplAt = Date.now();
      res.locals.waTemplateBody = body;
      next();
    }).catch(() => {
      res.locals.waTemplateBody = null;
      next();
    });
  } else {
    next();
  }
});

app.use('/dashboard', dashboardRoutes);
app.use('/leads', leadsRoutes);
app.use('/projects', projectsRoutes);
app.use('/users', usersRoutes);
app.use('/reports', reportsRoutes);
app.use('/custom-fields', customFieldsRoutes);
app.use('/statuses', statusesRoutes);
app.use('/sources', sourcesRoutes);
app.use('/profile', profileRoutes);
app.use('/wa-templates', waTemplatesRoutes);
app.use('/integrations', integrationsRoutes);
app.use('/push', pushRoutes);
app.use('/leaderboard', leaderboardRoutes);
app.use('/admin/system', adminToolsRoutes);
app.use('/admin/facebook', facebookRoutes);
app.use('/admin/capi', capiRoutes);

app.use((req, res) => {
  res.status(404).render('error', { title: 'Page Not Found', message: 'The page you requested does not exist.', code: 404 });
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).render('error', { title: 'Server Error', message: 'Something went wrong. Please try again.', code: 500 });
});

module.exports = app;
