'use strict';

const { flash } = require('../utils');

// Módulos do sistema e o nível de acesso de cada perfil.
// 'ver'       = apenas consultar
// 'criar'     = consultar e criar
// 'gerenciar' = consultar, criar e editar
// 'total'     = consultar, criar, editar e excluir
const NIVEIS = {
  ver: ['ver'],
  criar: ['ver', 'criar'],
  gerenciar: ['ver', 'criar', 'editar'],
  total: ['ver', 'criar', 'editar', 'excluir'],
};

const ACESSOS = {
  admin: {
    painel: 'total',
    produtos: 'total',
    categorias: 'total',
    vendas: 'total',
    pedidos: 'total',
    unidades: 'total',
    patrimonio: 'total',
    usuarios: 'total',
  },
  financeiro: {
    painel: 'total',
    produtos: 'total',
    categorias: 'total',
    vendas: 'total',
  },
  balcao: {
    painel: 'ver',
    produtos: 'gerenciar',
    categorias: 'criar',
    vendas: 'criar',
  },
};

const PERFIS = [
  {
    valor: 'financeiro',
    rotulo: 'Financeiro',
    descricao: 'Acesso completo ao estoque e às vendas.',
  },
  {
    valor: 'balcao',
    rotulo: 'Balcão',
    descricao: 'Realiza vendas, consulta o estoque e cadastra produtos.',
  },
];

const ROTULOS = {
  admin: 'Administrador',
  financeiro: 'Financeiro',
  balcao: 'Balcão',
};

function normalizarPerfil(perfil) {
  if (perfil === 'admin') return 'admin';
  if (perfil === 'financeiro') return 'financeiro';
  // Contas antigas de "funcionário" passam a operar como balcão.
  return 'balcao';
}

function rotuloPerfil(perfil) {
  return ROTULOS[normalizarPerfil(perfil)] || 'Balcão';
}

function pode(usuario, modulo, acao = 'ver') {
  if (!usuario) return false;

  const nivel = ACESSOS[normalizarPerfil(usuario.perfil)]?.[modulo];

  if (!nivel) return false;

  return (NIVEIS[nivel] || []).includes(acao);
}

function exigirPermissao(modulo, acao = 'ver') {
  return function (req, res, next) {
    if (pode(req.session && req.session.usuario, modulo, acao)) {
      return next();
    }

    if (req.session && req.session.usuario) {
      flash(req, 'error', 'Você não tem permissão para acessar essa área.');
      return res.redirect('/');
    }

    return res.redirect('/login');
  };
}

module.exports = {
  ACESSOS,
  PERFIS,
  normalizarPerfil,
  rotuloPerfil,
  pode,
  exigirPermissao,
};
