// ==========================================================
// telas/relatorios.js
// Tela "Relatórios": gastos por mês, categorias, faturas por cartão,
// evolução do dinheiro guardado e os limites de gasto.
// ==========================================================

import { estado } from "../estado.js";
import { MESES, MESES_CURTOS } from "../constantes.js";
import { $, escapar, dinheiro, chaveDoMes, somarPorTipo, montarData, HOJE, MES_DE_HOJE } from "../util.js";
import { saldoDaConta, ehGuardado, contaDosFundos, valorDosFundos, faturasDoCartao } from "../calculos.js";
import { marcasDoEixo, linhasDeFundo } from "../graficos.js";
import { despesasPorCategoria } from "./inicio.js";
import { desenharOrcamento } from "./orcamento.js";

// Quantos meses o relatório mostra (6 ou 12)
let quantidadeDeMeses = 6;

// Lista dos meses do período, do mais antigo até o mês atual
function mesesDoPeriodo() {
  const meses = [];
  for (let i = quantidadeDeMeses - 1; i >= 0; i--) {
    const data = new Date(HOJE.getFullYear(), HOJE.getMonth() - i, 1);
    const chave = chaveDoMes(data.getFullYear(), data.getMonth());
    const doMes = estado.lancamentos.filter(function (l) {
      return l.data.slice(0, 7) === chave;
    });
    meses.push({
      chave: chave,
      ano: data.getFullYear(),
      mes: data.getMonth(),
      nome: MESES_CURTOS[data.getMonth()],
      lancamentos: doMes,
      despesas: somarPorTipo(doMes, "d"),
      atual: chave === MES_DE_HOJE
    });
  }
  return meses;
}

// Média de gastos dos meses já terminados que têm lançamentos
function mediaDosMeses(meses) {
  let usados = meses.filter(function (m) {
    return !m.atual && m.lancamentos.length;
  });
  if (!usados.length) {
    usados = meses.filter(function (m) {
      return m.lancamentos.length;
    });
  }
  if (!usados.length) {
    return { media: 0, quantos: 0 };
  }
  let soma = 0;
  for (const m of usados) {
    soma += m.despesas;
  }
  return { media: soma / usados.length, quantos: usados.length };
}

// Total por mês dos fixos e assinaturas de despesa que estão ativos
function totalDosFixos() {
  let total = 0;
  let quantos = 0;
  for (const fixo of estado.recorrentes) {
    const valeNesteMes = fixo.ativo && fixo.inicio <= MES_DE_HOJE && (!fixo.fim || fixo.fim >= MES_DE_HOJE);
    if (fixo.tipo === "d" && valeNesteMes) {
      total += fixo.valor;
      quantos++;
    }
  }
  return { total: total, quantos: quantos };
}

// Caixinhas e fundos no fim de cada mês
function guardadoPorMes(meses) {
  const caixinhas = estado.contas.filter(function (c) {
    return ehGuardado(c.tipo) && !c.fii;
  });
  const fundos = contaDosFundos();

  return meses.map(function (m) {
    const fimDoMes = montarData(m.ano, m.mes, 31);
    let emCaixinhas = 0;
    for (const c of caixinhas) {
      emCaixinhas += saldoDaConta(c.id, fimDoMes);
    }
    const emFundos = fundos ? saldoDaConta(fundos.id, fimDoMes) : 0;
    return {
      nome: m.nome,
      atual: m.atual,
      caixinhas: Math.max(0, emCaixinhas),
      fundos: Math.max(0, emFundos)
    };
  });
}

// ---------- desenhar a tela ----------

