// ==========================================================
// telas/inicio.js
// Tela "Início": resumo do mês, despesas por categoria,
// lançamentos recentes, gráficos, próximos pagamentos e primeiros passos.
// ==========================================================

import { estado, irPara, redesenhar } from "../estado.js";
import { MESES, MESES_CURTOS } from "../constantes.js";
import {
  $, escapar, dinheiro, arredondar, chaveDoMes, somarPorTipo, formatarData, dataParaTexto,
  HOJE, MES_DE_HOJE
} from "../util.js";
import { faturasDoCartao, temCiclo, proximaData, ondeCaiOFixo } from "../calculos.js";
import { linhaDeLancamento } from "../componentes.js";
import { marcasDoEixo, linhasDeFundo } from "../graficos.js";
import { salvarPerfil } from "../banco-de-dados.js";
import { abrirImportacao } from "../importar.js";
import { abrirFixo } from "./fixos.js";
import { abrirDetalhesDaFatura } from "./faturas.js";

// Lançamentos do mês escolhido no seletor de mês
export function lancamentosDoMes() {
  const [ano, mes] = estado.mesEscolhido;
  const chave = chaveDoMes(ano, mes);
  return estado.lancamentos.filter(function (l) {
    return l.data.slice(0, 7) === chave;
  });
}

// Os mesmos lançamentos, do mais novo para o mais antigo
export function lancamentosDoMesOrdenados() {
  return lancamentosDoMes().slice().sort(function (a, b) {
    return b.data.localeCompare(a.data) || b.criado - a.criado;
  });
}

// Total de despesas do mês por categoria: { Alimentação: 300, ... }
export function despesasPorCategoria(lancamentos) {
  const totais = {};
  for (const l of lancamentos) {
    if (l.tipo === "d") {
      totais[l.cat] = (totais[l.cat] || 0) + l.valor;
    }
  }
  return totais;
}

// Texto de comparação com o mês anterior. Ex.: "+15% vs mês anterior"
function comparacao(atual, anterior) {
  if (anterior > 0) {
    const porcentagem = (atual - anterior) / anterior * 100;
    return porcentagem.toLocaleString("pt-BR", { maximumFractionDigits: 0, signDisplay: "always" }) + "% vs mês anterior";
  }
  return " ";
}

export function desenharInicio() {
  const [ano, mes] = estado.mesEscolhido;
  $("mlabel").textContent = MESES[mes] + " " + ano;

  const doMes = lancamentosDoMes();
  const entradas = somarPorTipo(doMes, "r");
  const saidas = somarPorTipo(doMes, "d");
  const resultado = entradas - saidas;

  // mês anterior, para comparar
  const chaveAnterior = mes ? chaveDoMes(ano, mes - 1) : chaveDoMes(ano - 1, 11);
  const doMesAnterior = estado.lancamentos.filter(function (l) {
    return l.data.slice(0, 7) === chaveAnterior;
  });

  $("kRec").textContent = dinheiro(entradas);
  $("kRecSub").textContent = comparacao(entradas, somarPorTipo(doMesAnterior, "r"));
  $("kDesp").textContent = dinheiro(saidas);
  $("kDespSub").textContent = comparacao(saidas, somarPorTipo(doMesAnterior, "d"));
  $("kRes").textContent = (resultado > 0 ? "+" : "") + dinheiro(resultado);

  if (entradas > 0) {
    if (resultado >= 0) {
      $("kTaxa").textContent = "Sobrou " + Math.round(resultado / entradas * 100) + "% do que entrou";
    } else {
      $("kTaxa").textContent = "Saiu mais do que entrou";
    }
  } else {
    $("kTaxa").textContent = " ";
  }

  desenharCategorias(doMes, saidas);
  desenharRecentes(mes);
  desenharProximosPagamentos();
  desenharPrimeirosPassos();
  desenharGraficoDoMes(doMes);
  desenharGraficoSeisMeses();
}

// Despesas por categoria (as 6 maiores)
function desenharCategorias(doMes, saidas) {
  const porCategoria = despesasPorCategoria(doMes);
  const ordenadas = Object.entries(porCategoria).sort(function (a, b) {
    return b[1] - a[1];
  });

  $("catSub").textContent = saidas ? "Total de " + dinheiro(saidas) + " no mês" : "No mês selecionado";

  if (!ordenadas.length) {
    $("topCats").innerHTML = `<div class="empty">Nenhuma despesa neste mês.</div>`;
    return;
  }

  const maior = ordenadas[0][1];
  let html = "";
  for (const [categoria, valor] of ordenadas.slice(0, 6)) {
    const limite = estado.limites[categoria];
    const passou = limite && valor > limite;
    // com limite, a barra mostra quanto do limite foi usado; sem limite, compara com a maior categoria
    const largura = limite ? Math.min(100, valor / limite * 100) : valor / maior * 100;
    html += `<div class="cat"><div class="h"><span>${escapar(categoria)}</span><b class="${passou ? "neg" : ""}">${escapar(dinheiro(valor))}</b></div><div class="bar"><i class="${passou ? "over" : ""}" style="width:${largura.toFixed(1)}%"></i></div></div>`;
  }
  $("topCats").innerHTML = html;
}

