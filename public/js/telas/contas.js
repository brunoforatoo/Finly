// ==========================================================
// telas/contas.js
// Tela "Pagamentos > Bancos e cartões" e a janela de configurar conta ou cartão.
// ==========================================================

import { estado } from "../estado.js";
import { BANCOS, TIPOS_DE_CONTA, SUGESTOES_DE_CONTA } from "../constantes.js";
import {
  $, escapar, dinheiro, arredondar, normalizar, lerNumero, lerValor,
  diaValido, valorParaCampo, aviso, HOJE_TEXTO
} from "../util.js";
import { buscarConta, nomeDaConta, bancoDaConta, saldoDaConta, faturasDoCartao, cicloDaFatura, limiteUsado, temCiclo } from "../calculos.js";
import { iconeDaConta, opcoesDeContas } from "../componentes.js";
import { refConta, refLancamento, novoIdDeConta, gravar, apagar, novoLote, enviarLote } from "../banco-de-dados.js";
import { abrirImportacao } from "../importar.js";
import { abrirNovaFatura } from "./nova-fatura.js";

// Resumo do cartão: fatura atual, quanto pagar agora, fechamento e vencimento
function resumoDoCartao(cartao) {
  const faturas = faturasDoCartao(cartao);
  const chaveAtual = cicloDaFatura(cartao, HOJE_TEXTO).key;
  let aPagar = 0;
  let atual = 0;
  for (const fatura of faturas) {
    if (fatura.status === "fechada" || fatura.status === "vencida") {
      aPagar += fatura.total - fatura.pago;
    }
    if (fatura.key === chaveAtual) {
      atual = fatura.total;
    }
  }

  const partes = [];
  if (aPagar > 0.005) {
    partes.push(`<b class="neg">${escapar(dinheiro(aPagar))} a pagar</b>`);
  }
  if (temCiclo(cartao)) {
    partes.push(`fecha dia ${cartao.fechamento} · vence dia ${cartao.vencimento}`);
  } else {
    partes.push('<span class="neg">configure fechamento e vencimento</span>');
  }
  if (cartao.limite) {
    partes.push("disponível " + escapar(dinheiro(Math.max(0, cartao.limite - limiteUsado(cartao)))));
  }
  return { valor: atual, rotulo: "Fatura atual", texto: partes.join(" · ") };
}

// Resumo de um banco: onde ele é usado
function resumoDoBanco(conta) {
  const fixos = estado.recorrentes.filter(function (r) {
    return r.conta === conta.id;
  }).length;
  const cartoesLigados = estado.contas.filter(function (c) {
    return c.tipo === "cartao" && c.debito === conta.id;
  }).map(function (c) {
    return c.nome;
  });
  const partes = [];
  partes.push(fixos ? `${fixos} fixo${fixos > 1 ? "s" : ""} pago${fixos > 1 ? "s" : ""} por aqui` : "nenhum fixo pago por aqui");
  if (cartoesLigados.length) {
    partes.push("débito do " + cartoesLigados.map(escapar).join(", "));
  }
  return partes.join(" · ");
}

