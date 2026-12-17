// ==========================================================
// lancamento.js
// Janela de "Novo lançamento" / "Editar lançamento":
// despesa, receita ou transferência, com parcelas e repetição.
// ==========================================================

import { estado, redesenhar } from "./estado.js";
import {
  $, escapar, dinheiro, lerValor, chaveDoMes, somarMeses, montarData, semCamposVazios,
  valorParaCampo, aviso, HOJE_TEXTO
} from "./util.js";
import { buscarConta, nomeDaConta, categorias, ehGuardado } from "./calculos.js";
import { opcoesDeContas } from "./componentes.js";
import {
  refLancamento, refRecorrente, novoIdDeLancamento, gravar, atualizar, apagar, novoLote, enviarLote
} from "./banco-de-dados.js";

let tipo = "d";               // d = despesa, r = receita, t = transferência
let pagamento = "credito";    // crédito ou débito (só para cartão com débito)
let lancamentoEditado = null; // id do lançamento aberto (null = novo)
let confirmarExclusao = false;

// opções de parcelas: À vista, 2x, 3x ... 24x
let opcoesDeParcelas = "";
for (let i = 0; i < 24; i++) {
  const texto = i ? (i + 1) + "x" : "À vista";
  opcoesDeParcelas += `<option value="${i + 1}">${texto}</option>`;
}
$("fParc").innerHTML = opcoesDeParcelas;

// ---------- campos que aparecem ou somem ----------

export function escolherPagamento(novoPagamento) {
  pagamento = novoPagamento;
  [...$("fPag").children].forEach(function (b) {
    b.setAttribute("aria-pressed", b.dataset.p === novoPagamento);
  });
  atualizarCamposDoPagamento();
}

// Mostra "Crédito | Débito", parcelas e "Repetir todo mês" quando fazem sentido
export function atualizarCamposDoPagamento() {
  const conta = buscarConta($("fConta").value);
  const ehCartao = conta && conta.tipo === "cartao";
  const mostrarPagamento = tipo === "d" && ehCartao && Boolean(conta.debito);
  $("fPagW").hidden = !mostrarPagamento;

  // parcelas: só despesa nova no crédito
  const podeParcelar = tipo === "d" && ehCartao && (!conta.debito || pagamento === "credito") && !lancamentoEditado;
  $("wParc").hidden = !podeParcelar;
  if ($("wParc").hidden) {
    $("fParc").value = "1";
  }

  // repetir todo mês: só em lançamento novo que não seja transferência
  $("wRep").hidden = Boolean(lancamentoEditado) || tipo === "t";
  $("fMore").hidden = $("wRep").hidden && $("wParc").hidden;

  if (mostrarPagamento) {
    if (pagamento === "debito") {
      $("fPagH").textContent = `Sai na hora da conta ${nomeDaConta(conta.debito)}.`;
    } else {
      $("fPagH").textContent = `Vai para a fatura do ${conta.nome}.`;
    }
  }
}

$("fPag").onclick = function (evento) {
  const botao = evento.target.closest("[data-p]");
  if (botao) {
    escolherPagamento(botao.dataset.p);
  }
};
$("fConta").onchange = atualizarCamposDoPagamento;

// Despesa, receita ou transferência
export function escolherTipo(novoTipo, categoria) {
  tipo = novoTipo;
  [...$("tipo").children].forEach(function (b) {
    b.setAttribute("aria-pressed", b.dataset.t === novoTipo);
  });

  const transferencia = novoTipo === "t";
  $("wConta").hidden = transferencia;
  $("wCat").hidden = transferencia;
  $("wDe").hidden = !transferencia;
  $("wPara").hidden = !transferencia;

  if (!transferencia) {
    const lista = categorias(novoTipo).slice();
    if (categoria && !lista.includes(categoria)) {
      lista.push(categoria); // categoria antiga que não existe mais
    }
    $("fCat").innerHTML = lista.map(function (c) {
      return `<option>${escapar(c)}</option>`;
    }).join("");
    if (categoria) {
      $("fCat").value = categoria;
    }
  }
  atualizarCamposDoPagamento();
}

// ---------- abrir e fechar ----------

