// ==========================================================
// telas/fundos.js
// Tela "Patrimônio > Fundos": carteira de fundos imobiliários,
// cotações da brapi, compra/venda e dividendos.
// ==========================================================

import { estado, redesenhar, irPara } from "../estado.js";
import { MESES_CURTOS } from "../constantes.js";
import {
  $, escapar, dinheiro, arredondar, lerValor, chaveDoMes, numeroComCasas, valorParaCampo,
  aviso, HOJE, HOJE_TEXTO
} from "../util.js";
import { ehGuardado, valorDosFundos, contaDosFundos } from "../calculos.js";
import { marcasDoEixo, numeroCurto, linhasDeFundo } from "../graficos.js";
import { refConta, refLancamento, refFundo, novoIdDeConta, gravar, apagar } from "../banco-de-dados.js";

// Variação do dia com sinal: "+0,38"
function variacao(numero) {
  return numero.toLocaleString("pt-BR", { maximumFractionDigits: 2, signDisplay: "always" });
}

export function desenharFundos() {
  const valores = valorDosFundos();

  // --- dividendos dos últimos 12 meses ---
  const inicio = new Date(HOJE.getFullYear(), HOJE.getMonth() - 11, 1);
  const chaveInicio = chaveDoMes(inicio.getFullYear(), inicio.getMonth());
  let dividendos = 0;
  for (const l of estado.lancamentos) {
    if (l.tipo === "r" && l.cat === "Dividendos FII" && l.data.slice(0, 7) >= chaveInicio) {
      dividendos += l.valor;
    }
  }

  // --- resumo no topo ---
  $("fV").textContent = dinheiro(valores.atual);
  $("fI").textContent = dinheiro(valores.inv);
  $("fD").textContent = dinheiro(dividendos);

  const quantidade = estado.fundos.length;
  if (quantidade) {
    let cotas = 0;
    for (const f of estado.fundos) {
      cotas += f.cotas;
    }
    $("fVSub").textContent = `${quantidade} fundo${quantidade > 1 ? "s" : ""} · ${cotas.toLocaleString("pt-BR")} cotas`;
    $("fISub").textContent = "Soma de cotas × preço médio";
  } else {
    $("fVSub").textContent = "Nenhum fundo ainda";
    $("fISub").textContent = " ";
  }

  if (dividendos && valores.inv) {
    $("fDSub").textContent = "Retorno de " + (dividendos / valores.inv * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "% sobre o investido";
  } else {
    $("fDSub").textContent = " ";
  }

  const ganho = valores.atual - valores.inv;
  if (valores.inv) {
    $("fR").textContent = (ganho >= 0 ? "+" : "") + dinheiro(ganho);
    $("fRSub").textContent = (ganho / valores.inv * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1, signDisplay: "always" }) + "% sobre o investido";
  } else {
    $("fR").textContent = "—";
    $("fRSub").textContent = "Valor atual menos investido";
  }
  let corDoGanho = "";
  if (ganho > 0) {
    corDoGanho = "pos";
  } else if (ganho < 0) {
    corDoGanho = "neg";
  }
  $("fR").className = "v " + corDoGanho;

  // --- calcula cada fundo ---
  const linhas = estado.fundos.map(function (fundo) {
    const cotacao = estado.cotacoes[fundo.ticker];
    const preco = cotacao && cotacao.preco > 0 ? cotacao.preco : null;
    const custo = arredondar(fundo.cotas * fundo.pm);
    const valor = arredondar(fundo.cotas * (preco ?? fundo.pm));
    const resultado = preco ? arredondar(valor - custo) : null;
    const resultadoPct = preco && custo ? (valor - custo) / custo * 100 : null;
    const peso = valores.atual ? valor / valores.atual * 100 : 0;
    const nome = cotacao && cotacao.nome && cotacao.nome.toUpperCase() !== fundo.ticker ? cotacao.nome : "";

    let cor = "";
    let resultadoTexto = "—";
    let porcentagemTexto = "";
    if (resultado != null) {
      cor = resultado >= 0 ? "pos" : "neg";
      resultadoTexto = (resultado >= 0 ? "↑ +" : "↓ −") + dinheiro(Math.abs(resultado));
    }
    if (resultadoPct != null) {
      porcentagemTexto = (resultadoPct >= 0 ? "+" : "−") + numeroComCasas(Math.abs(resultadoPct), 2) + "%";
    }

    return { fundo, cotacao, preco, custo, valor, peso, nome, cor, resultadoTexto, porcentagemTexto };
  });

  // --- tabela (computador) ---
  if (!estado.fundos.length) {
    $("fiiBody").innerHTML = `<tr><td colspan="8" class="empty">Nenhum fundo ainda. Toque em “+ Registrar compra” para adicionar os fundos que você tem no Inter.</td></tr>`;
  } else {
    let html = "";
    for (const o of linhas) {
      let cotacaoHtml = '<span style="color:var(--mute)">—</span>';
      if (o.preco) {
        cotacaoHtml = escapar(dinheiro(o.preco));
        if (o.cotacao.var != null) {
          cotacaoHtml += `<span class="chg ${o.cotacao.var >= 0 ? "pos" : "neg"}">${variacao(o.cotacao.var)}% hoje</span>`;
        }
      }
      html += `<tr data-ativo="${escapar(o.fundo.id)}"><td><b>${escapar(o.fundo.ticker)}</b>${o.nome ? `<small>${escapar(o.nome)}</small>` : ""}</td>
      <td class="n">${o.fundo.cotas.toLocaleString("pt-BR")}</td><td class="n">${escapar(dinheiro(o.fundo.pm))}</td><td class="n">${escapar(dinheiro(o.custo))}</td>
      <td class="n">${cotacaoHtml}</td>
      <td class="n"><b>${escapar(dinheiro(o.valor))}</b></td><td class="n ${o.cor}"><span class="rs">${escapar(o.resultadoTexto)}</span><span class="rp">${escapar(o.porcentagemTexto)}</span></td><td class="n">${numeroComCasas(o.peso, 2)}%</td></tr>`;
    }
    $("fiiBody").innerHTML = html;
  }

  // --- cartões (celular) ---
  if (!estado.fundos.length) {
    $("fiiCards").innerHTML = `<div class="empty">Nenhum fundo ainda. Toque em “+ Registrar compra”.</div>`;
  } else {
    let html = "";
    for (const o of linhas) {
      const variacaoHtml = o.cotacao && o.cotacao.var != null
        ? ` <span class="${o.cotacao.var >= 0 ? "pos" : "neg"}">(${variacao(o.cotacao.var)}% hoje)</span>`
        : "";
      html += `<div class="fc" data-ativo="${escapar(o.fundo.id)}"><div class="t"><b>${escapar(o.fundo.ticker)}${o.nome ? `<small>${escapar(o.nome)}</small>` : ""}</b><span style="color:var(--mute)">›</span></div>
      <div class="vv"><strong>${escapar(dinheiro(o.valor))}</strong><span class="${o.cor}">${escapar(o.resultadoTexto)}${o.porcentagemTexto ? ` <small>(${escapar(o.porcentagemTexto)})</small>` : ""}</span></div>
      <dl><dt>Quantidade</dt><dd>${o.fundo.cotas.toLocaleString("pt-BR")}</dd><dt>Preço médio</dt><dd>${escapar(dinheiro(o.fundo.pm))}</dd><dt>Custo</dt><dd>${escapar(dinheiro(o.custo))}</dd>
      <dt>Cotação${variacaoHtml}</dt><dd>${o.preco ? escapar(dinheiro(o.preco)) : "—"}</dd><dt>Peso</dt><dd>${numeroComCasas(o.peso, 2)}%</dd></dl></div>`;
    }
    $("fiiCards").innerHTML = html;
  }

  // --- de onde vêm as cotações ---
  const temChave = Boolean(estado.perfil.brapi);
  let fonte;
  if (!estado.fundos.length) {
    fonte = temChave ? "Chave salva. Cadastre seus fundos em “+ Registrar compra” para ver as cotações." : "";
  } else if (estado.infoCotacoes.erro) {
    fonte = estado.infoCotacoes.erro;
  } else if (estado.infoCotacoes.hora) {
    const hora = new Date(estado.infoCotacoes.hora).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    fonte = `Cotações da B3 via brapi.dev, atualizadas às ${hora} (podem ter atraso de alguns minutos).` + (valores.todos ? "" : " Fundos sem cotação usam o preço médio.");
  } else if (temChave) {
    fonte = "Buscando cotações…";
  } else {
    fonte = "Sem cotações: valores pelo preço médio. Ative as cotações em Configurações.";
  }
  $("fiiSrc").textContent = fonte;

  // título do quadro da chave em Configurações
  $("fiiTokS").textContent = temChave ? "Cotações dos fundos · ativadas" : "Cotações dos fundos (brapi)";
  if (document.activeElement !== $("fiiTok")) {
    $("fiiTok").value = estado.perfil.brapi || "";
  }
}

