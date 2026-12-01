'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db');
const { adminAtivo, liberarAdmin, registrarAdmin } = require('../middleware/adminSession');
const { normalizarPerfil } = require('../middleware/permissions');
const { flash, normalizeEmail } = require('../utils');

const router = express.Router();

function sessaoEhAdminLogado(sessao) {
  return Boolean(sessao && sessao.usuario && sessao.usuario.perfil === 'admin');
}

router.get('/login', (req, res) => {
  if (req.session.usuario) {
    return res.redirect('/');
  }

  return res.render('login', {
    titulo: 'Entrar',
    email: process.env.ADMIN_EMAIL || 'admin@cafeteria.com',
    clienteEmail: process.env.CLIENTE_EMAIL || 'cliente@cantina.com',
    clienteSenha: process.env.CLIENTE_SENHA || 'cliente123',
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

    if (usuario.perfil === 'admin' && (await adminAtivo(req.sessionStore))) {
      flash(
        req,
        'error',
        'Já existe um administrador logado no sistema. Faça logout da outra sessão para entrar.'
      );
      return res.redirect('/login');
    }

    req.session.usuario = {
      id: String(usuario._id),
      nome: usuario.nome,
      email: usuario.email,
      perfil: normalizarPerfil(usuario.perfil),
    };

    req.session.save((erro) => {
      if (erro) return next(erro);
      if (usuario.perfil === 'admin') registrarAdmin(req.sessionID);
      return res.redirect('/');
    });
  } catch (erro) {
    next(erro);
  }
});

router.post('/logout', (req, res, next) => {
  const eraAdmin = sessaoEhAdminLogado(req.session);
  const idSessao = req.sessionID;

  req.session.destroy((erro) => {
    if (erro) return next(erro);
    if (eraAdmin) liberarAdmin(idSessao);
    res.clearCookie('cafeteria.sid');
    return res.redirect('/login');
  });
});

module.exports = router;