export function desenharContas() {
  let html = "";

  // caixinhas e a conta dos fundos aparecem em Patrimônio
  const visiveis = estado.contas.filter(function (c) {
    return c.tipo !== "reserva" && !c.fii;
  });
  // cartões primeiro
  visiveis.sort(function (a, b) {
    return (a.tipo === "cartao" ? 0 : 1) - (b.tipo === "cartao" ? 0 : 1);
  });

  for (const conta of visiveis) {
    let destaque = "";
    let resumo;
    if (conta.tipo === "cartao") {
      const cartao = resumoDoCartao(conta);
      destaque = `<div class="sal"><small>${cartao.rotulo}</small>${escapar(dinheiro(cartao.valor))}</div>`;
      resumo = cartao.texto;
    } else {
      resumo = resumoDoBanco(conta);
    }
    const botoes = conta.tipo === "cartao"
      ? `<button class="btn ghost" data-nova-fatura="${escapar(conta.id)}">+ Nova fatura</button>`
      : `<button class="btn ghost" data-imp="${escapar(conta.id)}">Importar extrato</button>`;

    html += `<div class="card acct"><div class="band" style="background:${bancoDaConta(conta).cor}"></div><div class="in"><div class="hd">${iconeDaConta(conta)}<div><b>${escapar(conta.nome)}</b><small>${escapar(TIPOS_DE_CONTA[conta.tipo] || "")} · ${escapar(bancoDaConta(conta).nome)}</small></div></div>
      ${destaque}<div class="meta">${resumo}</div></div>
      <div class="ft">${botoes}<button class="btn ghost" data-edit="${escapar(conta.id)}">Configurar</button></div></div>`;
  }
  html += `<button class="addacct" id="addAcct">+ Adicionar banco ou cartão</button>`;
  $("accts").innerHTML = html;

  // lançamentos antigos sem conta (de antes de cadastrar as contas)
  const semConta = estado.lancamentos.filter(function (l) {
    return l.tipo !== "t" && !l.conta;
  });

  const mostrarAviso = semConta.length && estado.contas.length;
  $("semConta").hidden = !mostrarAviso;
  if (mostrarAviso) {
    $("semContaTxt").textContent = semConta.length + " lançamento(s) sem conta. Mover todos para:";
    const escolhida = $("semContaSel").value;
    $("semContaSel").innerHTML = opcoesDeContas(escolhida, false);
  }

  // sugestões de contas que ainda não foram criadas
  const nomesExistentes = estado.contas.map(function (c) {
    return normalizar(c.nome);
  });
  const sugestoes = SUGESTOES_DE_CONTA.filter(function (s) {
    return !nomesExistentes.includes(normalizar(s[0]));
  });
  $("quickCard").hidden = !sugestoes.length;
  let botoes = "";
  for (const [nome, banco] of sugestoes) {
    botoes += `<button data-quick="${escapar(nome)}"><i style="background:${BANCOS[banco].cor}"></i>${escapar(nome)}</button>`;
  }
  $("quick").innerHTML = botoes;

  // o nome nos extratos fica em Configurações, mas é atualizado aqui
  if (document.activeElement !== $("pNome")) {
    $("pNome").value = estado.perfil.nome || "";
  }
}

// ---------- cliques na tela de contas ----------

$("v-contas").addEventListener("click", function (evento) {
  const sugestao = evento.target.closest("[data-quick]");
  if (sugestao) {
    criarContaSugerida(sugestao.dataset.quick);
    return;
  }

  const configurar = evento.target.closest("[data-edit]");
  if (configurar) {
    abrirConta(buscarConta(configurar.dataset.edit));
    return;
  }

  const novaFatura = evento.target.closest("[data-nova-fatura]");
  if (novaFatura) {
    abrirNovaFatura(novaFatura.dataset.novaFatura);
    return;
  }

  const importar = evento.target.closest("[data-imp]");
  if (importar) {
    abrirImportacao(importar.dataset.imp);
    return;
  }

  if (evento.target.closest("#addAcct")) {
    abrirConta(null);
  }
});

// Cria uma conta com um toque (ex.: "Nubank", "Cartão Nubank")
function criarContaSugerida(nome) {
  const [, banco, tipo] = SUGESTOES_DE_CONTA.find(function (s) {
    return s[0] === nome;
  });

  // cartão novo já fica ligado à conta corrente do mesmo banco (para o débito)
  let contaDoDebito = "";
  if (tipo === "cartao") {
    const corrente = estado.contas.find(function (c) {
      return c.tipo === "corrente" && c.banco === banco;
    });
    if (corrente && corrente.id) {
      contaDoDebito = corrente.id;
    }
  }

  gravar(refConta(), { nome: nome, banco: banco, tipo: tipo, debito: contaDoDebito, saldoInicial: 0, criado: Date.now() });
  aviso(nome + " adicionado. Toque em “Configurar” para completar os dados.");
}

// Mover lançamentos sem conta para uma conta
$("semContaBtn").onclick = function () {
  const destino = $("semContaSel").value;
  if (!destino) {
    return;
  }
  const ids = estado.lancamentos.filter(function (l) {
    return l.tipo !== "t" && !l.conta;
  }).map(function (l) {
    return l.id;
  });

  // o Firestore aceita até 500 operações por lote
  for (let i = 0; i < ids.length; i += 450) {
    const lote = novoLote();
    for (const id of ids.slice(i, i + 450)) {
      lote.update(refLancamento(id), { conta: destino });
    }
    enviarLote(lote);
  }
  aviso(ids.length + " lançamento(s) movido(s) para " + nomeDaConta(destino) + ".");
};