export function abrirLancamento(lancamento) {
  lancamentoEditado = lancamento ? lancamento.id : null;
  confirmarExclusao = false;
  $("fDel").textContent = "Excluir";
  $("fmsg").textContent = "";
  $("dlgT").textContent = lancamento ? "Editar lançamento" : "Novo lançamento";
  $("fDel").hidden = !lancamento;

  // conta que aparece escolhida
  let contaPadrao;
  if (lancamento) {
    // compra no débito de um cartão aparece no cartão (e não na conta corrente)
    contaPadrao = lancamento.cartao && lancamento.pag === "debito" ? lancamento.cartao : (lancamento.conta || "");
  } else {
    const primeira = estado.contas.find(function (c) {
      return !ehGuardado(c.tipo);
    });
    contaPadrao = (primeira && primeira.id) || "";
  }

  pagamento = lancamento && lancamento.pag === "debito" ? "debito" : "credito";
  [...$("fPag").children].forEach(function (b) {
    b.setAttribute("aria-pressed", b.dataset.p === pagamento);
  });

  $("fConta").innerHTML = opcoesDeContas(contaPadrao);

  const primeiraConta = estado.contas[0] && estado.contas[0].id;
  const segundaConta = estado.contas[1] && estado.contas[1].id;
  $("fDe").innerHTML = opcoesDeContas((lancamento && lancamento.de) || primeiraConta, false);
  $("fPara").innerHTML = opcoesDeContas((lancamento && lancamento.para) || segundaConta || primeiraConta, false);

  escolherTipo(lancamento ? lancamento.tipo : "d", lancamento && lancamento.cat);

  $("fValor").value = lancamento ? valorParaCampo(lancamento.valor) : "";
  $("fDesc").value = lancamento ? lancamento.desc : "";

  // data: hoje se o mês escolhido for o atual, senão o dia 1 do mês escolhido
  if (lancamento) {
    $("fData").value = lancamento.data;
  } else {
    const mesEscolhido = chaveDoMes(estado.mesEscolhido[0], estado.mesEscolhido[1]);
    $("fData").value = mesEscolhido === HOJE_TEXTO.slice(0, 7) ? HOJE_TEXTO : mesEscolhido + "-01";
  }

  $("fRep").checked = false;
  $("fParc").value = "1";
  $("fMore").open = false;
  atualizarCamposDoPagamento();

  $("sheet").hidden = false;
  setTimeout(function () {
    $("fValor").focus();
  }, 50);
}

export function fecharLancamento() {
  $("sheet").hidden = true;
  lancamentoEditado = null;
}

$("addTop").onclick = function () {
  abrirLancamento(null);
};
$("addTab").onclick = function () {
  abrirLancamento(null);
};
$("fCancel").onclick = fecharLancamento;

$("tipo").onclick = function (evento) {
  const botao = evento.target.closest("button");
  if (!botao) {
    return;
  }
  if (botao.dataset.t === "t" && estado.contas.length < 2) {
    $("fmsg").textContent = "Cadastre pelo menos duas contas para registrar transferências.";
    return;
  }
  $("fmsg").textContent = "";
  escolherTipo(botao.dataset.t);
};

// Clicar em qualquer lançamento (lista ou tabela) abre para editar
document.addEventListener("click", function (evento) {
  const linha = evento.target.closest(".tx[data-id],tr[data-id]");
  if (!linha) {
    return;
  }
  const lancamento = estado.lancamentos.find(function (l) {
    return l.id === linha.dataset.id;
  });
  if (lancamento) {
    abrirLancamento(lancamento);
  }
});

// ---------- salvar ----------

