'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db');
const { requireAdmin, requireAuth } = require('../middleware/auth');
const { PERFIS, normalizarPerfil } = require('../middleware/permissions');
const { flash, normalizeEmail, toObjectId } = require('../utils');

const router = express.Router();

router.use(requireAuth, requireAdmin);

function dadosDoFormulario(body) {
  return {
    nome: String(body.nome || '').trim(),
    email: normalizeEmail(body.email),
    senha: String(body.senha || ''),
    perfil: body.perfil === 'financeiro' ? 'financeiro' : 'balcao',
    ativo: ['on', 'true', '1'].includes(String(body.ativo)),
  };
}

function validar(dados, { senhaObrigatoria }) {
  const erros = [];

  if (!dados.nome) erros.push('Informe o nome do usuário.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email)) {
    erros.push('Informe um e-mail válido.');
  }
  if (senhaObrigatoria && !dados.senha) {
    erros.push('Informe a senha.');
  }
  if (dados.senha && dados.senha.length < 6) {
    erros.push('A senha deve ter pelo menos 6 caracteres.');
  }

  return erros;
}

router.get('/', async (req, res, next) => {
  try {
    const usuarios = await getDb()
      .collection('usuarios')
      .find({})
      .sort({ nome: 1 })
      .toArray();

    res.render('usuarios/index', { titulo: 'Usuários', usuarios });
  } catch (erro) {
    next(erro);
  }
});

router.get('/novo', (req, res) => {
  res.render('usuarios/form', {
    titulo: 'Novo usuário',
    usuario: { perfil: 'balcao', ativo: true },
    perfis: PERFIS,
    erros: [],
  });
});

router.post('/', async (req, res, next) => {
  try {
    const dados = dadosDoFormulario(req.body);
    const erros = validar(dados, { senhaObrigatoria: true });

    if (!erros.length) {
      const usuarios = getDb().collection('usuarios');
      if (await usuarios.findOne({ email: dados.email })) {
        erros.push('Já existe um usuário com esse e-mail.');
      }
    }

    if (erros.length) {
      return res.status(400).render('usuarios/form', {
        titulo: 'Novo usuário',
        usuario: dados,
        perfis: PERFIS,
        erros,
      });
    }

    const agora = new Date();
    await getDb().collection('usuarios').insertOne({
      nome: dados.nome,
      email: dados.email,
      senhaHash: await bcrypt.hash(dados.senha, 10),
      perfil: dados.perfil,
      ativo: dados.ativo,
      criadoEm: agora,
      atualizadoEm: agora,
    });

    flash(req, 'success', 'Usuário cadastrado com sucesso.');
    return res.redirect('/usuarios');
  } catch (erro) {
    next(erro);
  }
});

router.get('/:id/editar', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);
    const usuario = id && (await getDb().collection('usuarios').findOne({ _id: id }));

    if (!usuario) {
      flash(req, 'error', 'Usuário não encontrado.');
      return res.redirect('/usuarios');
    }

    if (usuario.perfil === 'admin') {
      flash(req, 'error', 'Usuários administradores não podem ser editados.');
      return res.redirect('/usuarios');
    }

    res.render('usuarios/form', {
      titulo: 'Editar usuário',
      usuario: { ...usuario, perfil: normalizarPerfil(usuario.perfil) },
      perfis: PERFIS,
      erros: [],
    });
  } catch (erro) {
    next(erro);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);

    if (!id) {
      flash(req, 'error', 'Usuário inválido.');
      return res.redirect('/usuarios');
    }

    const alvo = await getDb().collection('usuarios').findOne({ _id: id });

    if (!alvo) {
      flash(req, 'error', 'Usuário não encontrado.');
      return res.redirect('/usuarios');
    }

    if (alvo.perfil === 'admin') {
      flash(req, 'error', 'Usuários administradores não podem ser editados.');
      return res.redirect('/usuarios');
    }

    const dados = dadosDoFormulario(req.body);
    const erros = validar(dados, { senhaObrigatoria: false });

    if (!erros.length) {
      const existente = await getDb()
        .collection('usuarios')
        .findOne({ email: dados.email, _id: { $ne: id } });

      if (existente) erros.push('Já existe um usuário com esse e-mail.');
    }

    if (erros.length) {
      return res.status(400).render('usuarios/form', {
        titulo: 'Editar usuário',
        usuario: { ...dados, _id: id },
        perfis: PERFIS,
        erros,
      });
    }

    const conjunto = {
      nome: dados.nome,
      email: dados.email,
      perfil: dados.perfil,
      ativo: dados.ativo,
      atualizadoEm: new Date(),
    };

    if (dados.senha) {
      conjunto.senhaHash = await bcrypt.hash(dados.senha, 10);
    }

    await getDb().collection('usuarios').updateOne({ _id: id }, { $set: conjunto });

    if (String(id) === req.session.usuario.id) {
      req.session.usuario.nome = dados.nome;
      req.session.usuario.email = dados.email;
      req.session.usuario.perfil = dados.perfil;
    }

    flash(req, 'success', 'Usuário atualizado com sucesso.');
    return res.redirect('/usuarios');
  } catch (erro) {
    next(erro);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);

    if (!id) {
      flash(req, 'error', 'Usuário inválido.');
      return res.redirect('/usuarios');
    }

    const usuarios = getDb().collection('usuarios');
    const alvo = await usuarios.findOne({ _id: id });

    if (!alvo) {
      flash(req, 'error', 'Usuário não encontrado.');
      return res.redirect('/usuarios');
    }

    if (alvo.perfil === 'admin') {
      flash(req, 'error', 'Usuários administradores não podem ser excluídos.');
      return res.redirect('/usuarios');
    }

    if (String(id) === req.session.usuario.id) {
      flash(req, 'error', 'Você não pode excluir o usuário logado.');
      return res.redirect('/usuarios');
    }

    await usuarios.deleteOne({ _id: id });
    flash(req, 'success', 'Usuário excluído com sucesso.');
    return res.redirect('/usuarios');
  } catch (erro) {
    next(erro);
  }
});

module.exports = router;