// ---------- janela "Configurar conta" ----------

let contaEditada = null;      // id da conta aberta (null = conta nova)
let confirmarExclusao = false;

export function abrirConta(conta) {
  contaEditada = conta ? conta.id : null;
  confirmarExclusao = false;
  $("cDel").textContent = "Excluir";
  $("cmsg").textContent = "";

  if (!conta) {
    $("cT").textContent = "Nova conta";
  } else if (conta.tipo === "cartao") {
    $("cT").textContent = "Configurar cartão";
  } else {
    $("cT").textContent = "Configurar conta";
  }
  $("cDel").hidden = !conta;

  // listas de bancos e tipos
  let bancos = "";
  for (const [codigo, banco] of Object.entries(BANCOS)) {
    bancos += `<option value="${codigo}">${escapar(banco.nome)}</option>`;
  }
  $("cBanco").innerHTML = bancos;

  let tipos = "";
  for (const [codigo, nome] of Object.entries(TIPOS_DE_CONTA)) {
    if (codigo !== "reserva") {
      tipos += `<option value="${codigo}">${escapar(nome)}</option>`;
    }
  }
  $("cTipo").innerHTML = tipos;

  $("cNome").value = conta ? conta.nome : "";
  nomeSugerido = "";
  $("cBanco").value = (conta && conta.banco) || "nubank";
  $("cTipo").value = (conta && conta.tipo) || "corrente";

  // no cartão o saldo aparece positivo como "quanto deve"
  const saldo = conta ? saldoDaConta(conta.id, HOJE_TEXTO) : 0;
  if (conta) {
    $("cSaldo").value = valorParaCampo(conta.tipo === "cartao" ? -saldo : saldo);
  } else {
    $("cSaldo").value = "";
  }

  // contas que podem receber o débito do cartão
  const correntes = estado.contas.filter(function (c) {
    return c.tipo === "corrente" || c.tipo === "carteira";
  });
  let opcoesDebito = `<option value="">Não, só crédito</option>`;
  for (const c of correntes) {
    opcoesDebito += `<option value="${escapar(c.id)}">Sim, sai da conta ${escapar(c.nome)}</option>`;
  }
  $("cDeb").innerHTML = opcoesDebito;
  $("cDeb").value = conta ? (conta.debito || "") : "";

  $("cFecha").value = (conta && conta.fechamento) || "";
  $("cVence").value = (conta && conta.vencimento) || "";
  $("cLim").value = conta && conta.limite ? valorParaCampo(conta.limite) : "";

  ajustarCamposDoTipo();
  $("cSheet").hidden = false;
  setTimeout(function () {
    (conta ? $("cSaldo") : $("cNome")).focus();
  }, 50);
}

// Mostra os campos de cartão só quando o tipo é cartão
function ajustarCamposDoTipo() {
  const ehCartao = $("cTipo").value === "cartao";
  $("cDebW").hidden = !ehCartao;
  document.querySelectorAll(".cardf").forEach(function (campo) {
    campo.hidden = !ehCartao;
  });

  // cartão novo: sugere a conta corrente do mesmo banco para o débito
  if (ehCartao && !contaEditada && !$("cDeb").value) {
    const mesmaBanco = estado.contas.find(function (c) {
      return c.tipo === "corrente" && c.banco === $("cBanco").value;
    });
    if (mesmaBanco) {
      $("cDeb").value = mesmaBanco.id;
    }
  }

  if (ehCartao) {
    $("cSalLbl").textContent = "Fatura em aberto hoje";
    $("cSalHelp").textContent = "Quanto você deve no cartão agora (fatura atual + compras já feitas). Use 0 se estiver zerado.";
  } else {
    $("cSalLbl").textContent = "Saldo atual (hoje)";
    $("cSalHelp").textContent = "Quanto tem na conta agora, igual ao app do banco. Pode ser negativo (ex.: -150,00).";
  }
}

