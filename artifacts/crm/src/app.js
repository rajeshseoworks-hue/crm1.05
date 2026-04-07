const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const methodOverride = require('method-override');
const path = require('path');
const csrf = require('csurf');
const ejs = require('ejs');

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

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Custom render that wraps content in layout (skip for auth views)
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

app.use(express.static(path.join(__dirname, '..', 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use('/api/webhook', webhooksRoutes);
app.use(methodOverride('_method'));

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret && process.env.NODE_ENV === 'production') {
  console.error('FATAL: SESSION_SECRET environment variable is required in production. Exiting.');
  process.exit(1);
} else if (!sessionSecret) {
  console.warn('WARNING: SESSION_SECRET is not set. Using insecure fallback. Set SESSION_SECRET before going to production!');
}

app.set('trust proxy', 1);
app.use(session({
  secret: sessionSecret || 'fallback-secret-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 8 * 60 * 60 * 1000,
    sameSite: 'lax'
  }
}));

app.use(flash());

app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  next();
});

app.use('/auth', authRoutes);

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

app.use(async (req, res, next) => {
  if (req.session.user) {
    try {
      const { queryOne } = require('./db/connection');
      const activeTpl = await queryOne(
        'SELECT body FROM whatsapp_templates WHERE user_id = ? AND is_active = true LIMIT 1',
        [req.session.user.id]
      );
      res.locals.waTemplateBody = activeTpl ? activeTpl.body : null;
    } catch (e) {
      res.locals.waTemplateBody = null;
    }
  }
  next();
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

app.use((req, res) => {
  res.status(404).render('error', { title: 'Page Not Found', message: 'The page you requested does not exist.', code: 404 });
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).render('error', { title: 'Server Error', message: 'Something went wrong. Please try again.', code: 500 });
});

module.exports = app;
