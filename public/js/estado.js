// ==========================================================
// estado.js
// Guarda os dados que o app carregou do banco e as escolhas
// atuais da tela. Todos os outros arquivos leem daqui.
// ==========================================================

import { HOJE } from "./util.js";

export const estado = {
  usuario: null,               // id do usuário logado (uid do Firebase)

  // dados que vêm do banco
  lancamentos: [],             // receitas, despesas e transferências
  contas: [],                  // contas, cartões, caixinhas e a conta de fundos
  recorrentes: [],             // fixos e assinaturas
  fundos: [],                  // fundos imobiliários (ativos)
  limites: {},                 // orçamento: { categoria: limite }
  perfil: { nome: "", brapi: "" },
  categoriasExtras: { d: [], r: [] },

  // controle do carregamento
  lancamentosDoServidor: false, // já chegou a lista completa do servidor?
  recorrentesProntos: false,
  recorrentesGerados: new Set(), // ids de lançamentos automáticos já criados nesta sessão

  // cotações dos fundos
  cotacoes: {},                 // { MXRF11: { preco, var, nome } }
  infoCotacoes: { hora: 0, erro: "" },

  // tela
  telaAtual: "geral",
  mesEscolhido: [HOJE.getFullYear(), HOJE.getMonth()], // [ano, mês de 0 a 11]
  ultimaTelaDaSecao: {},
  cartaoDaFatura: null          // filtro da tela de faturas: id do cartão ou "*" (todos)
};

// Para não criar dependência circular entre os arquivos, a função que
// redesenha as telas e a que troca de tela são registradas pelo app.js.
const acoes = { redesenhar: null, irPara: null };

export function registrarAcoes(redesenhar, irPara) {
  acoes.redesenhar = redesenhar;
  acoes.irPara = irPara;
}

// Atualiza todas as telas com os dados atuais
export function redesenhar() {
  acoes.redesenhar();
}

// Mostra outra tela (ex.: "contas", "faturas")
export function irPara(tela) {
  acoes.irPara(tela);
}
