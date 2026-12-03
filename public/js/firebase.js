// ==========================================================
// firebase.js
// Liga o app ao Firebase (login e banco de dados Firestore).
// As chaves do projeto ficam no arquivo config.js.
// ==========================================================

import { firebaseConfig } from "../config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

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
