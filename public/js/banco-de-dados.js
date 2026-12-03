// ==========================================================
// banco-de-dados.js
// Tudo o que grava ou apaga no Firestore passa por aqui.
//
// Estrutura no banco (cada usuário só vê a própria pasta):
//   users/{uid}/lancamentos/{id}
//   users/{uid}/contas/{id}
//   users/{uid}/recorrentes/{id}
//   users/{uid}/ativos/{TICKER}
//   users/{uid}/config/orcamento | perfil | categorias
// ==========================================================

import { collection, doc, setDoc, updateDoc, deleteDoc, writeBatch } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./firebase.js";
import { estado } from "./estado.js";
import { mostrarStatus, aviso } from "./util.js";

// Quando uma gravação falha
export function erroAoSalvar(erro) {
  const codigo = (erro && erro.code) || "erro";
  mostrarStatus("Erro ao salvar (" + codigo + ")", "err");
  aviso("Não foi possível salvar no servidor.");
}

// ---------- caminhos ----------

export function pastaLancamentos() {
  return collection(db, "users", estado.usuario, "lancamentos");
}

export function pastaContas() {
  return collection(db, "users", estado.usuario, "contas");
}

export function pastaRecorrentes() {
  return collection(db, "users", estado.usuario, "recorrentes");
}

export function pastaFundos() {
  return collection(db, "users", estado.usuario, "ativos");
}

export function documentoDeConfig(nome) {
  return doc(db, "users", estado.usuario, "config", nome);
}

// Referência de um lançamento. Sem id, cria um id novo.
export function refLancamento(id) {
  if (id) {
    return doc(pastaLancamentos(), id);
  }
  return doc(pastaLancamentos());
}

export function refConta(id) {
  if (id) {
    return doc(pastaContas(), id);
  }
  return doc(pastaContas());
}

export function refRecorrente(id) {
  if (id) {
    return doc(pastaRecorrentes(), id);
  }
  return doc(pastaRecorrentes());
}

export function refFundo(ticker) {
  return doc(db, "users", estado.usuario, "ativos", ticker);
}

// Gera um id novo de conta sem gravar nada ainda
export function novoIdDeConta() {
  return doc(pastaContas()).id;
}

export function novoIdDeLancamento() {
  return doc(pastaLancamentos()).id;
}

// ---------- gravar ----------

// Grava (substitui) um documento
export function gravar(referencia, dados) {
  setDoc(referencia, dados).catch(erroAoSalvar);
}

// Grava só alguns campos, mantendo os outros
export function gravarJuntando(referencia, dados) {
  setDoc(referencia, dados, { merge: true }).catch(erroAoSalvar);
}

// Atualiza campos de um documento que já existe
export function atualizar(referencia, campos) {
  updateDoc(referencia, campos).catch(erroAoSalvar);
}

export function apagar(referencia) {
  deleteDoc(referencia).catch(erroAoSalvar);
}

// Lote: várias gravações de uma vez
export function novoLote() {
  return writeBatch(db);
}

export function enviarLote(lote) {
  lote.commit().catch(erroAoSalvar);
}

// Salva só alguns campos do perfil (nome, chave da brapi, guia)
export function salvarPerfil(campos) {
  gravarJuntando(documentoDeConfig("perfil"), campos);
}

// Grava esperando a gravação anterior terminar (usado no orçamento, que salva a cada campo alterado)
let filaDeGravacao = Promise.resolve();
export function gravarEmOrdem(referencia, dados) {
  filaDeGravacao = filaDeGravacao.then(function () {
    return setDoc(referencia, dados);
  }).catch(erroAoSalvar);
}

// Apaga uma lista de documentos, em lotes de até 450 (o limite do Firestore é 500).
// Espera cada lote terminar antes de mandar o próximo.
export async function apagarDocumentos(referencias) {
  for (let i = 0; i < referencias.length; i += 450) {
    const lote = writeBatch(db);
    for (const referencia of referencias.slice(i, i + 450)) {
      lote.delete(referencia);
    }
    await lote.commit();
  }
}
