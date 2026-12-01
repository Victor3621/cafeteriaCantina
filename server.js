'use strict';

require('dotenv').config();

const path = require('path');
const express = require('express');
const session = require('express-session');
const methodOverride = require('method-override');

const { connect, close, getDb, dbName } = require('./src/db');
const { seedClienteDemo, seedUsuarioAdmin, seedCategorias } = require('./src/seed');
const { requireAuth } = require('./src/middleware/auth');
const { pode, normalizarPerfil, rotuloPerfil } = require('./src/middleware/permissions');
const { formatDate, formatMoney, toDateInput, toJson } = require('./src/utils');

const authRoutes = require('./src/routes/auth');
const produtosRoutes = require('./src/routes/produtos');
const categoriasRoutes = require('./src/routes/categorias');
const vendasRoutes = require('./src/routes/vendas');
const usuariosRoutes = require('./src/routes/usuarios');
const unidadesRoutes = require('./src/routes/unidades');
const patrimonioRoutes = require('./src/routes/patrimonio');
const clienteRoutes = require('./src/routes/cliente');
const pedidosRoutes = require('./src/routes/pedidos');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(
  methodOverride((req) => {
    if (req.body && typeof req.body === 'object' && req.body._method) {
      const metodo = req.body._method;
      delete req.body._method;
      return metodo;
    }
    return undefined;
  })
);

app.use(
  session({
    name: 'cafeteria.sid',
    secret: process.env.SESSION_SECRET || 'cafeteria-secret-local',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 1000 * 60 * 60 * 8,
    },
  })
);

app.use((req, res, next) => {
  res.locals.flash = req.session.flash || [];
  req.session.flash = [];
  res.locals.usuario = req.session.usuario || null;
  res.locals.cliente = req.session.cliente || null;
  res.locals.pode = function (modulo, acao) {
    return pode(req.session.usuario, modulo, acao);
  };
  next();
});

app.locals.formatMoney = formatMoney;
app.locals.formatDate = formatDate;
app.locals.toDateInput = toDateInput;
app.locals.toJson = toJson;
app.locals.normalizarPerfil = normalizarPerfil;
app.locals.rotuloPerfil = rotuloPerfil;

app.use('/', authRoutes);
app.use('/produtos', produtosRoutes);
app.use('/categorias', categoriasRoutes);
app.use('/vendas', vendasRoutes);
app.use('/usuarios', usuariosRoutes);
app.use('/unidades', unidadesRoutes);
app.use('/patrimonio', patrimonioRoutes);
app.use('/cliente', clienteRoutes);
app.use('/pedidos', pedidosRoutes);

app.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const limiteEstoqueBaixo = Number(process.env.ESTOQUE_BAIXO) || 5;

    const [produtos, totalVendas, produtosEstoqueBaixo, vendasRecentes, resumo] =
      await Promise.all([
        db.collection('produtos').find({}).toArray(),
        db.collection('vendas').countDocuments({}),
        db
          .collection('produtos')
          .find({ quantidade: { $lte: limiteEstoqueBaixo } })
          .sort({ quantidade: 1, nome: 1 })
          .limit(5)
          .toArray(),
        db.collection('vendas').find({}).sort({ criadoEm: -1 }).limit(5).toArray(),
        db
          .collection('vendas')
          .aggregate([
            { $group: { _id: null, total: { $sum: '$total' } } },
          ])
          .toArray(),
      ]);

    const inicioHoje = new Date();
    inicioHoje.setHours(0, 0, 0, 0);
    const vendasHoje = await db.collection('vendas').countDocuments({
      criadoEm: { $gte: inicioHoje },
    });

    const valorEstoque = produtos.reduce(
      (soma, produto) => soma + (Number(produto.preco) || 0) * (Number(produto.quantidade) || 0),
      0
    );

    res.render('dashboard', {
      titulo: 'Painel',
      totalProdutos: produtos.length,
      totalVendas,
      vendasHoje,
      valorEstoque,
      faturamento: resumo[0]?.total || 0,
      estoqueBaixo: produtosEstoqueBaixo,
      vendasRecentes,
      limiteEstoqueBaixo,
    });
  } catch (erro) {
    next(erro);
  }
});

app.use((req, res) => {
  res.status(404).render('404', { titulo: 'Página não encontrada' });
});

app.use((erro, req, res, next) => {
  console.error('Erro na aplicação:', erro);
  res.status(500).render('500', { titulo: 'Erro interno' });
});

async function iniciar() {
  await connect();

  const resultado = await seedUsuarioAdmin();
  const cliente = await seedClienteDemo();
  const categorias = await seedCategorias();
  console.log(`Conectado ao MongoDB. Banco: ${dbName}`);
  console.log(
    resultado.criado
      ? `Usuário amostra criado: ${resultado.email}`
      : `Usuário amostra já existe: ${resultado.email}`
  );
  console.log(
    cliente.criado
      ? `Cliente amostra criado: ${cliente.email}`
      : `Cliente amostra já existe: ${cliente.email}`
  );
  console.log(
    categorias.criadas
      ? `${categorias.criadas} categoria(s) criada(s).`
      : 'Categorias já cadastradas.'
  );

  const porta = Number(process.env.PORT) || 3000;
  app.listen(porta, () => {
    console.log(`Sistema disponível em http://localhost:${porta}`);
  });
}

iniciar().catch(async (erro) => {
  console.error('Falha ao iniciar o sistema:', erro.message);
  await close();
  process.exit(1);
});

process.on('SIGINT', async () => {
  await close();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await close();
  process.exit(0);
});
