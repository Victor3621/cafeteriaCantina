'use strict';

const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { escapeRegex, flash, toObjectId } = require('../utils');

const router = express.Router();

router.use(requireAuth, requireAdmin);

function dadosDoFormulario(body) {
  return {
    nome: String(body.nome || '').trim(),
    local: String(body.local || '').trim(),
    descricao: String(body.descricao || '').trim(),
    ativo: ['on', 'true', '1'].includes(String(body.ativo)),
  };
}

function validar(dados) {
  const erros = [];

  if (!dados.nome) erros.push('Informe o nome da unidade.');

  return erros;
}

router.get('/', async (req, res, next) => {
  try {
    const busca = String(req.query.q || '').trim();
    const filtro = busca
      ? {
          $or: [
            { nome: { $regex: escapeRegex(busca), $options: 'i' } },
            { local: { $regex: escapeRegex(busca), $options: 'i' } },
          ],
        }
      : {};

    const db = getDb();
    const [unidades, contagens] = await Promise.all([
      db.collection('unidades').find(filtro).sort({ nome: 1 }).toArray(),
      db
        .collection('patrimonio')
        .aggregate([{ $group: { _id: '$unidadeId', total: { $sum: 1 } } }])
        .toArray(),
    ]);

    const bensPorUnidade = {};
    contagens.forEach(function(item) {
      bensPorUnidade[String(item._id)] = item.total;
    });

    res.render('unidades/index', {
      titulo: 'Unidades',
      unidades,
      bensPorUnidade,
      busca,
    });
  } catch (erro) {
    next(erro);
  }
});

router.get('/novo', (req, res) => {
  res.render('unidades/form', {
    titulo: 'Nova unidade',
    unidade: { ativo: true },
    erros: [],
  });
});

router.post('/', async (req, res, next) => {
  try {
    const dados = dadosDoFormulario(req.body);
    const erros = validar(dados);

    if (erros.length) {
      return res.status(400).render('unidades/form', {
        titulo: 'Nova unidade',
        unidade: dados,
        erros,
      });
    }

    const agora = new Date();
    await getDb().collection('unidades').insertOne({
      ...dados,
      criadoEm: agora,
      atualizadoEm: agora,
    });

    flash(req, 'success', 'Unidade cadastrada com sucesso.');
    return res.redirect('/unidades');
  } catch (erro) {
    next(erro);
  }
});

router.get('/:id/editar', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);
    const unidade = id && (await getDb().collection('unidades').findOne({ _id: id }));

    if (!unidade) {
      flash(req, 'error', 'Unidade não encontrada.');
      return res.redirect('/unidades');
    }

    return res.render('unidades/form', {
      titulo: 'Editar unidade',
      unidade,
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
      flash(req, 'error', 'Unidade inválida.');
      return res.redirect('/unidades');
    }

    if (erros.length) {
      return res.status(400).render('unidades/form', {
        titulo: 'Editar unidade',
        unidade: { ...dados, _id: id },
        erros,
      });
    }

    const resultado = await getDb().collection('unidades').updateOne(
      { _id: id },
      { $set: { ...dados, atualizadoEm: new Date() } }
    );

    if (!resultado.matchedCount) {
      flash(req, 'error', 'Unidade não encontrada.');
      return res.redirect('/unidades');
    }

    flash(req, 'success', 'Unidade atualizada com sucesso.');
    return res.redirect('/unidades');
  } catch (erro) {
    next(erro);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);

    if (!id) {
      flash(req, 'error', 'Unidade inválida.');
      return res.redirect('/unidades');
    }

    const db = getDb();
    const totalBens = await db.collection('patrimonio').countDocuments({ unidadeId: id });

    if (totalBens) {
      flash(
        req,
        'error',
        `Não é possível excluir a unidade: existem ${totalBens} bem(ns) vinculado(s) a ela.`
      );
      return res.redirect('/unidades');
    }

    const resultado = await db.collection('unidades').deleteOne({ _id: id });

    if (!resultado.deletedCount) {
      flash(req, 'error', 'Unidade não encontrada.');
    } else {
      flash(req, 'success', 'Unidade excluída com sucesso.');
    }

    return res.redirect('/unidades');
  } catch (erro) {
    next(erro);
  }
});

module.exports = router;