// Últimos 6 lançamentos do mês
function desenharRecentes(mes) {
  const ordenados = lancamentosDoMesOrdenados();
  if (!ordenados.length) {
    $("recent").innerHTML = `<div class="empty">Nenhum lançamento em ${MESES[mes]}.<br>Use “+” ou importe um extrato.</div>`;
    return;
  }
  $("recent").innerHTML = ordenados.slice(0, 6).map(linhaDeLancamento).join("");
}

// ---------- próximos pagamentos ----------

function desenharProximosPagamentos() {
  const limiteFaturas = dataParaTexto(new Date(HOJE.getTime() + 20 * 864e5));
  const limiteFixos = dataParaTexto(new Date(HOJE.getTime() + 10 * 864e5));
  const itens = [];

  // faturas vencidas, fechadas ou que vencem nos próximos 20 dias
  const cartoes = estado.contas.filter(function (c) {
    return c.tipo === "cartao";
  });
  for (const cartao of cartoes) {
    for (const fatura of faturasDoCartao(cartao)) {
      if (fatura.status === "paga" || fatura.total <= 0.005) {
        continue;
      }
      if (fatura.status === "aberta" && (fatura.vence > limiteFaturas || !temCiclo(cartao))) {
        continue;
      }
      let texto;
      if (fatura.status === "vencida") {
        texto = "Vencida desde " + formatarData(fatura.vence);
      } else {
        texto = "Vence " + formatarData(fatura.vence) + (fatura.status === "aberta" ? " · ainda aberta" : "");
      }
      itens.push({
        data: fatura.vence,
        titulo: "Fatura " + cartao.nome,
        texto: texto,
        valor: arredondar(fatura.total - fatura.pago),
        vencida: fatura.status === "vencida",
        cartao: cartao.id,
        chave: fatura.key
      });
    }
  }

  // despesas fixas dos próximos 10 dias
  for (const fixo of estado.recorrentes) {
    if (!fixo.ativo || fixo.tipo !== "d") {
      continue;
    }
    const data = proximaData(fixo);
    if (!data || data > limiteFixos) {
      continue;
    }
    itens.push({ data: data, titulo: fixo.desc, texto: "Dia " + formatarData(data) + " · " + ondeCaiOFixo(fixo), valor: fixo.valor, fixo: fixo.id });
  }

  itens.sort(function (a, b) {
    return a.data.localeCompare(b.data);
  });

  $("proxCard").hidden = !itens.length;

  let html = "";
  for (const item of itens.slice(0, 6)) {
    const data = new Date(item.data + "T12:00");
    const atributos = item.cartao
      ? `data-pfc="${escapar(item.cartao)}" data-pfk="${item.chave}"`
      : `data-prec="${escapar(item.fixo)}"`;
    html += `<div class="pi" ${atributos}><span class="d"><b>${data.getDate()}</b><small>${MESES_CURTOS[data.getMonth()]}</small></span><div class="w"><b>${escapar(item.titulo)}</b><small class="${item.vencida ? "neg" : ""}">${escapar(item.texto)}</small></div><b class="neg" style="white-space:nowrap">${escapar(dinheiro(item.valor))}</b></div>`;
  }
  $("proxList").innerHTML = html;
}

$("proxList").addEventListener("click", function (evento) {
  const item = evento.target.closest(".pi");
  if (!item) {
    return;
  }
  if (item.dataset.pfc) {
    // abre a tela de faturas e os detalhes da fatura do item
    irPara("faturas");
    abrirDetalhesDaFatura(item.dataset.pfc, item.dataset.pfk);
  } else {
    irPara("fixos");
    const fixo = estado.recorrentes.find(function (r) {
      return r.id === item.dataset.prec;
    });
    if (fixo) {
      abrirFixo(fixo);
    }
  }
  scrollTo(0, 0);
});

// ---------- primeiros passos ----------

