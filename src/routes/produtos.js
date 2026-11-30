'use strict';

const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { flash, parseInteger, parseNumber, toObjectId, escapeRegex } = require('../utils');

const router = express.Router();

router.use(requireAuth);

function limiteEstoqueBaixo() {
  return Number(process.env.ESTOQUE_BAIXO) || 5;
}

function dadosDoFormulario(body) {
  return {
    nome: String(body.nome || '').trim(),
    codigo: String(body.codigo || '').trim(),
    categoria: String(body.categoria || '').trim(),
    descricao: String(body.descricao || '').trim(),
    preco: parseNumber(body.preco),
    quantidade: parseInteger(body.quantidade),
    ativo: ['on', 'true', '1'].includes(String(body.ativo)),
  };
}

function validar(dados) {
  const erros = [];

  if (!dados.nome) erros.push('Informe o nome do produto.');
  if (!Number.isFinite(dados.preco) || dados.preco < 0) {
    erros.push('Informe um preço válido (maior ou igual a zero).');
  }
  if (!Number.isInteger(dados.quantidade) || dados.quantidade < 0) {
    erros.push('Informe uma quantidade válida (número inteiro maior ou igual a zero).');
  }
  if (dados.ativo && dados.quantidade <= limiteEstoqueBaixo()) {
    erros.push(
      `Produtos com estoque igual ou menor que ${limiteEstoqueBaixo()} não podem ficar ativos.`
    );
  }

  return erros;
}

router.get('/', async (req, res, next) => {
  try {
    const busca = String(req.query.q || '').trim();
    const filtro = busca
      ? {
          $or: [
            { nome: { $regex: escapeRegex(busca), $options: 'i' } },
            { categoria: { $regex: escapeRegex(busca), $options: 'i' } },
            { codigo: { $regex: escapeRegex(busca), $options: 'i' } },
          ],
        }
      : {};

    const produtos = await getDb()
      .collection('produtos')
      .find(filtro)
      .sort({ nome: 1 })
      .toArray();

    res.render('produtos/index', {
      titulo: 'Produtos',
      produtos,
      busca,
      limiteEstoqueBaixo: Number(process.env.ESTOQUE_BAIXO) || 5,
    });
  } catch (erro) {
    next(erro);
  }
});

router.get('/novo', (req, res) => {
  res.render('produtos/form', {
    titulo: 'Novo produto',
    produto: { preco: 0, quantidade: 0, ativo: false },
    limiteEstoqueBaixo: limiteEstoqueBaixo(),
    erros: [],
  });
});

router.post('/', async (req, res, next) => {
  try {
    const dados = dadosDoFormulario(req.body);
    const erros = validar(dados);

    if (erros.length) {
      return res.status(400).render('produtos/form', {
        titulo: 'Novo produto',
        produto: dados,
        limiteEstoqueBaixo: limiteEstoqueBaixo(),
        erros,
      });
    }

    const agora = new Date();
    await getDb().collection('produtos').insertOne({
      ...dados,
      criadoEm: agora,
      atualizadoEm: agora,
    });

    flash(req, 'success', 'Produto cadastrado com sucesso.');
    return res.redirect('/produtos');
  } catch (erro) {
    next(erro);
  }
});

router.get('/:id/editar', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);
    const produto = id && (await getDb().collection('produtos').findOne({ _id: id }));

    if (!produto) {
      flash(req, 'error', 'Produto não encontrado.');
      return res.redirect('/produtos');
    }

    return res.render('produtos/form', {
      titulo: 'Editar produto',
      produto,
      limiteEstoqueBaixo: limiteEstoqueBaixo(),
      erros: [],
    });
  } catch (erro) {
    next(erro);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);
    const dados = dadosDoFormulario(req.body);
    const erros = validar(dados);

    if (!id) {
      flash(req, 'error', 'Produto inválido.');
      return res.redirect('/produtos');
    }

    if (erros.length) {
      return res.status(400).render('produtos/form', {
        titulo: 'Editar produto',
        produto: { ...dados, _id: id },
        limiteEstoqueBaixo: limiteEstoqueBaixo(),
        erros,
      });
    }

    const resultado = await getDb().collection('produtos').updateOne(
      { _id: id },
      { $set: { ...dados, atualizadoEm: new Date() } }
    );

    if (!resultado.matchedCount) {
      flash(req, 'error', 'Produto não encontrado.');
      return res.redirect('/produtos');
    }

    flash(req, 'success', 'Produto atualizado com sucesso.');
    return res.redirect('/produtos');
  } catch (erro) {
    next(erro);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);

    if (!id) {
      flash(req, 'error', 'Produto inválido.');
      return res.redirect('/produtos');
    }

    const resultado = await getDb().collection('produtos').deleteOne({ _id: id });

    if (!resultado.deletedCount) {
      flash(req, 'error', 'Produto não encontrado.');
    } else {
      flash(req, 'success', 'Produto excluído com sucesso.');
    }

    return res.redirect('/produtos');
  } catch (erro) {
    next(erro);
  }
});

module.exports = router;