$("form").addEventListener("submit", function (evento) {
  evento.preventDefault();

  const valor = lerValor($("fValor").value);
  if (!valor) {
    $("fmsg").textContent = "Informe um valor válido.";
    return;
  }
  if (!estado.usuario) {
    $("fmsg").textContent = "Sem conexão.";
    return;
  }

  const antigo = lancamentoEditado && estado.lancamentos.find(function (l) {
    return l.id === lancamentoEditado;
  });
  const base = {
    valor: valor,
    data: $("fData").value || HOJE_TEXTO,
    criado: antigo ? antigo.criado : Date.now()
  };

  let dados;
  if (tipo === "t") {
    // transferência entre duas contas
    const de = $("fDe").value;
    const para = $("fPara").value;
    if (!de || !para || de === para) {
      $("fmsg").textContent = "Escolha duas contas diferentes.";
      return;
    }
    // mantém o vínculo com o extrato importado se a conta não mudou
    const mesmaOrigem = antigo && antigo.tipo === "t" && antigo.de === de;
    const mesmoDestino = antigo && antigo.tipo === "t" && antigo.para === para;
    dados = {
      ...base,
      tipo: "t",
      de: de,
      para: para,
      desc: $("fDesc").value.trim() || "Transferência",
      extDe: mesmaOrigem ? antigo.extDe || null : null,
      extPara: mesmoDestino ? antigo.extPara || null : null
    };
  } else {
    // despesa ou receita
    const conta = buscarConta($("fConta").value);
    const ehCartao = tipo === "d" && conta && conta.tipo === "cartao";
    const noDebito = ehCartao && conta.debito && pagamento === "debito";

    let pag;
    if (ehCartao && conta.debito) {
      pag = noDebito ? "debito" : "credito";
    }
    dados = {
      ...base,
      tipo: tipo,
      desc: $("fDesc").value.trim() || "Sem descrição",
      cat: $("fCat").value,
      conta: noDebito ? conta.debito : ($("fConta").value || ""),
      cartao: noDebito ? conta.id : undefined,
      pag: pag,
      ext: antigo && antigo.tipo === tipo ? antigo.ext || null : null
    };
  }

  // Ao editar, mantém o que a janela não mostra: o fixo de origem, a parcela
  // e a fatura paga por uma transferência (senão essas ligações se perdem)
  if (antigo) {
    if (antigo.rec && tipo !== "t") {
      dados.rec = antigo.rec;
    }
    if (antigo.parc && tipo === "d") {
      dados.parc = antigo.parc;
    }
    if (antigo.fatura && tipo === "t" && dados.para === antigo.para) {
      dados.fatura = antigo.fatura;
    }
  }

  // "Repetir todo mês": cria uma recorrência em vez de um lançamento
  if (!lancamentoEditado && tipo !== "t" && $("fRep").checked) {
    const contaId = $("fConta").value;
    const conta = buscarConta(contaId);
    const usaPagamento = tipo === "d" && conta && conta.tipo === "cartao" && conta.debito;
    const dia = Number(dados.data.slice(8));
    gravar(refRecorrente(), semCamposVazios({
      tipo: tipo,
      valor: valor,
      desc: dados.desc,
      cat: dados.cat,
      conta: contaId,
      pag: usaPagamento ? pagamento : "",
      dia: dia,
      inicio: dados.data.slice(0, 7),
      fim: null,
      ativo: true,
      pulados: [],
      criado: Date.now()
    }));
    aviso(`Recorrência criada: “${dados.desc}” vai aparecer todo dia ${dia}.`);
    fecharLancamento();
    redesenhar();
    return;
  }

  // Compra parcelada: uma parcela em cada mês
  const parcelas = Number($("fParc").value) || 1;
  if (!lancamentoEditado && tipo === "d" && parcelas > 1) {
    const idDoGrupo = novoIdDeLancamento();
    const valorDaParcela = Math.floor(valor / parcelas * 100) / 100;
    const anoInicial = Number(dados.data.slice(0, 4));
    const mesInicial = Number(dados.data.slice(5, 7)) - 1;
    const dia = Number(dados.data.slice(8));
    const lote = novoLote();

    for (let i = 0; i < parcelas; i++) {
      const [ano, mes] = somarMeses(anoInicial, mesInicial, i);
      // a última parcela leva os centavos que sobraram
      const valorDesta = i === parcelas - 1 ? Math.round((valor - valorDaParcela * (parcelas - 1)) * 100) / 100 : valorDaParcela;
      lote.set(refLancamento(), semCamposVazios({
        ...dados,
        valor: valorDesta,
        desc: dados.desc + " (" + (i + 1) + "/" + parcelas + ")",
        data: montarData(ano, mes, dia),
        parc: { id: idDoGrupo, n: i + 1, de: parcelas },
        criado: Date.now() + i
      }));
    }
    enviarLote(lote);
    aviso(`${parcelas} parcelas de ${dinheiro(valorDaParcela)} lançadas nas próximas faturas.`);
    fecharLancamento();
    redesenhar();
    return;
  }

  // Lançamento normal
  gravar(refLancamento(lancamentoEditado), semCamposVazios(dados));
  const [ano, mes] = dados.data.split("-");
  estado.mesEscolhido = [Number(ano), Number(mes) - 1];
  fecharLancamento();
  redesenhar();
});

// ---------- excluir ----------

$("fDel").onclick = function () {
  if (!confirmarExclusao) {
    confirmarExclusao = true;
    $("fDel").textContent = "Confirmar exclusão";
    return;
  }

  // se for um lançamento automático de um fixo, anota o mês como "pulado" para não ser criado de novo
  const lancamento = estado.lancamentos.find(function (l) {
    return l.id === lancamentoEditado;
  });
  if (lancamento && lancamento.rec) {
    const fixo = estado.recorrentes.find(function (r) {
      return r.id === lancamento.rec;
    });
    if (fixo) {
      // o mês vem do id ("rec_{fixo}_{AAAA-MM}"), que continua certo mesmo se a data foi editada
      const doId = lancamento.id.match(/_(\d{4}-\d\d)$/);
      const mes = doId ? doId[1] : lancamento.data.slice(0, 7);
      const pulados = [...new Set([...fixo.pulados, mes])];
      atualizar(refRecorrente(fixo.id), { pulados: pulados });
    }
  }

  apagar(refLancamento(lancamentoEditado));
  fecharLancamento();
};

// Usado quando a janela é fechada clicando fora dela
export function esquecerLancamentoAberto() {
  lancamentoEditado = null;
}
