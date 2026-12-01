# Cafeteria Cantina

Sistema web simples para gerenciar **estoque**, **vendas/financeiro** e **usuários**, usando **MongoDB** (banco `cafeteria`) e Node.js/Express.

## Coleções usadas

- `produtos` — cadastro de produtos e quantidade em estoque.
- `categorias` — categorias usadas para classificar os produtos.
- `vendas` — registro financeiro das vendas (itens, desconto, total, forma de pagamento).
- `usuarios` — contas de acesso, com senha armazenada em hash (bcrypt).

## Configuração

1. Instale as dependências:

   ```bash
   npm install
   ```

2. O arquivo `.env` já contém a conexão com o MongoDB e os dados do usuário amostra. Ajuste se necessário:

   ```env
   MONGODB_URI="sua-string-de-conexao"
   MONGODB_DB="cafeteria"
   SESSION_SECRET="segredo-da-sessao"
   ADMIN_EMAIL="admin@cafeteria.com"
   ADMIN_SENHA="admin123"
   ```

3. Inicie o servidor:

   ```bash
   npm start
   ```

   Para desenvolvimento com recarregamento automático:

   ```bash
   npm run dev
   ```

Acesse `http://localhost:3000`.

## Login amostra

Ao iniciar, o sistema verifica se o usuário amostra existe no banco e o cria automaticamente (sem duplicar):

- **E-mail:** `admin@cafeteria.com`
- **Senha:** `admin123`

Você também pode executar apenas a criação do usuário com:

```bash
npm run seed
```

> A senha nunca é salva em texto puro no MongoDB. Ela é armazenada no campo `senhaHash`.

## Funcionalidades

### Produtos (estoque)
- Criar, listar, buscar, editar e excluir produtos.
- A categoria é escolhida em uma lista, cadastrada previamente na área de Categorias.
- Controle de quantidade e status de estoque baixo.

### Categorias
- Página própria para criar, renomear e excluir categorias.
- Renomear uma categoria atualiza automaticamente os produtos vinculados.

### Vendas (financeiro)
- Criar, listar, filtrar por período, detalhar, editar e excluir vendas.
- Vários itens por venda, desconto, forma de pagamento e cálculo automático do total.
- Ao salvar uma venda, o estoque dos produtos é baixado automaticamente.
- Ao editar ou excluir uma venda, o estoque é ajustado/estornado.

### Usuários e permissões
- Criar, listar, editar e excluir usuários (somente administradores).
- Perfis de funcionário: **Financeiro** e **Balcão**. Senha com hash e atualização opcional da senha no formulário.
- **Financeiro:** acesso completo ao estoque (produtos e categorias) e às vendas.
- **Balcão:** consulta e gerencia o estoque (incluindo criar produtos e categorias), consulta e registra vendas.
- **Administrador:** vê e faz tudo, incluindo pedidos, unidades, patrimônio e usuários.
- Não é possível excluir o próprio usuário logado nem o último administrador.

## Observações

- Mantenha o arquivo `.env` fora do controle de versão (ele já está no `.gitignore`).
- Em produção, troque `SESSION_SECRET` e use HTTPS para o cookie de sessão (`secure: true` já é ativado quando `NODE_ENV=production`).
