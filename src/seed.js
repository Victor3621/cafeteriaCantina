'use strict';

require('dotenv').config();

const bcrypt = require('bcryptjs');
const { connect, getDb, close } = require('./db');
const { normalizeEmail } = require('./utils');

async function seedUsuarioAdmin() {
  await connect();

  const usuarios = getDb().collection('usuarios');
  const email = normalizeEmail(process.env.ADMIN_EMAIL || 'admin@cafeteria.com');
  const nome = process.env.ADMIN_NOME || 'Administrador';
  const senha = process.env.ADMIN_SENHA || 'admin123';

  const existente = await usuarios.findOne({ email });

  if (existente) {
    return { criado: false, email, nome: existente.nome };
  }

  const agora = new Date();

  await usuarios.insertOne({
    nome,
    email,
    senhaHash: await bcrypt.hash(senha, 10),
    perfil: 'admin',
    ativo: true,
    criadoEm: agora,
    atualizadoEm: agora,
  });

  return { criado: true, email, nome };
}

async function seedClienteDemo() {
  await connect();

  const clientes = getDb().collection('clientes');
  const email = normalizeEmail(process.env.CLIENTE_EMAIL || 'cliente@cantina.com');
  const nome = process.env.CLIENTE_NOME || 'Cliente Demonstração';
  const senha = process.env.CLIENTE_SENHA || 'cliente123';

  const existente = await clientes.findOne({ email });

  if (existente) {
    return { criado: false, email, nome: existente.nome };
  }

  const agora = new Date();

  await clientes.insertOne({
    nome,
    email,
    senhaHash: await bcrypt.hash(senha, 10),
    ativo: true,
    criadoEm: agora,
    atualizadoEm: agora,
  });

  return { criado: true, email, nome };
}

if (require.main === module) {
  (async () => {
    let codigoSaida = 0;

    try {
      const resultado = await seedUsuarioAdmin();
      console.log(
        resultado.criado
          ? `Usuário amostra criado no banco: ${resultado.email}`
          : `Usuário amostra já existe no banco: ${resultado.email}`
      );

      const cliente = await seedClienteDemo();
      console.log(
        cliente.criado
          ? `Cliente amostra criado no banco: ${cliente.email}`
          : `Cliente amostra já existe no banco: ${cliente.email}`
      );
    } catch (erro) {
      console.error('Erro ao criar usuário amostra:', erro.message);
      codigoSaida = 1;
    } finally {
      await close();
    }

    process.exit(codigoSaida);
  })();
}

module.exports = { seedUsuarioAdmin, seedClienteDemo };