// ---------- cotações (brapi.dev) ----------

let buscando = false;

// Busca na brapi: tenta com a chave no cabeçalho; se o navegador bloquear, tenta com a chave no endereço
export async function consultarBrapi(tickers, chave) {
  const endereco = "https://brapi.dev/api/quote/" + tickers.map(encodeURIComponent).join(",");
  try {
    const resposta = await fetch(endereco, { headers: { Authorization: "Bearer " + chave } });
    if (resposta.status !== 401 && resposta.status !== 403) {
      return resposta;
    }
  } catch (erro) {
    // segue para a segunda tentativa
  }
  return fetch(endereco + "?token=" + encodeURIComponent(chave));
}

// Guarda as cotações recebidas. Devolve quantas vieram.
export function guardarCotacoes(json) {
  let quantidade = 0;
  for (const item of json.results || []) {
    const ticker = String(item.symbol || "").toUpperCase();
    const preco = Number(item.regularMarketPrice);
    if (ticker && preco > 0) {
      const mudanca = Number(item.regularMarketChangePercent);
      estado.cotacoes[ticker] = {
        preco: preco,
        var: isFinite(mudanca) ? mudanca : null,
        nome: String(item.shortName || item.longName || "").slice(0, 40)
      };
      quantidade++;
    }
  }
  return quantidade;
}

