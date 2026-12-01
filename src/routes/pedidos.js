'use strict';

const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { exigirPermissao } = require('../middleware/permissions');
const { toObjectId } = require('../utils');

const router = express.Router();

router.use(requireAuth, exigirPermissao('pedidos'));

router.get('/', async (req, res, next) => {
  try {
    const status = ['Pendente', 'Pago'].includes(String(req.query.status || ''))
      ? String(req.query.status)
      : '';
    const filtro = status ? { status } : {};

    const pedidos = await getDb()
      .collection('pedidos')
      .find(filtro)
      .sort({ criadoEm: -1 })
      .toArray();

    return res.render('pedidos/index', {
      titulo: 'Pedidos',
      pedidos,
      status,
    });
  } catch (erro) {
    next(erro);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);
    const pedido = id && (await getDb().collection('pedidos').findOne({ _id: id }));

    if (!pedido) {
      return res.status(404).render('404', { titulo: 'Pedido não encontrado' });
    }

    return res.render('pedidos/detalhe', {
      titulo: `Pedido ${pedido.numero || pedido._id}`,
      pedido,
    });
  } catch (erro) {
    next(erro);
  }
});

module.exports = router;
