// ==========================================================
// calculos.js
// Contas, saldos, faturas e médias. Só calcula, não mexe na tela.
// ==========================================================

import { estado } from "./estado.js";
import { BANCOS, CATEGORIAS_PADRAO, TIPOS_GUARDADOS, REGRAS_DE_DESPESA, REGRAS_DE_RECEITA } from "./constantes.js";
import {
  arredondar, normalizar, somarMeses, montarData, chaveDoMes, somarPorTipo,
  HOJE, HOJE_TEXTO, MES_DE_HOJE, dataParaTexto
} from "./util.js";

// ---------- contas ----------

export function buscarConta(id) {
  return estado.contas.find(function (conta) {
    return conta.id === id;
  });
}

export function nomeDaConta(id) {
  const conta = buscarConta(id);
  if (conta && conta.nome) {
    return conta.nome;
  }
  return "Sem conta";
}

export function bancoDaConta(conta) {
  if (conta && BANCOS[conta.banco]) {
    return BANCOS[conta.banco];
  }
  return BANCOS.outro;
}

// A conta é dinheiro guardado (caixinha ou investimento)?
export function ehGuardado(tipoDaConta) {
  return TIPOS_GUARDADOS.includes(tipoDaConta);
}

// Saldo de uma conta: saldo inicial + entradas - saídas.
// Se "ateData" for informada, considera só os lançamentos até essa data.
export function saldoDaConta(id, ateData) {
  const conta = buscarConta(id);
  let saldo = conta ? conta.saldoInicial : 0;

  for (const lancamento of estado.lancamentos) {
    if (ateData && lancamento.data > ateData) {
      continue;
    }
    if (lancamento.tipo === "t") {
      // transferência: entra numa conta e sai de outra
      if (lancamento.para === id) {
        saldo += lancamento.valor;
      }
      if (lancamento.de === id) {
        saldo -= lancamento.valor;
      }
    } else if ((lancamento.conta || "") === id) {
      if (lancamento.tipo === "r") {
        saldo += lancamento.valor;
      } else {
        saldo -= lancamento.valor;
      }
    }
  }
  return arredondar(saldo);
}

// Texto de onde o lançamento foi pago. Ex.: "Cartão Nubank (crédito)"
export function ondeFoiPago(lancamento) {
  if (lancamento.cartao && lancamento.pag === "debito") {
    return nomeDaConta(lancamento.cartao) + " (débito)";
  }
  let texto = nomeDaConta(lancamento.conta);
  if (lancamento.pag === "credito") {
    texto += " (crédito)";
  }
  return texto;
}

// Para despesas no cartão com função débito: decide em qual conta o valor cai.
// No débito sai da conta corrente; no crédito vai para a fatura do cartão.
export function contaEPagamento(contaId, pagamento, tipo) {
  const conta = buscarConta(contaId);
  const ehCartao = tipo === "d" && conta && conta.tipo === "cartao";
  const noDebito = ehCartao && conta.debito && pagamento === "debito";

  const resultado = {
    conta: noDebito ? conta.debito : (contaId || ""),
    cartao: undefined,
    pag: undefined
  };
  if (noDebito) {
    resultado.cartao = conta.id;
  }
  if (ehCartao && conta.debito) {
    resultado.pag = noDebito ? "debito" : "credito";
  }
  return resultado;
}

// ---------- categorias ----------

// Lista de categorias (padrão + criadas pelo usuário), sempre com "Outros" no fim
export function categorias(tipo) {
  const padrao = CATEGORIAS_PADRAO[tipo].filter(function (c) {
    return c !== "Outros";
  });
  const extras = estado.categoriasExtras[tipo].filter(function (c) {
    return !padrao.includes(c) && c !== "Outros";
  });
  return [...padrao, ...extras, "Outros"];
}

// Tenta adivinhar a categoria pela descrição.
// Primeiro olha se já existe um lançamento com a mesma descrição; depois usa as palavras-chave.
export function adivinharCategoria(descricao, tipo) {
  const texto = normalizar(descricao);

  const anterior = estado.lancamentos.find(function (l) {
    return l.tipo === tipo && normalizar(l.desc) === texto && l.cat;
  });
  if (anterior) {
    return anterior.cat;
  }

  const regras = tipo === "r" ? REGRAS_DE_RECEITA : REGRAS_DE_DESPESA;
  for (const [expressao, categoria] of regras) {
    if (expressao.test(texto)) {
      return categoria;
    }
  }
  return "Outros";
}

// ---------- faturas do cartão ----------

// O cartão tem dia de fechamento e de vencimento configurados?
export function temCiclo(cartao) {
  return Boolean(cartao && cartao.fechamento > 0 && cartao.vencimento > 0);
}