// Mensagem para cada erro da brapi
export function mensagemDeErroDaBrapi(status) {
  if (status === 401 || status === 403) {
    return "Chave inválida ou sem permissão. Copie de novo em brapi.dev (Copiar chave completa).";
  }
  if (status === 429) {
    return "Limite de consultas da brapi atingido. Tente mais tarde.";
  }
  if (status === 404) {
    return "Fundo não encontrado na brapi. Confira o código (ex.: MXRF11).";
  }
  return "A brapi respondeu com erro (" + status + "). Tente de novo em alguns minutos.";
}

// Atualiza as cotações. Sem "forcar", só busca se passaram 15 minutos.
export async function atualizarCotacoes(forcar) {
  if (buscando || !estado.fundos.length) {
    return;
  }
  const todasCarregadas = estado.fundos.every(function (f) {
    return estado.cotacoes[f.ticker];
  });
  if (!forcar && Date.now() - estado.infoCotacoes.hora < 15 * 60e3 && todasCarregadas) {
    return;
  }
  if (!estado.perfil.brapi) {
    estado.infoCotacoes = { hora: 0, erro: "" };
    return;
  }

  buscando = true;
  $("fiiRef").disabled = true;
  try {
    const tickers = estado.fundos.map(function (f) {
      return f.ticker;
    });
    const resposta = await consultarBrapi(tickers, estado.perfil.brapi);
    if (!resposta.ok) {
      throw new Error(mensagemDeErroDaBrapi(resposta.status));
    }
    guardarCotacoes(await resposta.json());
    estado.infoCotacoes = { hora: Date.now(), erro: "" };
  } catch (erro) {
    // erro de rede (o navegador escreve "fetch" na mensagem) vira uma mensagem amigável
    const mensagem = erro.message && !/fetch/i.test(erro.message)
      ? erro.message
      : "Sem conexão com a brapi agora. Usando as últimas cotações conhecidas.";
    estado.infoCotacoes = { hora: estado.infoCotacoes.hora, erro: mensagem };
  }
  buscando = false;
  $("fiiRef").disabled = false;
  redesenhar();
}

$("fiiRef").onclick = function () {
  if (!estado.perfil.brapi) {
    irPara("config");
    setTimeout(function () {
      $("fiiTok").focus();
    }, 100);
    return;
  }
  atualizarCotacoes(true);
};