function desenharPrimeirosPassos() {
  const cartoes = estado.contas.filter(function (c) {
    return c.tipo === "cartao";
  });
  const temConta = estado.contas.some(function (c) {
    return c.tipo === "corrente" || c.tipo === "carteira";
  });

  // [título, explicação, já feito?, ação do botão, texto do botão]
  const passos = [
    ["Cadastre seus bancos", "Nubank, Inter, BB… em Pagamentos › Bancos e cartões", temConta, "contas", "Abrir"],
    ["Configure seus cartões", "Dia de fechamento, vencimento e limite", cartoes.length > 0 && cartoes.every(temCiclo), "contas", "Configurar"],
    ["Importe um extrato ou faça um lançamento", "O Finly separa categorias e transferências", estado.lancamentos.length > 0, "importar", "Importar"],
    ["Cadastre assinaturas e contas fixas", "Netflix, internet, aluguel… entram sozinhas todo mês", estado.recorrentes.length > 0, "fixos", "Cadastrar"]
  ];

  const feitos = passos.filter(function (p) {
    return p[2];
  }).length;

  $("guia").hidden = !estado.usuario || estado.perfil.guia || feitos === passos.length;
  $("guiaN").textContent = `· ${feitos} de ${passos.length}`;

  let html = "";
  passos.forEach(function ([titulo, explicacao, feito, acao, botao], indice) {
    const marca = feito ? "✓" : indice + 1;
    const botaoHtml = feito ? "" : `<button class="btn ghost" data-guia="${acao}">${botao}</button>`;
    html += `<div class="gs ${feito ? "ok" : ""}"><span class="ck">${marca}</span><div><b>${titulo}</b><small>${explicacao}</small></div>${botaoHtml}</div>`;
  });
  $("guiaList").innerHTML = html;
}

$("guiaList").addEventListener("click", function (evento) {
  const botao = evento.target.closest("[data-guia]");
  if (!botao) {
    return;
  }
  if (botao.dataset.guia === "importar") {
    abrirImportacao(null);
  } else {
    irPara(botao.dataset.guia);
    scrollTo(0, 0);
  }
});

// "Ocultar" os primeiros passos
$("guiaX").onclick = function () {
  estado.perfil = { ...estado.perfil, guia: true };
  salvarPerfil({ guia: true });
  redesenhar();
};

// ---------- gráficos ----------

let lancamentosDoGrafico = [];

// Resultado do mês somado dia a dia (gráfico em degraus)
export function desenharGraficoDoMes(doMes) {
  if (doMes) {
    lancamentosDoGrafico = doMes;
  }
  doMes = lancamentosDoGrafico;

  const caixa = $("fig1");
  const svg = $("svg1");
  const largura = caixa.clientWidth;
  const altura = caixa.clientHeight;
  if (!largura) {
    return;
  }

  const [ano, mes] = estado.mesEscolhido;
  const diasNoMes = new Date(ano, mes + 1, 0).getDate();

  // quanto entrou menos quanto saiu em cada dia
  const saldoDoDia = Array(diasNoMes + 1).fill(0);
  doMes.forEach(function (l) {
    const dia = Number(l.data.slice(8));
    if (l.tipo === "r") {
      saldoDoDia[dia] += l.valor;
    } else if (l.tipo === "d") {
      saldoDoDia[dia] -= l.valor;
    }
  });

  // acumulado
  const pontos = [0];
  for (let dia = 1; dia <= diasNoMes; dia++) {
    pontos.push(pontos[dia - 1] + saldoDoDia[dia]);
  }

  // no mês atual a linha vai até hoje; em meses futuros não aparece
  const chave = chaveDoMes(ano, mes);
  let ateODia;
  if (chave === MES_DE_HOJE) {
    ateODia = HOJE.getDate();
  } else if (chave > MES_DE_HOJE) {
    ateODia = 0;
  } else {
    ateODia = diasNoMes;
  }

  let minimo = Math.min(0, ...pontos);
  let maximo = Math.max(0, ...pontos);
  if (maximo - minimo < 1) {
    maximo = 100;
  }
  const marcas = marcasDoEixo(minimo, maximo, 4);
  minimo = marcas[0];
  maximo = marcas[marcas.length - 1];

  const margem = { l: 46, r: 14, t: 12, b: 26 };
  const larguraUtil = largura - margem.l - margem.r;
  const alturaUtil = altura - margem.t - margem.b;
  const posX = function (dia) {
    return margem.l + dia / diasNoMes * larguraUtil;
  };
  const posY = function (valor) {
    return margem.t + (maximo - valor) / (maximo - minimo) * alturaUtil;
  };

  let desenho = linhasDeFundo(marcas, margem, largura, posY, true);

  const diasNoEixo = largura < 480 ? [1, 10, 20, diasNoMes] : [1, 5, 10, 15, 20, 25, diasNoMes];
  diasNoEixo.forEach(function (dia) {
    desenho += `<text x="${posX(dia)}" y="${altura - 6}" text-anchor="middle">${dia}</text>`;
  });

  let caminho = `M${posX(0)},${posY(pontos[0])}`;
  for (let dia = 1; dia <= ateODia; dia++) {
    caminho += `H${posX(dia)}V${posY(pontos[dia])}`;
  }

  const valorFinal = pontos[ateODia];
  const cor = valorFinal < 0 ? "var(--neg)" : "var(--acc)";
  const xFinal = posX(ateODia);
  const textoADireita = xFinal > largura * 0.7;

  let conteudo = `<defs><linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${cor}" stop-opacity=".22"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></linearGradient></defs>` + desenho;

  if (ateODia) {
    conteudo += `<path d="${caminho}L${xFinal},${posY(minimo)}L${posX(0)},${posY(minimo)}Z" fill="url(#gr)"/>`;
    conteudo += `<path d="${caminho}" fill="none" stroke="${cor}" stroke-width="2.2" stroke-linejoin="round"/>`;
    conteudo += `<circle cx="${xFinal}" cy="${posY(valorFinal)}" r="4.5" fill="${cor}" stroke="var(--card)" stroke-width="2"/>`;
    conteudo += `<text x="${textoADireita ? xFinal - 10 : xFinal + 10}" y="${Math.max(margem.t + 12, posY(valorFinal) - 10)}" text-anchor="${textoADireita ? "end" : "start"}" style="fill:var(--ink);font-weight:600;font-size:13px">${escapar(dinheiro(valorFinal))}</text>`;
  }

  const temLancamento = doMes.some(function (l) {
    return l.tipo !== "t";
  });
  if (!temLancamento) {
    conteudo += `<text x="${margem.l + larguraUtil / 2}" y="${margem.t + alturaUtil / 2}" text-anchor="middle" style="font-size:13px">Sem lançamentos neste mês</text>`;
  }

  svg.innerHTML = conteudo;
}

