'use strict';

const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { exigirPermissao } = require('../middleware/permissions');
const { creditarEstoque, debitarEstoque } = require('../services/estoque');
const { flash, parseInteger, parseNumber, toObjectId } = require('../utils');

const router = express.Router();

router.use(requireAuth, exigirPermissao('vendas'));

function dadosDoFormulario(body) {
  const itensBrutos = body.itens && typeof body.itens === 'object' ? body.itens : {};

  const itens = Object.values(itensBrutos)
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

  return {
    itens,
    desconto:
      String(body.desconto ?? '').trim() === '' ? 0 : parseNumber(body.desconto),
    formaPagamento: String(body.formaPagamento || '').trim(),
    cliente: String(body.cliente || '').trim(),
    observacao: String(body.observacao || '').trim(),
  };
}

async function prepararItens(itensBrutos) {
  if (!itensBrutos.length) {
    throw new Error('Adicione pelo menos um produto à venda.');
  }

  const agrupados = new Map();

  for (const item of itensBrutos) {
    const id = toObjectId(item.produtoId);

    if (!id) throw new Error('Selecione um produto válido.');
    if (!Number.isInteger(item.quantidade) || item.quantidade <= 0) {
      throw new Error('A quantidade de cada item deve ser um número inteiro maior que zero.');
    }

    const atual = agrupados.get(id.toString()) || {
      produtoId: id,
      quantidade: 0,
    };
    atual.quantidade += item.quantidade;
    agrupados.set(id.toString(), atual);
  }

  const produtos = getDb().collection('produtos');
  const itens = [];

  for (const item of agrupados.values()) {
    const produto = await produtos.findOne({ _id: item.produtoId });

    if (!produto) throw new Error('Um dos produtos selecionados não existe mais.');
    if (produto.ativo === false) {
      throw new Error(`O produto "${produto.nome}" está inativo e não pode ser vendido.`);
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

function calcularTotais(itens, desconto) {
  const subtotal = itens.reduce((soma, item) => soma + item.subtotal, 0);

  if (!Number.isFinite(desconto) || desconto < 0) {
    throw new Error('Informe um desconto válido.');
  }
  if (desconto > subtotal) {
    throw new Error('O desconto não pode ser maior que o total da venda.');
  }

  return { subtotal, total: subtotal - desconto };
}

function gerarNumero() {
  const agora = new Date();
  const data = [
    agora.getFullYear(),
    String(agora.getMonth() + 1).padStart(2, '0'),
    String(agora.getDate()).padStart(2, '0'),
  ].join('');
  const sequencia = Math.floor(Math.random() * 10000)
    .toString()
    .padStart(4, '0');

  return `V-${data}-${sequencia}`;
}

function filtroPorPeriodo(query) {
  const conditions = [];
  const de = String(query.de || '').trim();
  const ate = String(query.ate || '').trim();
  const formatoData = /^\d{4}-\d{2}-\d{2}$/;

  if (formatoData.test(de)) {
    conditions.push({ criadoEm: { $gte: new Date(`${de}T00:00:00`) } });
  }
  if (formatoData.test(ate)) {
    conditions.push({ criadoEm: { $lte: new Date(`${ate}T23:59:59.999`) } });
  }

  return conditions.length ? { $and: conditions } : {};
}

function chaveDoDia(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function periodoDoGrafico(query) {
  const formatoData = /^\d{4}-\d{2}-\d{2}$/;
  const textoDe = String(query.de || '').trim();
  const textoAte = String(query.ate || '').trim();
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  let inicio = formatoData.test(textoDe) ? new Date(`${textoDe}T00:00:00`) : null;
  let fim = formatoData.test(textoAte) ? new Date(`${textoAte}T00:00:00`) : null;

  if (!inicio && !fim) {
    inicio = new Date(hoje);
    inicio.setDate(inicio.getDate() - 6);
    fim = hoje;
  } else if (!inicio) {
    inicio = new Date(fim);
  } else if (!fim) {
    fim = inicio > hoje ? new Date(inicio) : hoje;
  }

  if (inicio > fim) {
    const troca = inicio;
    inicio = fim;
    fim = troca;
  }

  // Evita centenas/milhares de barras quando o período é muito amplo.
  const limiteDias = 90;
  const totalDias = Math.floor((fim - inicio) / 86400000) + 1;
  const limitado = totalDias > limiteDias;

  if (limitado) {
    inicio = new Date(fim);
    inicio.setDate(inicio.getDate() - (limiteDias - 1));
  }

  return { inicio, fim, limitado };
}

function serieDeVendasPorDia(lista, query) {
  const { inicio, fim, limitado } = periodoDoGrafico(query);
  const dias = new Map();

  for (let data = new Date(inicio); data <= fim; data.setDate(data.getDate() + 1)) {
    const chave = chaveDoDia(data);
    dias.set(chave, { dia: chave, total: 0, quantidade: 0 });
  }

  lista.forEach(function(venda) {
    const dia = venda.criadoEm ? chaveDoDia(new Date(venda.criadoEm)) : null;
    const ponto = dia && dias.get(dia);

    if (ponto) {
      ponto.total += Number(venda.total) || 0;
      ponto.quantidade += 1;
    }
  });

  return {
    serie: Array.from(dias.values()),
    inicio: chaveDoDia(inicio),
    fim: chaveDoDia(fim),
    limitado,
  };
}

router.get('/', async (req, res, next) => {
  try {
    const filtro = filtroPorPeriodo(req.query);
    const vendas = getDb().collection('vendas');

    const [lista, resumo] = await Promise.all([
      vendas.find(filtro).sort({ criadoEm: -1 }).toArray(),
      vendas
        .aggregate([
          { $match: filtro },
          {
            $group: {
              _id: null,
              total: { $sum: '$total' },
              quantidade: { $sum: 1 },
            },
          },
        ])
        .toArray(),
    ]);

    res.render('vendas/index', {
      titulo: 'Vendas',
      vendas: lista,
      totalPeriodo: resumo[0]?.total || 0,
      quantidadeVendas: resumo[0]?.quantidade || 0,
      de: String(req.query.de || ''),
      ate: String(req.query.ate || ''),
      grafico: serieDeVendasPorDia(lista, req.query),
    });
  } catch (erro) {
    next(erro);
  }
});

router.get('/novo', exigirPermissao('vendas', 'criar'), async (req, res, next) => {
  try {
    const produtos = await getDb()
      .collection('produtos')
      .find({ quantidade: { $gt: 0 }, ativo: { $ne: false } })
      .sort({ nome: 1 })
      .toArray();

    res.render('vendas/form', {
      titulo: 'Nova venda',
      venda: null,
      itensIniciais: [{}],
      produtos: produtos.map((produto) => ({
        id: String(produto._id),
        nome: produto.nome,
        preco: Number(produto.preco) || 0,
        quantidade: produto.quantidade,
      })),
      erros: [],
    });
  } catch (erro) {
    next(erro);
  }
});

router.post('/', exigirPermissao('vendas', 'criar'), async (req, res, next) => {
  try {
    const dados = dadosDoFormulario(req.body);

    if (!dados.formaPagamento) {
      throw new Error('Informe a forma de pagamento.');
    }

    const itens = await prepararItens(dados.itens);
    const { subtotal, total } = calcularTotais(itens, dados.desconto);
    const agora = new Date();

    await debitarEstoque(itens);

    try {
      await getDb().collection('vendas').insertOne({
        numero: gerarNumero(),
        cliente: dados.cliente,
        formaPagamento: dados.formaPagamento,
        observacao: dados.observacao,
        itens,
        subtotal,
        desconto: dados.desconto,
        total,
        criadoEm: agora,
        usuarioId: toObjectId(req.session.usuario.id),
        usuarioNome: req.session.usuario.nome,
      });
    } catch (erro) {
      await creditarEstoque(itens);
      throw erro;
    }

    flash(req, 'success', 'Venda registrada com sucesso.');
    return res.redirect('/vendas');
  } catch (erro) {
    flash(req, 'error', erro.message);
    return res.redirect('/vendas/novo');
  }
});

router.get('/:id/editar', exigirPermissao('vendas', 'editar'), async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);
    const venda = id && (await getDb().collection('vendas').findOne({ _id: id }));

    if (!venda) {
      flash(req, 'error', 'Venda não encontrada.');
      return res.redirect('/vendas');
    }

    const produtos = await getDb()
      .collection('produtos')
      .find({ quantidade: { $gt: 0 }, ativo: { $ne: false } })
      .sort({ nome: 1 })
      .toArray();

    res.render('vendas/form', {
      titulo: 'Editar venda',
      venda,
      itensIniciais: (venda.itens || []).map((item) => ({
        produtoId: String(item.produtoId),
        quantidade: item.quantidade,
      })),
      produtos: produtos.map((produto) => ({
        id: String(produto._id),
        nome: produto.nome,
        preco: Number(produto.preco) || 0,
        quantidade: produto.quantidade,
      })),
      erros: [],
    });
  } catch (erro) {
    next(erro);
  }
});

router.put('/:id', exigirPermissao('vendas', 'editar'), async (req, res, next) => {
  let venda = null;
  let itensNovos = null;
  let estoqueAntigoEstornado = false;
  let estoqueNovoDebitado = false;

  try {
    const id = toObjectId(req.params.id);
    venda = id && (await getDb().collection('vendas').findOne({ _id: id }));

    if (!venda) {
      flash(req, 'error', 'Venda não encontrada.');
      return res.redirect('/vendas');
    }

    const dados = dadosDoFormulario(req.body);

    if (!dados.formaPagamento) {
      throw new Error('Informe a forma de pagamento.');
    }

    itensNovos = await prepararItens(dados.itens);
    const { subtotal, total } = calcularTotais(itensNovos, dados.desconto);

    await creditarEstoque(venda.itens);
    estoqueAntigoEstornado = true;

    await debitarEstoque(itensNovos);
    estoqueNovoDebitado = true;

    await getDb().collection('vendas').updateOne(
      { _id: id },
      {
        $set: {
          cliente: dados.cliente,
          formaPagamento: dados.formaPagamento,
          observacao: dados.observacao,
          itens: itensNovos,
          subtotal,
          desconto: dados.desconto,
          total,
          atualizadoEm: new Date(),
        },
      }
    );

    flash(req, 'success', 'Venda atualizada com sucesso.');
    return res.redirect('/vendas');
  } catch (erro) {
    if (estoqueNovoDebitado && itensNovos) {
      await creditarEstoque(itensNovos);
    }
    if (estoqueAntigoEstornado && venda) {
      await creditarEstoque(venda.itens);
    }

    flash(req, 'error', erro.message);
    return res.redirect(`/vendas/${req.params.id}/editar`);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);
    const venda = id && (await getDb().collection('vendas').findOne({ _id: id }));

    if (!venda) {
      flash(req, 'error', 'Venda não encontrada.');
      return res.redirect('/vendas');
    }

    res.render('vendas/detalhe', {
      titulo: `Venda ${venda.numero || venda._id}`,
      venda,
    });
  } catch (erro) {
    next(erro);
  }
});

router.delete('/:id', exigirPermissao('vendas', 'excluir'), async (req, res, next) => {
  try {
    const id = toObjectId(req.params.id);
    const venda = id && (await getDb().collection('vendas').findOne({ _id: id }));

    if (!venda) {
      flash(req, 'error', 'Venda não encontrada.');
      return res.redirect('/vendas');
    }

    await creditarEstoque(venda.itens);
    await getDb().collection('vendas').deleteOne({ _id: id });

    flash(req, 'success', 'Venda excluída e estoque estornado.');
    return res.redirect('/vendas');
  } catch (erro) {
    next(erro);
  }
});

module.exports = router;