// Ao abrir a aba Fundos, atualiza as cotações se estiverem velhas
document.addEventListener("click", function (evento) {
  if (evento.target.closest('[data-v="fundos"]')) {
    setTimeout(function () {
      atualizarCotacoes(false);
    }, 50);
  }
});

// ---------- janela "Registrar compra / venda / corrigir" ----------

let modo = "c";          // c = compra, v = venda, e = corrigir
let fundoEditado = null;
let confirmarRemocao = false;

const TITULOS = { c: "Registrar compra", v: "Registrar venda", e: "Corrigir posição" };

function escolherModo(novoModo) {
  modo = novoModo;
  [...$("aModo").children].forEach(function (b) {
    b.setAttribute("aria-pressed", b.dataset.m === novoModo);
  });

  const corrigindo = novoModo === "e";
  $("aT").textContent = TITULOS[novoModo];

  if (corrigindo) {
    $("aQtdL").textContent = "Cotas que você tem";
  } else if (novoModo === "v") {
    $("aQtdL").textContent = "Cotas vendidas";
  } else {
    $("aQtdL").textContent = "Cotas compradas";
  }
  $("aPrL").textContent = corrigindo ? "Preço médio" : "Preço por cota";

  $("aDataW").hidden = corrigindo;
  $("aContaW").hidden = corrigindo;
  $("aMovW").hidden = corrigindo;
  $("aDel").hidden = !(corrigindo && fundoEditado);
  $("aMovT").textContent = novoModo === "v" ? "Somar o valor da venda na conta" : "Descontar o valor da conta";

  if (corrigindo) {
    $("aGo").textContent = "Salvar";
  } else if (novoModo === "v") {
    $("aGo").textContent = "Registrar venda";
  } else {
    $("aGo").textContent = "Registrar compra";
  }

  if (corrigindo && fundoEditado) {
    const fundo = estado.fundos.find(function (f) {
      return f.id === fundoEditado;
    });
    if (fundo) {
      $("aQtd").value = fundo.cotas;
      $("aPreco").value = valorParaCampo(fundo.pm);
    }
  }
  atualizarAjuda();
}

// Texto de ajuda: total, novo preço médio, cotas que você tem...
function atualizarAjuda() {
  const cotas = Number($("aQtd").value.replace(/\D/g, "")) || 0;
  const preco = lerValor($("aPreco").value) || 0;
  const ticker = $("aTick").value.trim().toUpperCase();
  const fundo = estado.fundos.find(function (f) {
    return f.ticker === ticker;
  });

  let ajuda = "";
  if (modo !== "e" && cotas && preco) {
    ajuda = "Total: " + dinheiro(cotas * preco) + ".";
  }
  if (modo === "c" && fundo && cotas && preco) {
    const novoPrecoMedio = (fundo.cotas * fundo.pm + cotas * preco) / (fundo.cotas + cotas);
    ajuda += ` Novo preço médio: ${dinheiro(novoPrecoMedio)}.`;
  }
  if (modo === "v" && fundo) {
    ajuda += ` Você tem ${fundo.cotas} cota${fundo.cotas > 1 ? "s" : ""}.`;
  }
  if (modo !== "e" && $("aMov").checked) {
    ajuda += " Se depois importar o extrato do Inter, o Finly reconhece esta operação e não duplica.";
  }
  $("aHelp").textContent = ajuda.trim();
}

["aQtd", "aPreco", "aTick"].forEach(function (id) {
  $(id).addEventListener("input", atualizarAjuda);
});
$("aMov").onchange = atualizarAjuda;