// Conta nova: sugere o nome pelo banco e pelo tipo (ex.: "Cartão Nubank")
let nomeSugerido = "";
function sugerirNome() {
  if (contaEditada || ($("cNome").value.trim() && $("cNome").value !== nomeSugerido)) {
    return;
  }
  const banco = BANCOS[$("cBanco").value];
  if (!banco || $("cBanco").value === "outro") {
    return;
  }
  const nome = banco.nome.replace("Banco do Brasil", "BB");
  nomeSugerido = $("cTipo").value === "cartao" ? "Cartão " + nome : banco.nome;
  $("cNome").value = nomeSugerido;
}

$("cTipo").onchange = function () {
  ajustarCamposDoTipo();
  sugerirNome();
};
$("cBanco").onchange = function () {
  if (!contaEditada) {
    $("cDeb").value = "";
    ajustarCamposDoTipo();
    sugerirNome();
  }
};
$("cCancel").onclick = function () {
  $("cSheet").hidden = true;
};

$("cForm").addEventListener("submit", function (evento) {
  evento.preventDefault();

  const nome = $("cNome").value.trim();
  if (!nome) {
    $("cmsg").textContent = "Dê um nome à conta.";
    return;
  }

  const tipo = $("cTipo").value;
  let saldoInformado = $("cSaldo").value.trim() ? lerNumero($("cSaldo").value) : 0;
  if (!isFinite(saldoInformado)) {
    $("cmsg").textContent = "Saldo inválido.";
    return;
  }
  if (tipo === "cartao") {
    saldoInformado = -Math.abs(saldoInformado); // no cartão o saldo é a dívida
  }

  const id = contaEditada || novoIdDeConta();

  // saldo inicial = saldo informado hoje − movimentos até hoje
  const contaAntiga = buscarConta(id);
  const saldoInicialAntigo = contaAntiga ? contaAntiga.saldoInicial : 0;
  const movimentos = saldoDaConta(id, HOJE_TEXTO) - saldoInicialAntigo;

  const ehCartao = tipo === "cartao";
  gravar(refConta(id), {
    nome: nome,
    banco: $("cBanco").value,
    tipo: tipo,
    debito: ehCartao ? $("cDeb").value : "",
    fechamento: ehCartao ? diaValido($("cFecha").value) : 0,
    vencimento: ehCartao ? diaValido($("cVence").value) : 0,
    limite: ehCartao ? (lerValor($("cLim").value) || 0) : 0,
    saldoInicial: arredondar(saldoInformado - movimentos),
    pagas: (contaAntiga && contaAntiga.pagas) || {},
    criado: (contaAntiga && contaAntiga.criado) || Date.now()
  });
  $("cSheet").hidden = true;
});

// Excluir (pede confirmação; só deixa se a conta não tiver lançamentos)
$("cDel").onclick = function () {
  const usados = estado.lancamentos.filter(function (l) {
    return l.conta === contaEditada || l.de === contaEditada || l.para === contaEditada || l.cartao === contaEditada;
  }).length;
  if (usados) {
    $("cmsg").textContent = `Esta conta tem ${usados} lançamento(s). Exclua ou mova-os antes.`;
    return;
  }
  // fixos, caixinhas e cartões que dependem desta conta
  const fixos = estado.recorrentes.filter(function (r) {
    return r.conta === contaEditada;
  });
  if (fixos.length) {
    $("cmsg").textContent = `${fixos.length} fixo(s) usam esta conta (ex.: ${fixos[0].desc}). Mude a conta deles em Fixos e assinaturas antes.`;
    return;
  }
  const dependentes = estado.contas.filter(function (c) {
    return c.origem === contaEditada || c.debito === contaEditada;
  });
  if (dependentes.length) {
    $("cmsg").textContent = `${dependentes[0].nome} usa esta conta. Troque isso em “Configurar” ou “Editar” dele antes.`;
    return;
  }
  if (!confirmarExclusao) {
    confirmarExclusao = true;
    $("cDel").textContent = "Confirmar exclusão";
    return;
  }
  apagar(refConta(contaEditada));
  $("cSheet").hidden = true;
};