// Descobre em qual fatura cai uma compra feita numa data.
// Devolve { key: "AAAA-MM" do vencimento, fecha: data, vence: data }
export function cicloDaFatura(cartao, data) {
  const diaFecha = cartao.fechamento || 1;
  const diaVence = cartao.vencimento || 10;
  const ano = Number(data.slice(0, 4));
  const mes = Number(data.slice(5, 7)) - 1;
  const dia = Number(data.slice(8));

  // compra no dia do fechamento ou depois vai para a fatura do mês seguinte
  let anoFecha = ano;
  let mesFecha = mes;
  if (dia >= diaFecha) {
    [anoFecha, mesFecha] = somarMeses(ano, mes, 1);
  }
  const fecha = montarData(anoFecha, mesFecha, diaFecha);

  // se o vencimento for antes do fechamento no calendário, vence no mês seguinte
  let anoVence = anoFecha;
  let mesVence = mesFecha;
  if (!(diaVence > diaFecha)) {
    [anoVence, mesVence] = somarMeses(anoFecha, mesFecha, 1);
  }
  const vence = montarData(anoVence, mesVence, diaVence);

  return { key: vence.slice(0, 7), fecha: fecha, vence: vence };
}

// Monta todas as faturas de um cartão, com itens, total, quanto já foi pago e status
export function faturasDoCartao(cartao) {
  const faturas = {};         // por "AAAA-MM"
  const pagosPorFatura = {};  // pagamentos feitos pelo botão "Pagar fatura"
  let pagosSemFatura = 0;     // pagamentos importados do extrato (sem fatura definida)

  function pegarFatura(ciclo) {
    if (!faturas[ciclo.key]) {
      faturas[ciclo.key] = { ...ciclo, itens: [], total: 0, pago: 0 };
    }
    return faturas[ciclo.key];
  }

  // dívida informada ao cadastrar o cartão
  if (cartao.saldoInicial < 0) {
    const dataCadastro = dataParaTexto(new Date(cartao.criado || Date.now()));
    const fatura = pegarFatura(cicloDaFatura(cartao, dataCadastro));
    fatura.itens.push({ id: "", desc: "Saldo anterior do cartão", data: dataCadastro, valor: -cartao.saldoInicial, cat: "" });
    fatura.total -= cartao.saldoInicial;
  }

  for (const l of estado.lancamentos) {
    if (l.tipo === "d" && l.conta === cartao.id) {
      // compra no crédito
      const fatura = pegarFatura(cicloDaFatura(cartao, l.data));
      fatura.itens.push(l);
      fatura.total += l.valor;
    } else if (l.tipo === "r" && l.conta === cartao.id) {
      // estorno
      const fatura = pegarFatura(cicloDaFatura(cartao, l.data));
      fatura.itens.push({ ...l, valor: -l.valor });
      fatura.total -= l.valor;
    } else if (l.tipo === "t" && l.para === cartao.id) {
      // pagamento de fatura
      if (l.fatura) {
        pagosPorFatura[l.fatura] = (pagosPorFatura[l.fatura] || 0) + l.valor;
      } else {
        pagosSemFatura += l.valor;
      }
    } else if (l.tipo === "t" && l.de === cartao.id) {
      pagosSemFatura -= l.valor;
    }
  }

  // faturas marcadas como pagas pelo botão "Pagar fatura"
  for (const chave in cartao.pagas || {}) {
    pagosPorFatura[chave] = (pagosPorFatura[chave] || 0) + cartao.pagas[chave].valor;
  }

  // a fatura atual sempre aparece, mesmo vazia
  pegarFatura(cicloDaFatura(cartao, HOJE_TEXTO));

  const lista = Object.values(faturas).sort(function (a, b) {
    return a.key.localeCompare(b.key);
  });

  // 1º: pagamentos feitos para uma fatura específica
  for (const fatura of lista) {
    fatura.total = arredondar(fatura.total);
    const pagoNela = pagosPorFatura[fatura.key] || 0;
    const usado = Math.max(0, Math.min(fatura.total, pagoNela));
    fatura.pago = usado;
    pagosSemFatura += pagoNela - usado; // o que sobrar vai para as outras
  }
  for (const chave in pagosPorFatura) {
    if (!faturas[chave]) {
      pagosSemFatura += pagosPorFatura[chave];
    }
  }

  // 2º: o resto dos pagamentos quita as faturas mais antigas primeiro
  for (const fatura of lista) {
    const parte = Math.max(0, Math.min(fatura.total - fatura.pago, pagosSemFatura));
    fatura.pago = arredondar(fatura.pago + parte);
    pagosSemFatura -= parte;

    if (fatura.total <= 0.005) {
      fatura.status = HOJE_TEXTO >= fatura.fecha ? "paga" : "aberta";
    } else if (fatura.pago >= fatura.total - 0.005) {
      fatura.status = "paga";
    } else if (HOJE_TEXTO < fatura.fecha) {
      fatura.status = "aberta";
    } else if (HOJE_TEXTO > fatura.vence) {
      fatura.status = "vencida";
    } else {
      fatura.status = "fechada";
    }

    fatura.itens.sort(function (a, b) {
      return b.data.localeCompare(a.data);
    });
  }

  return lista;
}