function abrirFundo(novoModo, id) {
  fundoEditado = id || null;
  confirmarRemocao = false;
  $("aDel").textContent = "Remover fundo";
  $("amsg").textContent = "";

  const fundo = estado.fundos.find(function (f) {
    return f.id === id;
  });
  $("aTick").value = fundo ? fundo.ticker : "";
  $("aTick").readOnly = Boolean(fundo);

  // sugestões de códigos ao digitar
  let lista = "";
  for (const f of estado.fundos) {
    lista += `<option value="${escapar(f.ticker)}">`;
  }
  $("aList").innerHTML = lista;

  $("aQtd").value = "";
  const cotacao = fundo ? estado.cotacoes[fundo.ticker] : null;
  $("aPreco").value = fundo && novoModo === "c" && cotacao && cotacao.preco ? valorParaCampo(cotacao.preco) : "";
  $("aData").value = HOJE_TEXTO;

  // contas de onde sai o dinheiro (de preferência o Inter)
  const contas = estado.contas.filter(function (c) {
    return !ehGuardado(c.tipo) && c.tipo !== "cartao";
  });
  let opcoes = "";
  for (const c of contas) {
    opcoes += `<option value="${escapar(c.id)}">${escapar(c.nome)}</option>`;
  }
  $("aConta").innerHTML = opcoes;
  const inter = contas.find(function (c) {
    return c.banco === "inter";
  });
  if (inter) {
    $("aConta").value = inter.id;
  }

  $("aMov").checked = contas.length > 0;
  $("aMovW").style.opacity = contas.length ? "" : ".5";
  $("aMov").disabled = !contas.length;

  escolherModo(novoModo);
  $("aSheet").hidden = false;
  setTimeout(function () {
    (fundo ? $("aQtd") : $("aTick")).focus();
  }, 50);
}

$("fiiAdd").onclick = function () {
  abrirFundo("c", null);
};

function cliqueEmFundo(evento) {
  const linha = evento.target.closest("[data-ativo]");
  if (linha) {
    abrirFundo("c", linha.dataset.ativo);
  }
}
$("fiiBody").addEventListener("click", cliqueEmFundo);
$("fiiCards").addEventListener("click", cliqueEmFundo);

$("aModo").onclick = function (evento) {
  const botao = evento.target.closest("[data-m]");
  if (!botao) {
    return;
  }
  // venda e correção só para fundos que você já tem
  if (botao.dataset.m !== "c" && !fundoEditado) {
    const ticker = $("aTick").value.trim().toUpperCase();
    const fundo = estado.fundos.find(function (f) {
      return f.ticker === ticker;
    });
    if (!fundo) {
      $("amsg").textContent = "Escolha um fundo que você já tem.";
      return;
    }
    fundoEditado = fundo.id;
  }
  $("amsg").textContent = "";
  escolherModo(botao.dataset.m);
};

$("aCancel").onclick = function () {
  $("aSheet").hidden = true;
};

$("aDel").onclick = function () {
  if (!confirmarRemocao) {
    confirmarRemocao = true;
    $("aDel").textContent = "Confirmar remoção";
    return;
  }
  apagar(refFundo(fundoEditado));
  $("aSheet").hidden = true;
};

$("aForm").addEventListener("submit", function (evento) {
  evento.preventDefault();

  const ticker = $("aTick").value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z]{4}\d{1,2}[A-Z]?$/.test(ticker)) {
    $("amsg").textContent = "Código inválido. Ex.: MXRF11, HGLG11.";
    return;
  }
  const cotas = Number($("aQtd").value.replace(/\D/g, ""));
  const preco = lerValor($("aPreco").value);
  if (!(cotas > 0) && modo !== "e") {
    $("amsg").textContent = "Informe a quantidade de cotas.";
    return;
  }
  if (!preco) {
    $("amsg").textContent = "Informe o preço.";
    return;
  }

  const fundo = estado.fundos.find(function (f) {
    return f.ticker === ticker;
  });
  const referencia = refFundo(ticker);
  const agora = Date.now();
  const data = $("aData").value || HOJE_TEXTO;

  // corrigir: só troca cotas e preço médio
  if (modo === "e") {
    if (!(cotas > 0)) {
      apagar(referencia);
    } else {
      gravar(referencia, { ticker: ticker, cotas: cotas, pm: arredondar(preco) });
    }
    $("aSheet").hidden = true;
    return;
  }

  if (modo === "v") {
    if (!fundo || cotas > fundo.cotas) {
      $("amsg").textContent = fundo ? `Você tem só ${fundo.cotas} cotas.` : "Você não tem este fundo.";
      return;
    }
    const sobram = fundo.cotas - cotas;
    if (sobram > 0) {
      gravar(referencia, { ticker: ticker, cotas: sobram, pm: fundo.pm });
    } else {
      apagar(referencia);
    }
  } else {
    // compra: recalcula o preço médio
    const cotasAntes = fundo ? fundo.cotas : 0;
    const precoMedio = fundo ? (fundo.cotas * fundo.pm + cotas * preco) / (fundo.cotas + cotas) : preco;
    gravar(referencia, { ticker: ticker, cotas: cotasAntes + cotas, pm: arredondar(precoMedio) });
  }

  // o dinheiro vai da conta para "Fundos imobiliários" (ou volta, na venda)
  const conta = $("aConta").value;
  if ($("aMov").checked && conta) {
    const contaFundos = contaDosFundos();
    let idDosFundos = contaFundos ? contaFundos.id : null;
    if (!idDosFundos) {
      idDosFundos = novoIdDeConta();
      gravar(refConta(idDosFundos), { nome: "Fundos imobiliários", banco: "inter", tipo: "invest", fii: true, saldoInicial: 0, criado: agora });
    }
    const comprando = modo === "c";
    gravar(refLancamento(), {
      tipo: "t",
      valor: arredondar(cotas * preco),
      desc: (comprando ? "Compra " : "Venda ") + cotas + " " + ticker,
      de: comprando ? conta : idDosFundos,
      para: comprando ? idDosFundos : conta,
      data: data,
      extDe: null,
      extPara: null,
      criado: agora
    });
  }

  aviso((modo === "c" ? "Compra" : "Venda") + ` de ${cotas} ${ticker} registrada.`);
  $("aSheet").hidden = true;
  setTimeout(function () {
    atualizarCotacoes(true);
  }, 300);
});

