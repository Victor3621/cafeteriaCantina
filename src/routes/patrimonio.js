'use strict';

const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
  escapeRegex,
  flash,
  parseInteger,
  parseNumber,
  toDateInput,
  toObjectId,
} = require('../utils');

const router = express.Router();

router.use(requireAuth, requireAdmin);

const ESTADOS = ['Novo', 'Bom', 'Regular', 'Defeito'];

function dadosDoFormulario(body) {
  const textoData = String(body.aquisicao || '').trim();
  const aquisicao = textoData ? new Date(`${textoData}T00:00:00`) : null;

  return {
    descricao: String(body.descricao || '').trim(),
    unidadeId: String(body.unidadeId || '').trim(),
    quantidade: parseInteger(body.quantidade),
    estado: String(body.estado || '').trim(),
    valor: parseNumber(body.valor),
    aquisicao,
    aquisicaoInvalida: Boolean(textoData) && (!aquisicao || Number.isNaN(aquisicao.getTime())),
    observacoes: String(body.observacoes || '').trim(),
  };
}

function validar(dados) {
  const erros = [];

  if (!dados.descricao) erros.push('Informe a descrição do bem.');
  if (!toObjectId(dados.unidadeId)) erros.push('Selecione uma unidade.');
  if (!Number.isInteger(dados.quantidade) || dados.quantidade < 0) {
    erros.push('Informe uma quantidade válida (número inteiro maior ou igual a zero).');
  }
  if (!ESTADOS.includes(dados.estado)) erros.push('Selecione um estado válido.');
  if (!Number.isFinite(dados.valor) || dados.valor < 0) {
    erros.push('Informe um valor válido (maior ou igual a zero).');
  }
  if (dados.aquisicaoInvalida) erros.push('Informe uma data de aquisição válida.');

  return erros;
}

async function carregarUnidades() {
  return getDb().collection('unidades').find({}).sort({ nome: 1 }).toArray();
}

function renderFormulario(res, { titulo, patrimonio, unidades, erros, status = 400 }) {
  return res.status(status).render('patrimonio/form', {
    titulo,
    patrimonio: {
      ...patrimonio,
      aquisicao: patrimonio.aquisicao ? toDateInput(patrimonio.aquisicao) : '',
    },
    unidades,
    estados: ESTADOS,
    erros,
  });
}

router.get('/', async (req, res, next) => {
  try {
    const busca = String(req.query.q || '').trim();
    const unidadeFiltro = String(req.query.unidade || '').trim();
    const idUnidade = toObjectId(unidadeFiltro);

    const filtro = {};
    if (busca) {
      filtro.$or = [
        { descricao: { $regex: escapeRegex(busca), $options: 'i' } },
        { observacoes: { $regex: escapeRegex(busca), $options: 'i' } },
      ];
    }
    if (idUnidade) filtro.unidadeId = idUnidade;

    const unidades = await carregarUnidades();
    const bens = await getDb().collection('patrimonio').find(filtro).sort({ descricao: 1 }).toArray();

    const unidadesPorId = {};
    unidades.forEach(function(unidade) {
      unidadesPorId[String(unidade._id)] = unidade;
    });

    res.render('patrimonio/index', {
      titulo: 'Patrimônio',
      bens,
      unidades,
      unidadesPorId,
      busca,
      unidadeFiltro: idUnidade ? unidadeFiltro : '',
      estados: ESTADOS,
    });
  } catch (erro) {
    next(erro);
  }
});

router.get('/novo', async (req, res, next) => {
  try {
    const unidades = await carregarUnidades();

    return renderFormulario(res, {
      titulo: 'Novo bem',
      patrimonio: { quantidade: 1, estado: 'Bom', valor: 0 },
      unidades,
      erros: [],
      status: 200,
    });
  } catch (erro) {
    next(erro);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const dados = dadosDoFormulario(req.body);
    const erros = validar(dados);

    if (!erros.length) {
      const idUnidade = toObjectId(dados.unidadeId);
      const unidade = await getDb().collection('unidades').findOne({ _id: idUnidade });
      if (!unidade) erros.push('A unidade selecionada não existe.');
    }

    const unidades = await carregarUnidades();

    if (erros.length) {
      return renderFormulario(res, {
        titulo: 'Novo bem',
        patrimonio: dados,
        unidades,
        erros,
      });
    }

    const agora = new Date();
    await getDb().collection('patrimonio').insertOne({
      descricao: dados.descricao,
      unidadeId: toObjectId(dados.unidadeId),
      quantidade: dados.quantidade,
      estado: dados.estado,
      valor: dados.valor,
      aquisicao: dados.aquisicao,
      observacoes: dados.observacoes,
      criadoEm: agora,
      atualizadoEm: agora,
    });

    flash(req, 'success', 'Bem cadastrado com sucesso.');
    return res.redirect('/patrimonio');
  } catch (erro) {
    next(erro);
  }
});

router.get('/:id/editar', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);
    const patrimonio = id && (await getDb().collection('patrimonio').findOne({ _id: id }));

    if (!patrimonio) {
      flash(req, 'error', 'Bem não encontrado.');
      return res.redirect('/patrimonio');
    }

    return renderFormulario(res, {
      titulo: 'Editar bem',
      patrimonio,
      unidades: await carregarUnidades(),
      erros: [],
      status: 200,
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
      flash(req, 'error', 'Bem inválido.');
      return res.redirect('/patrimonio');
    }

    if (!erros.length) {
      const unidade = await getDb()
        .collection('unidades')
        .findOne({ _id: toObjectId(dados.unidadeId) });
      if (!unidade) erros.push('A unidade selecionada não existe.');
    }

    const unidades = await carregarUnidades();

    if (erros.length) {
      return renderFormulario(res, {
        titulo: 'Editar bem',
        patrimonio: { ...dados, _id: id },
        unidades,
        erros,
      });
    }

    const resultado = await getDb().collection('patrimonio').updateOne(
      { _id: id },
      {
        $set: {
          descricao: dados.descricao,
          unidadeId: toObjectId(dados.unidadeId),
          quantidade: dados.quantidade,
          estado: dados.estado,
          valor: dados.valor,
          aquisicao: dados.aquisicao,
          observacoes: dados.observacoes,
          atualizadoEm: new Date(),
        },
      }
    );

    if (!resultado.matchedCount) {
      flash(req, 'error', 'Bem não encontrado.');
      return res.redirect('/patrimonio');
    }

    flash(req, 'success', 'Bem atualizado com sucesso.');
    return res.redirect('/patrimonio');
  } catch (erro) {
    next(erro);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);

    if (!id) {
      flash(req, 'error', 'Bem inválido.');
      return res.redirect('/patrimonio');
    }

    const resultado = await getDb().collection('patrimonio').deleteOne({ _id: id });

    if (!resultado.deletedCount) {
      flash(req, 'error', 'Bem não encontrado.');
    } else {
      flash(req, 'success', 'Bem excluído com sucesso.');
    }

    return res.redirect('/patrimonio');
  } catch (erro) {
    next(erro);
  }
});

module.exports = router;
