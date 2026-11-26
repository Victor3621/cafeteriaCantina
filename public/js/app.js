(function () {
  'use strict';

  const tbody = document.getElementById('itens-body');
  if (!tbody) return;

  const produtos = window.PRODUTOS || [];
  const itensIniciais = window.ITENS_INICIAIS || [{}];
  const formatador = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

  let indice = 0;

  function parseNumero(valor) {
    const texto = String(valor ?? '')
      .replace(/R\$/gi, '')
      .replace(/\s/g, '')
      .trim();

    if (!texto) return 0;

    const temVirgula = texto.includes(',');
    const temPonto = texto.includes('.');
    let normalizado = texto;

    if (temVirgula && temPonto) {
      normalizado =
        texto.lastIndexOf(',') > texto.lastIndexOf('.')
          ? texto.replace(/\./g, '').replace(',', '.')
          : texto.replace(/,/g, '');
    } else if (temVirgula) {
      normalizado = texto.replace(',', '.');
    }

    const numero = Number(normalizado);
    return Number.isFinite(numero) ? numero : 0;
  }

  function atualizarTotais() {
    let subtotal = 0;

    tbody.querySelectorAll('tr').forEach(function (linha) {
      const select = linha.querySelector('.item-produto');
      const quantidade = parseNumero(linha.querySelector('.item-qtd').value);
      const opcao = select && select.selectedOptions[0];
      const preco = parseNumero(opcao && opcao.dataset.preco);
      const valor = quantidade * preco;

      linha.querySelector('.item-subtotal').textContent = formatador.format(valor);
      subtotal += valor;
    });

    const descontoInput = document.getElementById('desconto');
    const desconto = parseNumero(descontoInput ? descontoInput.value : 0);
    const total = Math.max(0, subtotal - desconto);

    document.getElementById('total-venda').textContent = formatador.format(total);
  }

  function criarLinha(item) {
    item = item || {};
    const linha = document.createElement('tr');
    const numero = indice++;

    const tdProduto = document.createElement('td');
    const select = document.createElement('select');
    select.name = 'itens[' + numero + '][produtoId]';
    select.className = 'item-produto';
    select.required = true;

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Selecione um produto';
    select.appendChild(placeholder);

    produtos.forEach(function (produto) {
      const opcao = document.createElement('option');
      opcao.value = produto.id;
      opcao.dataset.preco = String(produto.preco);
      opcao.textContent = produto.nome + ' — ' + formatador.format(produto.preco);
      opcao.selected = String(item.produtoId || '') === String(produto.id);
      select.appendChild(opcao);
    });

    tdProduto.appendChild(select);

    const tdQuantidade = document.createElement('td');
    const quantidade = document.createElement('input');
    quantidade.type = 'number';
    quantidade.name = 'itens[' + numero + '][quantidade]';
    quantidade.className = 'item-qtd';
    quantidade.min = '1';
    quantidade.step = '1';
    quantidade.required = true;
    quantidade.value = item.quantidade != null ? item.quantidade : 1;
    tdQuantidade.appendChild(quantidade);

    const tdSubtotal = document.createElement('td');
    const subtotal = document.createElement('span');
    subtotal.className = 'item-subtotal';
    subtotal.textContent = formatador.format(0);
    tdSubtotal.appendChild(subtotal);

    const tdAcao = document.createElement('td');
    const remover = document.createElement('button');
    remover.type = 'button';
    remover.className = 'btn btn-sm btn-danger';
    remover.textContent = 'Remover';
    remover.addEventListener('click', function () {
      linha.remove();
      if (!tbody.children.length) tbody.appendChild(criarLinha({}));
      atualizarTotais();
    });
    tdAcao.appendChild(remover);

    select.addEventListener('change', atualizarTotais);
    quantidade.addEventListener('input', atualizarTotais);

    linha.appendChild(tdProduto);
    linha.appendChild(tdQuantidade);
    linha.appendChild(tdSubtotal);
    linha.appendChild(tdAcao);

    return linha;
  }

  itensIniciais.forEach(function (item) {
    if (item && item.produtoId) tbody.appendChild(criarLinha(item));
  });

  if (!tbody.children.length) tbody.appendChild(criarLinha({}));

  const botaoAdicionar = document.getElementById('adicionar-item');
  if (botaoAdicionar) {
    botaoAdicionar.addEventListener('click', function () {
      tbody.appendChild(criarLinha({}));
      atualizarTotais();
    });
  }

  const descontoInput = document.getElementById('desconto');
  if (descontoInput) descontoInput.addEventListener('input', atualizarTotais);

  atualizarTotais();
})();
