'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db');
const { flash, normalizeEmail } = require('../utils');

const router = express.Router();

router.get('/login', (req, res) => {
  if (req.session.usuario) {
    return res.redirect('/');
  }

  return res.render('login', {
    titulo: 'Entrar',
    email: process.env.ADMIN_EMAIL || 'admin@cafeteria.com',
  });
});

router.post('/login', async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const senha = String(req.body.senha || '');
    const usuario = await getDb().collection('usuarios').findOne({ email });

    const senhaValida =
      usuario &&
      usuario.ativo !== false &&
      usuario.senhaHash &&
      (await bcrypt.compare(senha, usuario.senhaHash));

    if (!senhaValida) {
      flash(req, 'error', 'E-mail ou senha inválidos.');
      return res.redirect('/login');
    }

    req.session.usuario = {
      id: String(usuario._id),
      nome: usuario.nome,
      email: usuario.email,
      perfil: usuario.perfil,
    };

    req.session.save((erro) => {
      if (erro) return next(erro);
      return res.redirect('/');
    });
  } catch (erro) {
    next(erro);
  }
});

router.post('/logout', (req, res, next) => {
  req.session.destroy((erro) => {
    if (erro) return next(erro);
    res.clearCookie('cafeteria.sid');
    return res.redirect('/login');
  });
});

module.exports = router;