// Receitas e despesas dos últimos 6 meses (barras)
export function desenharGraficoSeisMeses() {
  const caixa = $("fig2");
  const svg = $("svg2");
  const largura = caixa.clientWidth;
  const altura = caixa.clientHeight;
  if (!largura) {
    return;
  }

  const [ano, mes] = estado.mesEscolhido;
  const meses = [];
  for (let i = 5; i >= 0; i--) {
    const data = new Date(ano, mes - i, 1);
    const chave = chaveDoMes(data.getFullYear(), data.getMonth());
    const doMes = estado.lancamentos.filter(function (l) {
      return l.data.slice(0, 7) === chave;
    });
    meses.push({
      nome: MESES_CURTOS[data.getMonth()],
      receitas: somarPorTipo(doMes, "r"),
      despesas: somarPorTipo(doMes, "d"),
      escolhido: i === 0
    });
  }

  const maiorValor = Math.max(100, ...meses.map(function (m) {
    return Math.max(m.receitas, m.despesas);
  }));
  const marcas = marcasDoEixo(0, maiorValor, 4);
  const topo = marcas[marcas.length - 1];

  const margem = { l: 46, r: 8, t: 12, b: 26 };
  const larguraUtil = largura - margem.l - margem.r;
  const alturaUtil = altura - margem.t - margem.b;
  const posY = function (valor) {
    return margem.t + (topo - valor) / topo * alturaUtil;
  };
  const larguraDoGrupo = larguraUtil / 6;
  const larguraDaBarra = Math.min(22, larguraDoGrupo * 0.3);

  let desenho = linhasDeFundo(marcas, margem, largura, posY, false);

  meses.forEach(function (m, i) {
    const centro = margem.l + larguraDoGrupo * i + larguraDoGrupo / 2;
    const opacidade = m.escolhido ? 1 : 0.55;
    desenho += `<rect x="${centro - larguraDaBarra - 2}" y="${posY(m.receitas)}" width="${larguraDaBarra}" height="${Math.max(0, posY(0) - posY(m.receitas))}" rx="3" fill="var(--pos)" opacity="${opacidade}"/>`;
    desenho += `<rect x="${centro + 2}" y="${posY(m.despesas)}" width="${larguraDaBarra}" height="${Math.max(0, posY(0) - posY(m.despesas))}" rx="3" fill="var(--neg)" opacity="${opacidade}"/>`;
    desenho += `<text x="${centro}" y="${altura - 6}" text-anchor="middle" style="${m.escolhido ? "fill:var(--ink);font-weight:600" : ""}">${m.nome}</text>`;
  });

  svg.innerHTML = desenho;
}

