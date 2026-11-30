'use strict';

// Apenas uma sessão de administrador pode estar ativa por vez.
let idSessaoAdmin = null;

function lerSessao(store, id) {
  return new Promise((resolve) => {
    if (!id || !store || typeof store.get !== 'function') return resolve(null);

    store.get(id, (erro, sessao) => {
      resolve(erro ? null : sessao || null);
    });
  });
}

function sessaoEhAdmin(sessao) {
  return Boolean(sessao && sessao.usuario && sessao.usuario.perfil === 'admin');
}

async function adminAtivo(store) {
  if (!idSessaoAdmin) return false;

  const sessao = await lerSessao(store, idSessaoAdmin);

  if (!sessaoEhAdmin(sessao)) {
    idSessaoAdmin = null;
    return false;
  }

  return true;
}

function registrarAdmin(idSessao) {
  idSessaoAdmin = idSessao;
}

function liberarAdmin(idSessao) {
  if (idSessaoAdmin === idSessao) {
    idSessaoAdmin = null;
  }
}

module.exports = { adminAtivo, registrarAdmin, liberarAdmin };