// Uma data que cai dentro da fatura "AAAA-MM" (usada ao lançar as compras de uma fatura).
// Começa um dia antes do fechamento e volta até achar um dia dessa fatura.
export function dataDentroDaFatura(cartao, chave) {
  const ano = Number(chave.slice(0, 4));
  const mes = Number(chave.slice(5, 7)) - 1;
  const diaFecha = cartao.fechamento || 1;
  const diaVence = cartao.vencimento || 10;

  // mês do fechamento: o mesmo do vencimento, ou o anterior
  const [anoFecha, mesFecha] = diaVence > diaFecha ? [ano, mes] : somarMeses(ano, mes, -1);
  const data = new Date(montarData(anoFecha, mesFecha, diaFecha) + "T12:00");

  for (let i = 0; i < 62; i++) {
    data.setDate(data.getDate() - 1);
    const texto = dataParaTexto(data);
    if (cicloDaFatura(cartao, texto).key === chave) {
      return texto;
    }
  }
  return montarData(ano, mes, 1);
}

// Quanto do limite do cartão está usado: tudo que ainda falta pagar nas faturas
export function limiteUsado(cartao) {
  let usado = 0;
  for (const fatura of faturasDoCartao(cartao)) {
    usado += Math.max(0, fatura.total - fatura.pago);
  }
  return arredondar(usado);
}

// ---------- caixinhas ----------

// Média de despesas dos 3 últimos meses completos que têm lançamentos
export function mediaDeDespesas() {
  const totais = [];
  for (let i = 1; i <= 6 && totais.length < 3; i++) {
    const data = new Date(HOJE.getFullYear(), HOJE.getMonth() - i, 1);
    const chave = chaveDoMes(data.getFullYear(), data.getMonth());
    const doMes = estado.lancamentos.filter(function (l) {
      return l.data.slice(0, 7) === chave;
    });
    if (doMes.length) {
      totais.push(somarPorTipo(doMes, "d"));
    }
  }

  if (!totais.length) {
    const desteMes = estado.lancamentos.filter(function (l) {
      return l.data.slice(0, 7) === MES_DE_HOJE;
    });
    return somarPorTipo(desteMes, "d");
  }

  let soma = 0;
  for (const total of totais) {
    soma += total;
  }
  return soma / totais.length;
}

// Quanto foi guardado por mês, em média, numa caixinha nos últimos 3 meses
export function aporteMensal(idDaCaixinha) {
  const inicio = dataParaTexto(new Date(HOJE.getFullYear(), HOJE.getMonth() - 3, HOJE.getDate()));
  let total = 0;
  for (const l of estado.lancamentos) {
    if (l.tipo !== "t" || l.data < inicio || l.data > HOJE_TEXTO) {
      continue;
    }
    if (l.para === idDaCaixinha) {
      total += l.valor;
    }
    if (l.de === idDaCaixinha) {
      total -= l.valor;
    }
  }
  return total / 3;
}

// ---------- fundos imobiliários ----------

// A conta onde fica o dinheiro investido em fundos
export function contaDosFundos() {
  return estado.contas.find(function (c) {
    return c.fii;
  });
}

// Valor atual (pela cotação) e valor investido (pelo preço médio) de todos os fundos
export function valorDosFundos() {
  let atual = 0;
  let investido = 0;
  let todosComCotacao = true;

  for (const fundo of estado.fundos) {
    const cotacao = estado.cotacoes[fundo.ticker];
    investido += fundo.cotas * fundo.pm;
    if (cotacao && cotacao.preco > 0) {
      atual += fundo.cotas * cotacao.preco;
    } else {
      atual += fundo.cotas * fundo.pm;
      todosComCotacao = false;
    }
  }
  return { atual: arredondar(atual), inv: arredondar(investido), todos: todosComCotacao };
}

// ---------- fixos e assinaturas ----------

// Próxima data (depois de hoje) em que um fixo vai ser lançado. Null se já acabou.
export function proximaData(fixo) {
  let ano = HOJE.getFullYear();
  let mes = HOJE.getMonth();
  let data = montarData(ano, mes, fixo.dia);

  if (data <= HOJE_TEXTO) {
    [ano, mes] = somarMeses(ano, mes, 1);
    data = montarData(ano, mes, fixo.dia);
  }
  if (data.slice(0, 7) < fixo.inicio) {
    data = montarData(Number(fixo.inicio.slice(0, 4)), Number(fixo.inicio.slice(5, 7)) - 1, fixo.dia);
  }
  if (fixo.fim && data.slice(0, 7) > fixo.fim) {
    return null;
  }
  return data;
}

// Texto da conta de um fixo. Ex.: "Cartão Nubank (crédito)"
export function ondeCaiOFixo(fixo) {
  const conta = buscarConta(fixo.conta);
  if (!conta) {
    return "Sem conta";
  }
  let texto = conta.nome;
  if (conta.tipo === "cartao" && conta.debito) {
    texto += fixo.pag === "debito" ? " (débito)" : " (crédito)";
  }
  return texto;
}