export function desenharRelatorios() {
  const meses = mesesDoPeriodo();

  // --- números do topo ---
  const { media, quantos } = mediaDosMeses(meses);
  $("relMedia").textContent = dinheiro(media);
  $("relMediaSub").textContent = quantos
    ? `Média de ${quantos} ${quantos > 1 ? "meses" : "mês"} com lançamentos`
    : "Ainda sem lançamentos no período";

  let pico = null;
  for (const m of meses) {
    if (m.despesas > 0 && (!pico || m.despesas > pico.despesas)) {
      pico = m;
    }
  }
  $("relPico").textContent = pico ? dinheiro(pico.despesas) : "—";
  $("relPicoSub").textContent = pico ? MESES[pico.mes] + " de " + pico.ano : "Nenhuma despesa no período";

  const fixos = totalDosFixos();
  $("relFixos").textContent = dinheiro(fixos.total);
  if (fixos.quantos && media > 0) {
    const parte = (fixos.total / media * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
    $("relFixosSub").textContent = `${fixos.quantos} por mês · ${parte}% do gasto médio`;
  } else {
    $("relFixosSub").textContent = fixos.quantos ? `${fixos.quantos} por mês` : "Nenhum fixo cadastrado";
  }

  let emCaixinhas = 0;
  for (const c of estado.contas) {
    if (ehGuardado(c.tipo) && !c.fii) {
      emCaixinhas += saldoDaConta(c.id);
    }
  }
  const emFundos = valorDosFundos().atual;
  $("relPatr").textContent = dinheiro(emCaixinhas + emFundos);
  $("relPatrSub").textContent = `Caixinhas ${dinheiro(emCaixinhas)} · Fundos ${dinheiro(emFundos)}`;

  desenharCategorias(meses);
  desenharTabelaDeFaturas(meses);
  desenharGraficosDosRelatorios();
  desenharOrcamento();
}

// "Onde você mais gasta": categorias somadas no período
function desenharCategorias(meses) {
  const todos = [];
  let mesesComGasto = 0;
  for (const m of meses) {
    todos.push(...m.lancamentos);
    if (m.despesas > 0) {
      mesesComGasto++;
    }
  }
  const porCategoria = Object.entries(despesasPorCategoria(todos)).sort(function (a, b) {
    return b[1] - a[1];
  });

  let total = 0;
  for (const [, valor] of porCategoria) {
    total += valor;
  }
  $("relCatSub").textContent = total
    ? `Total de ${dinheiro(total)} nos últimos ${quantidadeDeMeses} meses`
    : "No período";

  if (!porCategoria.length) {
    $("relCats").innerHTML = `<div class="empty">Nenhuma despesa no período.</div>`;
    return;
  }

  const maior = porCategoria[0][1];
  let html = "";
  for (const [categoria, valor] of porCategoria.slice(0, 8)) {
    const parte = (valor / total * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
    const porMes = dinheiro(valor / Math.max(1, mesesComGasto));
    html += `<div class="cat"><div class="h"><span>${escapar(categoria)} <small class="rel-parte">${parte}% · ${escapar(porMes)}/mês</small></span><b>${escapar(dinheiro(valor))}</b></div><div class="bar"><i style="width:${(valor / maior * 100).toFixed(1)}%"></i></div></div>`;
  }
  $("relCats").innerHTML = html;
}

// Tabela: uma linha por mês de vencimento, uma coluna por cartão
function desenharTabelaDeFaturas(meses) {
  const cartoes = estado.contas.filter(function (c) {
    return c.tipo === "cartao";
  });
  if (!cartoes.length) {
    $("relFatCab").innerHTML = "";
    $("relFatCorpo").innerHTML = `<tr><td class="empty">Nenhum cartão cadastrado.</td></tr>`;
    return;
  }

  // total de cada fatura, por cartão e por mês ("AAAA-MM")
  const totais = cartoes.map(function (cartao) {
    const porMes = {};
    for (const fatura of faturasDoCartao(cartao)) {
      porMes[fatura.key] = fatura.total;
    }
    return porMes;
  });

  // meses do período + o próximo (a fatura aberta costuma vencer no mês seguinte)
  const ultimo = meses[meses.length - 1];
  const proximo = new Date(ultimo.ano, ultimo.mes + 1, 1);
  const chaves = meses.map(function (m) {
    return m.chave;
  });
  chaves.push(chaveDoMes(proximo.getFullYear(), proximo.getMonth()));
  chaves.reverse();

  let cabecalho = "<tr><th>Vencimento</th>";
  for (const cartao of cartoes) {
    cabecalho += `<th class="n">${escapar(cartao.nome)}</th>`;
  }
  cabecalho += cartoes.length > 1 ? `<th class="n">Total</th></tr>` : "</tr>";
  $("relFatCab").innerHTML = cabecalho;

  let linhas = "";
  for (const chave of chaves) {
    let soma = 0;
    let celulas = "";
    totais.forEach(function (porMes) {
      const valor = porMes[chave] || 0;
      soma += valor;
      celulas += `<td class="n">${valor > 0.005 ? escapar(dinheiro(valor)) : '<span class="mute">—</span>'}</td>`;
    });
    if (soma <= 0.005) {
      continue;
    }
    const nome = MESES_CURTOS[Number(chave.slice(5)) - 1] + "/" + chave.slice(2, 4);
    linhas += `<tr><td>${nome}</td>${celulas}${cartoes.length > 1 ? `<td class="n"><b>${escapar(dinheiro(soma))}</b></td>` : ""}</tr>`;
  }
  $("relFatCorpo").innerHTML = linhas || `<tr><td class="empty" colspan="${cartoes.length + 2}">Nenhuma fatura no período.</td></tr>`;
}

// ---------- gráficos ----------

export function desenharGraficosDosRelatorios() {
  if ($("v-relatorios").hidden) {
    return;
  }
  const meses = mesesDoPeriodo();
  desenharGraficoDeGastos(meses);
  desenharGraficoDoGuardado(guardadoPorMes(meses));
}

// Barras com os gastos de cada mês e uma linha tracejada com a média
function desenharGraficoDeGastos(meses) {
  const caixa = $("fig5");
  const largura = caixa.clientWidth;
  const altura = caixa.clientHeight;
  if (!largura) {
    return;
  }
  const { media } = mediaDosMeses(meses);
  const maior = Math.max(100, media, ...meses.map(function (m) {
    return m.despesas;
  }));
  const marcas = marcasDoEixo(0, maior, 4);
  const topo = marcas[marcas.length - 1];

  const margem = { l: 46, r: 8, t: 12, b: 26 };
  const alturaUtil = altura - margem.t - margem.b;
  const posY = function (valor) {
    return margem.t + (topo - valor) / topo * alturaUtil;
  };
  const larguraDoGrupo = (largura - margem.l - margem.r) / meses.length;
  const larguraDaBarra = Math.min(28, larguraDoGrupo * 0.55);

  let desenho = linhasDeFundo(marcas, margem, largura, posY, false);
  meses.forEach(function (m, i) {
    const centro = margem.l + larguraDoGrupo * i + larguraDoGrupo / 2;
    const opacidade = m.atual ? 0.55 : 1;
    desenho += `<rect x="${centro - larguraDaBarra / 2}" y="${posY(m.despesas)}" width="${larguraDaBarra}" height="${Math.max(0, posY(0) - posY(m.despesas))}" rx="3" fill="var(--neg)" opacity="${opacidade}"><title>${MESES[m.mes]}: ${dinheiro(m.despesas)}</title></rect>`;
    desenho += `<text x="${centro}" y="${altura - 6}" text-anchor="middle">${m.nome}</text>`;
  });
  if (media > 0) {
    const y = posY(media);
    desenho += `<line x1="${margem.l}" x2="${largura - margem.r}" y1="${y}" y2="${y}" stroke="var(--ink)" stroke-dasharray="5 4" opacity=".7"/>`;
  }
  $("svg5").innerHTML = desenho;
}

// Barras empilhadas: caixinhas embaixo, fundos em cima
function desenharGraficoDoGuardado(meses) {
  const caixa = $("fig6");
  const largura = caixa.clientWidth;
  const altura = caixa.clientHeight;
  if (!largura) {
    return;
  }
  const maior = Math.max(100, ...meses.map(function (m) {
    return m.caixinhas + m.fundos;
  }));
  const marcas = marcasDoEixo(0, maior, 4);
  const topo = marcas[marcas.length - 1];

  const margem = { l: 46, r: 8, t: 12, b: 26 };
  const alturaUtil = altura - margem.t - margem.b;
  const posY = function (valor) {
    return margem.t + (topo - valor) / topo * alturaUtil;
  };
  const larguraDoGrupo = (largura - margem.l - margem.r) / meses.length;
  const larguraDaBarra = Math.min(28, larguraDoGrupo * 0.55);

  let desenho = linhasDeFundo(marcas, margem, largura, posY, false);
  meses.forEach(function (m, i) {
    const x = margem.l + larguraDoGrupo * i + larguraDoGrupo / 2 - larguraDaBarra / 2;
    const yCaixinhas = posY(m.caixinhas);
    const yTotal = posY(m.caixinhas + m.fundos);
    const dica = `<title>${m.nome}: caixinhas ${dinheiro(m.caixinhas)} · fundos ${dinheiro(m.fundos)}</title>`;
    desenho += `<rect x="${x}" y="${yCaixinhas}" width="${larguraDaBarra}" height="${Math.max(0, posY(0) - yCaixinhas)}" fill="var(--pos)">${dica}</rect>`;
    desenho += `<rect x="${x}" y="${yTotal}" width="${larguraDaBarra}" height="${Math.max(0, yCaixinhas - yTotal)}" fill="#7c8cff">${dica}</rect>`;
    desenho += `<text x="${x + larguraDaBarra / 2}" y="${altura - 6}" text-anchor="middle">${m.nome}</text>`;
  });
  $("svg6").innerHTML = desenho;
}

// Botões "Últimos 6 meses" / "Últimos 12 meses"
$("relPeriodo").addEventListener("click", function (evento) {
  const botao = evento.target.closest("[data-meses]");
  if (!botao) {
    return;
  }
  quantidadeDeMeses = Number(botao.dataset.meses);
  for (const b of $("relPeriodo").children) {
    b.setAttribute("aria-pressed", String(b === botao));
  }
  desenharRelatorios();
});
