'use strict';

const { ObjectId } = require('mongodb');

const formatadorMoeda = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const formatadorData = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
});

function formatMoney(valor) {
  const numero = Number(valor);
  return formatadorMoeda.format(Number.isFinite(numero) ? numero : 0);
}

function formatDate(valor) {
  if (!valor) return '-';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return '-';
  return formatadorData.format(data);
}

function toDateInput(valor = new Date()) {
  const data = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(data.getTime())) return '';
  return data.toISOString().slice(0, 10);
}

function parseNumber(valor) {
  if (typeof valor === 'number') return valor;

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
  return Number.isFinite(numero) ? numero : NaN;
}

function parseInteger(valor) {
  if (String(valor ?? '').trim() === '') return NaN;
  const numero = parseNumber(valor);
  return Number.isInteger(numero) ? numero : NaN;
}

function isObjectId(valor) {
  if (!valor || typeof valor !== 'string') return false;
  return ObjectId.isValid(valor) && new ObjectId(valor).toString() === valor.toLowerCase();
}

function toObjectId(valor) {
  return isObjectId(valor) ? new ObjectId(valor) : null;
}

function escapeRegex(valor) {
  return String(valor ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeEmail(valor) {
  return String(valor ?? '').trim().toLowerCase();
}

function toJson(valor) {
  return JSON.stringify(valor ?? null)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function flash(req, tipo, mensagem) {
  req.session.flash = [...(req.session.flash || []), { tipo, mensagem }];
}

module.exports = {
  formatMoney,
  formatDate,
  toDateInput,
  parseNumber,
  parseInteger,
  isObjectId,
  toObjectId,
  escapeRegex,
  normalizeEmail,
  toJson,
  flash,
};
