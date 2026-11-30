'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db');
const { requireCliente } = require('../middleware/auth');
const { debitarEstoque, creditarEstoque } = require('../services/estoque');
const { flash, normalizeEmail, parseInteger, toObjectId } = require('../utils');

const router = express.Router();

function clienteLogado(req) {
  return Boolean(req.session && req.session.cliente);
}

function dadosDosItens(body) {
  const itensBrutos = body.itens && typeof body.itens === 'object' ? body.itens : {};

  return Object.values(itensBrutos)
    .filter(
      (item) =>
        item &&
        (String(item.produtoId || '').trim() !== '' ||
          String(item.quantidade || '').trim() !== '')
    )
    .map((item) => ({
      produtoId: String(item.produtoId || '').trim(),
      quantidade: parseInteger(item.quantidade),
    }));
}

async function prepararItens(itensBrutos) {
  if (!itensBrutos.length) {
    throw new Error('Adicione pelo menos um produto ao pedido.');
  }

  const agrupados = new Map();

  for (const item of itensBrutos) {
    const id = toObjectId(item.produtoId);

    if (!id) throw new Error('Selecione um produto válido.');
    if (!Number.isInteger(item.quantidade) || item.quantidade <= 0) {
      throw new Error('A quantidade de cada item deve ser um número inteiro maior que zero.');
    }

    const atual = agrupados.get(id.toString()) || { produtoId: id, quantidade: 0 };
    atual.quantidade += item.quantidade;
    agrupados.set(id.toString(), atual);
  }

  const produtos = getDb().collection('produtos');
  const itens = [];

  for (const item of agrupados.values()) {
    const produto = await produtos.findOne({ _id: item.produtoId, ativo: { $ne: false } });

    if (!produto) {
      throw new Error('Um dos produtos selecionados não está disponível.');
    }
    if (Number(produto.quantidade) < item.quantidade) {
      throw new Error(`Quantidade indisponível para "${produto.nome}".`);
    }

    const precoUnitario = Number(produto.preco) || 0;

    itens.push({
      produtoId: item.produtoId,
      nome: produto.nome,
      quantidade: item.quantidade,
      precoUnitario,
      subtotal: precoUnitario * item.quantidade,
    });
  }

  return itens;
}

function gerarNumeroPedido() {
  const agora = new Date();
  const data = [
    agora.getFullYear(),
    String(agora.getMonth() + 1).padStart(2, '0'),
    String(agora.getDate()).padStart(2, '0'),
  ].join('');
  const sequencia = Math.floor(Math.random() * 10000)
    .toString()
    .padStart(4, '0');

  return `P-${data}-${sequencia}`;
}

function gerarNumeroVenda() {
  const agora = new Date();
  const data = [
    agora.getFullYear(),
    String(agora.getMonth() + 1).padStart(2, '0'),
    String(agora.getDate()).padStart(2, '0'),
  ].join('');
  const sequencia = Math.floor(Math.random() * 10000)
    .toString()
    .padStart(4, '0');

  return `V-CLI-${data}-${sequencia}`;
}

router.get('/login', (req, res) => {
  if (clienteLogado(req)) {
    return res.redirect('/cliente');
  }

  return res.render('cliente/login', {
    titulo: 'Área do cliente',
    email: process.env.CLIENTE_EMAIL || 'cliente@cantina.com',
    senhaDemo: process.env.CLIENTE_SENHA || 'cliente123',
  });
});

router.post('/login', async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const senha = String(req.body.senha || '');
    const cliente = await getDb().collection('clientes').findOne({ email });

    const senhaValida =
      cliente &&
      cliente.ativo !== false &&
      cliente.senhaHash &&
      (await bcrypt.compare(senha, cliente.senhaHash));

    if (!senhaValida) {
      flash(req, 'error', 'E-mail ou senha inválidos.');
      return res.redirect('/cliente/login');
    }

    req.session.cliente = {
      id: String(cliente._id),
      nome: cliente.nome,
      email: cliente.email,
    };

    req.session.save((erro) => {
      if (erro) return next(erro);
      return res.redirect('/cliente');
    });
  } catch (erro) {
    next(erro);
  }
});

router.post('/logout', (req, res, next) => {
  req.session.destroy((erro) => {
    if (erro) return next(erro);
    res.clearCookie('cafeteria.sid');
    return res.redirect('/cliente/login');
  });
});

router.use(requireCliente);

