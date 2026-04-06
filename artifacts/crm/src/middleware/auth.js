function requireAuth(req, res, next) {
  if (!req.session.user) {
    req.flash('error', 'Please log in to access this page.');
    return res.redirect('/auth/login');
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.user) {
    req.flash('error', 'Please log in to access this page.');
    return res.redirect('/auth/login');
  }
  if (req.session.user.role !== 'admin') {
    req.flash('error', 'Access denied. Admin only.');
    return res.redirect('/auth/login');
  }
  next();
}

function requireManagerOrAdmin(req, res, next) {
  if (!req.session.user) {
    req.flash('error', 'Please log in to access this page.');
    return res.redirect('/auth/login');
  }
  if (!['admin', 'manager'].includes(req.session.user.role)) {
    req.flash('error', 'Access denied. Managers and admins only.');
    return res.redirect('/auth/login');
  }
  next();
}

function requireManager(req, res, next) {
  if (!req.session.user) {
    req.flash('error', 'Please log in to access this page.');
    return res.redirect('/auth/login');
  }
  if (req.session.user.role !== 'manager') {
    req.flash('error', 'Access denied. Managers only.');
    return res.redirect('/auth/login');
  }
  next();
}

function requireStaff(req, res, next) {
  if (!req.session.user) {
    req.flash('error', 'Please log in to access this page.');
    return res.redirect('/auth/login');
  }
  if (req.session.user.role !== 'staff') {
    req.flash('error', 'Access denied. Staff only.');
    return res.redirect('/auth/login');
  }
  next();
}

module.exports = { requireAuth, requireAdmin, requireManager, requireManagerOrAdmin, requireStaff };
