// ==========================================================
// firebase.js
// Liga o app ao Firebase (login e banco de dados Firestore).
// As chaves do projeto ficam no arquivo config.js.
// ==========================================================

import { firebaseConfig } from "../config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  waitForPendingWrites, terminate, clearIndexedDbPersistence
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// O config.js já foi preenchido com os dados do projeto?
export const configuracaoOk = Boolean(firebaseConfig && firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("COLE"));

export let auth = null;
export let db = null;

if (configuracaoOk) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  // O cache local deixa o app funcionar offline e sincronizar depois
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
  });
}

// Espera as alterações feitas offline chegarem ao servidor.
// Devolve true se tudo foi enviado dentro do tempo, false se ainda falta enviar.
export async function tudoFoiEnviado(milissegundos) {
  if (!db) {
    return true;
  }
  const tempo = new Promise(function (resolver) {
    setTimeout(function () {
      resolver(false);
    }, milissegundos);
  });
  const envio = waitForPendingWrites(db).then(function () {
    return true;
  }, function () {
    return false;
  });
  return Promise.race([envio, tempo]);
}

// Apaga a cópia dos dados guardada neste aparelho (usado ao sair da conta)
export async function limparDadosDoAparelho() {
  if (!db) {
    return;
  }
  try {
    await terminate(db);
    await clearIndexedDbPersistence(db);
  } catch (erro) {
    // outra aba do Finly aberta pode impedir a limpeza; o login já foi encerrado mesmo assim
  }
}
