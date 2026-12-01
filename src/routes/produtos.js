'use strict';

const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { exigirPermissao } = require('../middleware/permissions');
const { flash, parseInteger, parseNumber, toObjectId, escapeRegex } = require('../utils');

const router = express.Router();

router.use(requireAuth, exigirPermissao('produtos'));

function limiteEstoqueBaixo() {
  return Number(process.env.ESTOQUE_BAIXO) || 5;
}

async function carregarCategorias(categoriaAtual) {
  const categorias = await getDb()
    .collection('categorias')
    .find({})
    .sort({ nome: 1 })
    .toArray();

  const nomes = categorias.map(function (categoria) {
    return categoria.nome;
  });

  // Produtos antigos podem ter categorias criadas como texto livre.
  if (categoriaAtual && !nomes.includes(categoriaAtual)) {
    nomes.push(categoriaAtual);
    nomes.sort(function (a, b) {
      return a.localeCompare(b, 'pt-BR');
    });
  }

  return nomes;
}

async function categoriaExiste(nome) {
  if (!nome) return false;

  const categoria = await getDb()
    .collection('categorias')
    .findOne({ nome: { $regex: `^${escapeRegex(nome)}$`, $options: 'i' } });

  return Boolean(categoria);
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
  if (!dados.categoria) erros.push('Selecione uma categoria.');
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

router.get('/novo', exigirPermissao('produtos', 'criar'), async (req, res, next) => {
  try {
    res.render('produtos/form', {
      titulo: 'Novo produto',
      produto: { preco: 0, quantidade: 0, ativo: false },
      categorias: await carregarCategorias(),
      limiteEstoqueBaixo: limiteEstoqueBaixo(),
      erros: [],
    });
  } catch (erro) {
    next(erro);
  }
});

router.post('/', exigirPermissao('produtos', 'criar'), async (req, res, next) => {
  try {
    const dados = dadosDoFormulario(req.body);
    const erros = validar(dados);

    if (!erros.length && !(await categoriaExiste(dados.categoria))) {
      erros.push('Selecione uma categoria válida.');
    }

    if (erros.length) {
      return res.status(400).render('produtos/form', {
        titulo: 'Novo produto',
        produto: dados,
        categorias: await carregarCategorias(dados.categoria),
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

router.get('/:id/editar', exigirPermissao('produtos', 'editar'), async (req, res, next) => {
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
      categorias: await carregarCategorias(produto.categoria),
      limiteEstoqueBaixo: limiteEstoqueBaixo(),
      erros: [],
    });
  } catch (erro) {
    next(erro);
  }
});

router.put('/:id', exigirPermissao('produtos', 'editar'), async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);
    const dados = dadosDoFormulario(req.body);
    const erros = validar(dados);

    if (!id) {
      flash(req, 'error', 'Produto inválido.');
      return res.redirect('/produtos');
    }

    if (!erros.length && !(await categoriaExiste(dados.categoria))) {
      erros.push('Selecione uma categoria válida.');
    }

    if (erros.length) {
      return res.status(400).render('produtos/form', {
        titulo: 'Editar produto',
        produto: { ...dados, _id: id },
        categorias: await carregarCategorias(dados.categoria),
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

router.delete('/:id', exigirPermissao('produtos', 'excluir'), async (req, res, next) => {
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
