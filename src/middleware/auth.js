'use strict';

const { flash } = require('../utils');

function requireAuth(req, res, next) {
  if (req.session && req.session.usuario) {
    return next();
  }
  return res.redirect('/login');
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.usuario && req.session.usuario.perfil === 'admin') {
    return next();
  }

  flash(req, 'error', 'Você não tem permissão para acessar essa área.');
  return res.redirect('/');
}

module.exports = { requireAuth, requireAdmin };
