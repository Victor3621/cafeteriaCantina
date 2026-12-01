'use strict';

const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { exigirPermissao } = require('../middleware/permissions');
const { escapeRegex, flash, toObjectId } = require('../utils');

const router = express.Router();

router.use(requireAuth, exigirPermissao('categorias'));

function dadosDoFormulario(body) {
  return {
    nome: String(body.nome || '').trim(),
    descricao: String(body.descricao || '').trim(),
  };
}

function validar(dados) {
  const erros = [];

  if (!dados.nome) erros.push('Informe o nome da categoria.');
  if (dados.nome.length > 60) erros.push('O nome da categoria deve ter no máximo 60 caracteres.');

  return erros;
}

async function categoriaExistente(nome, idIgnorado) {
  const filtro = { nome: { $regex: `^${escapeRegex(nome)}$`, $options: 'i' } };

  if (idIgnorado) filtro._id = { $ne: idIgnorado };

  return getDb().collection('categorias').findOne(filtro);
}

async function carregarCategorias() {
  const db = getDb();
  const [categorias, contagens] = await Promise.all([
    db.collection('categorias').find({}).sort({ nome: 1 }).toArray(),
    db
      .collection('produtos')
      .aggregate([{ $group: { _id: '$categoria', total: { $sum: 1 } } }])
      .toArray(),
  ]);

  const produtosPorCategoria = {};
  contagens.forEach(function (item) {
    if (item._id) produtosPorCategoria[String(item._id)] = item.total;
  });

  return { categorias, produtosPorCategoria };
}

router.get('/', async (req, res, next) => {
  try {
    const { categorias, produtosPorCategoria } = await carregarCategorias();

    res.render('categorias/index', {
      titulo: 'Categorias',
      categorias,
      produtosPorCategoria,
      categoria: {},
      erros: [],
    });
  } catch (erro) {
    next(erro);
  }
});

router.post('/', exigirPermissao('categorias', 'criar'), async (req, res, next) => {
  try {
    const dados = dadosDoFormulario(req.body);
    const erros = validar(dados);

    if (!erros.length && (await categoriaExistente(dados.nome))) {
      erros.push('Já existe uma categoria com esse nome.');
    }

    if (erros.length) {
      const { categorias, produtosPorCategoria } = await carregarCategorias();

      return res.status(400).render('categorias/index', {
        titulo: 'Categorias',
        categorias,
        produtosPorCategoria,
        categoria: dados,
        erros,
      });
    }

    const agora = new Date();
    await getDb().collection('categorias').insertOne({
      ...dados,
      criadoEm: agora,
      atualizadoEm: agora,
    });

    flash(req, 'success', 'Categoria cadastrada com sucesso.');
    return res.redirect('/categorias');
  } catch (erro) {
    if (erro && erro.code === 11000) {
      flash(req, 'error', 'Já existe uma categoria com esse nome.');
      return res.redirect('/categorias');
    }
    next(erro);
  }
});

router.get('/:id/editar', exigirPermissao('categorias', 'editar'), async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);
    const categoria = id && (await getDb().collection('categorias').findOne({ _id: id }));

    if (!categoria) {
      flash(req, 'error', 'Categoria não encontrada.');
      return res.redirect('/categorias');
    }

    const { categorias, produtosPorCategoria } = await carregarCategorias();

    return res.render('categorias/index', {
      titulo: 'Categorias',
      categorias,
      produtosPorCategoria,
      categoria,
      erros: [],
    });
  } catch (erro) {
    next(erro);
  }
});

router.put('/:id', exigirPermissao('categorias', 'editar'), async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);

    if (!id) {
      flash(req, 'error', 'Categoria inválida.');
      return res.redirect('/categorias');
    }

    const atual = await getDb().collection('categorias').findOne({ _id: id });

    if (!atual) {
      flash(req, 'error', 'Categoria não encontrada.');
      return res.redirect('/categorias');
    }

    const dados = dadosDoFormulario(req.body);
    const erros = validar(dados);

    if (!erros.length && (await categoriaExistente(dados.nome, id))) {
      erros.push('Já existe uma categoria com esse nome.');
    }

    const { categorias, produtosPorCategoria } = await carregarCategorias();

    if (erros.length) {
      return res.status(400).render('categorias/index', {
        titulo: 'Categorias',
        categorias,
        produtosPorCategoria,
        categoria: { ...dados, _id: id },
        erros,
      });
    }

    await getDb()
      .collection('categorias')
      .updateOne({ _id: id }, { $set: { ...dados, atualizadoEm: new Date() } });

    // Mantém os produtos vinculados com o novo nome da categoria.
    if (dados.nome !== atual.nome) {
      await getDb()
        .collection('produtos')
        .updateMany({ categoria: atual.nome }, { $set: { categoria: dados.nome } });
    }

    flash(req, 'success', 'Categoria atualizada com sucesso.');
    return res.redirect('/categorias');
  } catch (erro) {
    if (erro && erro.code === 11000) {
      flash(req, 'error', 'Já existe uma categoria com esse nome.');
      return res.redirect('/categorias');
    }
    next(erro);
  }
});

router.delete('/:id', exigirPermissao('categorias', 'excluir'), async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);

    if (!id) {
      flash(req, 'error', 'Categoria inválida.');
      return res.redirect('/categorias');
    }

    const db = getDb();
    const categoria = await db.collection('categorias').findOne({ _id: id });

    if (!categoria) {
      flash(req, 'error', 'Categoria não encontrada.');
      return res.redirect('/categorias');
    }

    const totalProdutos = await db
      .collection('produtos')
      .countDocuments({ categoria: categoria.nome });

    if (totalProdutos) {
      flash(
        req,
        'error',
        `Não é possível excluir a categoria: existem ${totalProdutos} produto(s) vinculado(s) a ela.`
      );
      return res.redirect('/categorias');
    }

    await db.collection('categorias').deleteOne({ _id: id });
    flash(req, 'success', 'Categoria excluída com sucesso.');
    return res.redirect('/categorias');
  } catch (erro) {
    next(erro);
  }
});

module.exports = router;