// ---------- gráfico de dividendos ----------

export function desenharGraficoDeDividendos() {
  const caixa = $("fig4");
  const svg = $("svg4");
  const largura = caixa.clientWidth;
  const altura = caixa.clientHeight;
  if (!largura) {
    return;
  }

  const meses = [];
  for (let i = 11; i >= 0; i--) {
    const data = new Date(HOJE.getFullYear(), HOJE.getMonth() - i, 1);
    const chave = chaveDoMes(data.getFullYear(), data.getMonth());
    let total = 0;
    for (const l of estado.lancamentos) {
      if (l.tipo === "r" && l.cat === "Dividendos FII" && l.data.slice(0, 7) === chave) {
        total += l.valor;
      }
    }
    meses.push({ nome: MESES_CURTOS[data.getMonth()], valor: total });
  }

  let totalGeral = 0;
  for (const m of meses) {
    totalGeral += m.valor;
  }
  $("f4t").textContent = totalGeral ? "Você recebeu " + dinheiro(totalGeral) + " em dividendos" : "Dividendos por mês";

  const maior = Math.max(10, ...meses.map(function (m) {
    return m.valor;
  }));
  const marcas = marcasDoEixo(0, maior, 4);
  const topo = marcas[marcas.length - 1];

  const margem = { l: 46, r: 8, t: 18, b: 26 };
  const larguraUtil = largura - margem.l - margem.r;
  const alturaUtil = altura - margem.t - margem.b;
  const posY = function (valor) {
    return margem.t + (topo - valor) / topo * alturaUtil;
  };
  const larguraDoMes = larguraUtil / 12;
  const larguraDaBarra = Math.min(28, larguraDoMes * 0.6);

  let desenho = linhasDeFundo(marcas, margem, largura, posY, false);
  meses.forEach(function (m, i) {
    const centro = margem.l + larguraDoMes * i + larguraDoMes / 2;
    desenho += `<rect x="${centro - larguraDaBarra / 2}" y="${posY(m.valor)}" width="${larguraDaBarra}" height="${Math.max(0, posY(0) - posY(m.valor))}" rx="3" fill="var(--pos)" opacity="${i === 11 ? 1 : 0.7}"/>`;
    if (largura >= 480 || i % 2 === 1) {
      desenho += `<text x="${centro}" y="${altura - 6}" text-anchor="middle">${m.nome}</text>`;
    }
    if (m.valor && largura >= 560) {
      desenho += `<text x="${centro}" y="${posY(m.valor) - 5}" text-anchor="middle" style="font-size:11px;fill:var(--ink)">${numeroCurto(m.valor)}</text>`;
    }
  });

  if (!totalGeral) {
    desenho += `<text x="${margem.l + larguraUtil / 2}" y="${margem.t + alturaUtil / 2}" text-anchor="middle" style="font-size:13px">Os dividendos aparecem aqui ao importar o extrato do Inter</text>`;
  }
  svg.innerHTML = desenho;
}

