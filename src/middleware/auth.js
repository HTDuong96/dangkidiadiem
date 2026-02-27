function requireAuth(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated()) {
    return next();
  }

  return res.redirect('/');
}

function requireAdmin(req, res, next) {
  if (!(req.isAuthenticated && req.isAuthenticated())) {
    return res.redirect('/');
  }

  const allowedAdmins = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  if (!allowedAdmins.includes(req.user.email.toLowerCase())) {
    return res.status(403).render('message', {
      title: 'Không có quyền',
      message: 'Tài khoản này không có quyền quản trị.',
      user: req.user,
    });
  }

  return next();
}

module.exports = {
  requireAuth,
  requireAdmin,
};
