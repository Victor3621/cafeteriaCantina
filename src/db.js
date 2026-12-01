'use strict';

const { MongoClient, ObjectId } = require('mongodb');

const uri = process.env.MONGODB_URI;

if (!uri) {
  throw new Error('MONGODB_URI não encontrada. Configure o arquivo .env.');
}

const dbName = process.env.MONGODB_DB || 'cantina';
const client = new MongoClient(uri);
let db = null;

async function connect() {
  if (db) return db;

  await client.connect();
  db = client.db(dbName);

  await criarIndices();

  return db;
}

async function criarIndices() {
  await db.collection('produtos').createIndex({ nome: 1 });
  await db.collection('produtos').createIndex({ codigo: 1 }, { sparse: true });
  await db.collection('vendas').createIndex({ criadoEm: -1 });
  await db.collection('unidades').createIndex({ nome: 1 });
  await db.collection('patrimonio').createIndex({ unidadeId: 1 });
  await db.collection('patrimonio').createIndex({ descricao: 1 });
  await db.collection('clientes').createIndex({ email: 1 }, { unique: true });
  await db.collection('pedidos').createIndex({ clienteId: 1 });
  await db.collection('pedidos').createIndex({ status: 1 });
  await db.collection('pedidos').createIndex({ criadoEm: -1 });

  try {
    await db.collection('categorias').createIndex({ nome: 1 }, { unique: true });
  } catch (erro) {
    console.warn('Não foi possível criar índice único de categoria:', erro.message);
  }

  try {
    await db.collection('usuarios').createIndex({ email: 1 }, { unique: true });
  } catch (erro) {
    console.warn('Não foi possível criar índice único de e-mail:', erro.message);
  }
}

function getDb() {
  if (!db) {
    throw new Error('Conexão com o MongoDB não inicializada.');
  }
  return db;
}

async function close() {
  if (!db) return;
  await client.close();
  db = null;
}

module.exports = { connect, close, getDb, dbName, ObjectId };
