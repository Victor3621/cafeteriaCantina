'use strict';

const { getDb } = require('../db');

function limiteEstoqueBaixo() {
  return Number(process.env.ESTOQUE_BAIXO) || 5;
}

async function debitarEstoque(itens) {
  const produtos = getDb().collection('produtos');
  const debitados = [];

  try {
    for (const item of itens) {
      const agora = new Date();
      const atualizado = await produtos.findOneAndUpdate(
        {
          _id: item.produtoId,
          quantidade: { $gte: item.quantidade },
          ativo: { $ne: false },
        },
        [
          {
            $set: {
              quantidade: { $subtract: ['$quantidade', item.quantidade] },
              atualizadoEm: agora,
            },
          },
          {
            $set: {
              // Estoque baixo desativa automaticamente o produto.
              ativo: {
                $cond: [{ $lte: ['$quantidade', limiteEstoqueBaixo()] }, false, true],
              },
            },
          },
        ],
        { returnDocument: 'before' }
      );

      if (!atualizado) {
        throw new Error(`Estoque insuficiente ou produto inativo para "${item.nome}".`);
      }

      debitados.push({
        produtoId: item.produtoId,
        quantidade: item.quantidade,
        ativoOriginal: atualizado.ativo !== false,
      });
    }
  } catch (erro) {
    await Promise.all(
      debitados.map((item) =>
        produtos.updateOne(
          { _id: item.produtoId },
          [
            {
              $set: {
                quantidade: { $add: ['$quantidade', item.quantidade] },
                atualizadoEm: new Date(),
              },
            },
            { $set: { ativo: item.ativoOriginal } },
          ]
        )
      )
    );
    throw erro;
  }
}

async function creditarEstoque(itens) {
  const produtos = getDb().collection('produtos');

  await Promise.all(
    (itens || []).map((item) => {
      const quantidade = Number(item.quantidade) || 0;

      return produtos.updateOne(
        { _id: item.produtoId },
        [
          {
            $set: {
              quantidade: { $add: ['$quantidade', quantidade] },
              atualizadoEm: new Date(),
            },
          },
          {
            $set: {
              ativo: {
                $cond: [{ $gt: ['$quantidade', limiteEstoqueBaixo()] }, true, false],
              },
            },
          },
        ]
      );
    })
  );
}

module.exports = { debitarEstoque, creditarEstoque, limiteEstoqueBaixo };