router.get('/', async (req, res, next) => {
  try {
    const produtos = await getDb()
      .collection('produtos')
      .find({ ativo: { $ne: false } })
      .sort({ nome: 1 })
      .toArray();

    return res.render('cliente/index', {
      titulo: 'Produtos',
      produtos: produtos.map((produto) => ({
        id: String(produto._id),
        nome: produto.nome,
        descricao: produto.descricao || '',
        preco: Number(produto.preco) || 0,
        quantidade: produto.quantidade,
      })),
    });
  } catch (erro) {
    next(erro);
  }
});

router.post('/pedidos', async (req, res, next) => {
  try {
    const itens = await prepararItens(dadosDosItens(req.body));
    const subtotal = itens.reduce((soma, item) => soma + item.subtotal, 0);
    const agora = new Date();

    await getDb().collection('pedidos').insertOne({
      numero: gerarNumeroPedido(),
      clienteId: toObjectId(req.session.cliente.id),
      clienteNome: req.session.cliente.nome,
      itens,
      subtotal,
      total: subtotal,
      status: 'Pendente',
      criadoEm: agora,
      atualizadoEm: agora,
    });

    flash(req, 'success', 'Pedido realizado! Pague em "Meus pedidos" para concluir.');
    return res.redirect('/cliente/pedidos');
  } catch (erro) {
    flash(req, 'error', erro.message);
    return res.redirect('/cliente');
  }
});

router.get('/pedidos', async (req, res, next) => {
  try {
    const pedidos = await getDb()
      .collection('pedidos')
      .find({ clienteId: toObjectId(req.session.cliente.id) })
      .sort({ criadoEm: -1 })
      .toArray();

    return res.render('cliente/pedidos', {
      titulo: 'Meus pedidos',
      pedidos,
    });
  } catch (erro) {
    next(erro);
  }
});

router.post('/pedidos/:id/pagar', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);
    const pedidos = getDb().collection('pedidos');
    const pedido =
      id &&
      (await pedidos.findOne({
        _id: id,
        clienteId: toObjectId(req.session.cliente.id),
      }));

    if (!pedido) {
      flash(req, 'error', 'Pedido não encontrado.');
      return res.redirect('/cliente/pedidos');
    }

    if (pedido.status === 'Pago') {
      flash(req, 'error', 'Este pedido já foi pago.');
      return res.redirect('/cliente/pedidos');
    }

    const itensVenda = (pedido.itens || [])
      .map((item) => ({
        produtoId: toObjectId(String(item.produtoId)),
        nome: item.nome,
        quantidade: Number(item.quantidade) || 0,
        precoUnitario: Number(item.precoUnitario) || 0,
        subtotal: Number(item.subtotal) || 0,
      }))
      .filter((item) => item.produtoId && item.quantidade > 0);

    if (!itensVenda.length) {
      flash(req, 'error', 'Não foi possível pagar: itens do pedido inválidos.');
      return res.redirect('/cliente/pedidos');
    }

    const itensParaDebitar = itensVenda.map((item) => ({
      produtoId: item.produtoId,
      nome: item.nome,
      quantidade: item.quantidade,
    }));

    await debitarEstoque(itensParaDebitar);

    let venda;
    const total = itensVenda.reduce((soma, item) => soma + item.subtotal, 0);

    try {
      venda = await getDb().collection('vendas').insertOne({
        numero: gerarNumeroVenda(),
        cliente: pedido.clienteNome,
        formaPagamento: 'Demo (simulado)',
        observacao: `Pedido ${pedido.numero}`,
        itens: itensVenda,
        subtotal: total,
        desconto: 0,
        total,
        criadoEm: new Date(),
        usuarioId: null,
        usuarioNome: pedido.clienteNome,
        pedidoId: pedido._id,
        origem: 'cliente',
      });
    } catch (erro) {
      await creditarEstoque(itensParaDebitar);
      throw erro;
    }

    await pedidos.updateOne(
      { _id: id },
      {
        $set: {
          status: 'Pago',
          pagoEm: new Date(),
          vendaId: venda.insertedId,
          atualizadoEm: new Date(),
        },
      }
    );

    flash(req, 'success', 'Pagamento registrado (simulação). Pedido concluído!');
    return res.redirect('/cliente/pedidos');
  } catch (erro) {
    flash(req, 'error', erro.message);
    return res.redirect('/cliente/pedidos');
  }
});

module.exports = router;
