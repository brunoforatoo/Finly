// ==========================================================
// telas/faturas.js
// Tela "Pagamentos > Faturas do cartão".
// A tela mostra só um resumo de cada fatura (cartão, mês, valor e status).
// O botão "Detalhes" abre uma janela com as compras e as ações da fatura.
// ==========================================================

import { estado } from "../estado.js";
import { MESES } from "../constantes.js";
import {
  $, escapar, dinheiro, arredondar, lerValor, formatarData, dataParaTexto, valorParaCampo,
  aviso, HOJE_TEXTO
} from "../util.js";
import { buscarConta, bancoDaConta, limiteUsado, faturasDoCartao, cicloDaFatura, temCiclo } from "../calculos.js";
import { iconeDaConta } from "../componentes.js";
import { refConta, atualizar } from "../banco-de-dados.js";
import { abrirConta } from "./contas.js";
import { abrirNovaFatura } from "./nova-fatura.js";
import { abrirLancamento, escolherTipo, escolherPagamento, atualizarCamposDoPagamento } from "../lancamento.js";

// "2026-12" -> "dezembro 2026"
function nomeDaFatura(chave) {
  return MESES[Number(chave.slice(5)) - 1] + " " + chave.slice(0, 4);
}

// Status mostrado ao usuário: Aberta, Fechada ou Paga
// (uma fatura vencida e não paga aparece como "Fechada", com o aviso de vencida)
function statusParaMostrar(fatura) {
  if (fatura.status === "paga") {
    return { texto: "Paga", classe: "paga" };
  }
  if (fatura.status === "aberta") {
    return { texto: "Aberta", classe: "aberta" };
  }
  return { texto: "Fechada", classe: "fechada" };
}

function cartoes() {
  return estado.contas.filter(function (c) {
    return c.tipo === "cartao";
  });
}

// Fatura aberta na janela de detalhes: { cartao: id, chave: "AAAA-MM" }
let detalhe = null;

// ---------- lista de faturas ----------

export function desenharFaturas() {
  const lista = cartoes();

  if (!lista.length) {
    $("fatCards").innerHTML = `<div class="card" style="width:100%"><h2>Nenhum cartão cadastrado</h2><p class="sub">Lance a primeira fatura: escolha o banco do cartão e informe as compras que aparecem no app do banco.</p><div class="row-btns"><button class="btn" data-nova-fatura>+ Nova fatura</button><button class="btn ghost" data-go="contas">Bancos e cartões</button></div></div>`;
    $("fatListaCard").hidden = true;
    $("fatCfg").hidden = true;
    return;
  }
  $("fatListaCard").hidden = false;

  // filtro por cartão ("*" = todos)
  const filtroExiste = estado.cartaoDaFatura === "*" || lista.some(function (c) {
    return c.id === estado.cartaoDaFatura;
  });
  if (!filtroExiste) {
    estado.cartaoDaFatura = lista.length > 1 ? "*" : lista[0].id;
  }

  if (lista.length > 1) {
    let botoes = `<button data-fc="*" aria-pressed="${estado.cartaoDaFatura === "*"}">Todos os cartões</button>`;
    for (const c of lista) {
      botoes += `<button data-fc="${escapar(c.id)}" aria-pressed="${c.id === estado.cartaoDaFatura}"><i style="background:${bancoDaConta(c).cor}"></i>${escapar(c.nome)}</button>`;
    }
    $("fatCards").innerHTML = botoes;
  } else {
    $("fatCards").innerHTML = "";
  }

  const escolhidos = lista.filter(function (c) {
    return estado.cartaoDaFatura === "*" || c.id === estado.cartaoDaFatura;
  });

  // aviso para cartões sem fechamento/vencimento
  const semCiclo = escolhidos.filter(function (c) {
    return !temCiclo(c);
  });
  $("fatCfg").hidden = !semCiclo.length;
  if (semCiclo.length) {
    $("fatCfgTxt").innerHTML = `Informe o <b>dia de fechamento</b> e o <b>dia de vencimento</b> do ${escapar(semCiclo[0].nome)} para separar as faturas.`;
    $("fatCfgBtn").dataset.cartao = semCiclo[0].id;
  }

  // junta as faturas dos cartões escolhidos
  const linhas = [];
  for (const cartao of escolhidos) {
    const chaveAtual = cicloDaFatura(cartao, HOJE_TEXTO).key;
    for (const fatura of faturasDoCartao(cartao)) {
      // faturas zeradas só aparecem se for a atual
      if (fatura.total > 0.005 || fatura.key === chaveAtual) {
        linhas.push({ cartao: cartao, fatura: fatura });
      }
    }
  }

  // mais recentes primeiro; no mesmo mês, em ordem de cartão
  linhas.sort(function (a, b) {
    return b.fatura.key.localeCompare(a.fatura.key);
  });

  $("fatQtd").textContent = linhas.length + " fatura" + (linhas.length === 1 ? "" : "s");

  let html = `<div class="fat-linha titulos"><span>Cartão</span><span>Mês de referência</span><span>Valor total</span><span>Status</span><span></span></div>`;
  for (const { cartao, fatura } of linhas) {
    const status = statusParaMostrar(fatura);
    let aviso = temCiclo(cartao) ? "vence " + formatarData(fatura.vence) : "";
    let classeDoAviso = "";
    if (fatura.status === "vencida") {
      aviso = "vencida em " + formatarData(fatura.vence);
      classeDoAviso = "neg";
    }
    html += `<div class="fat-linha">
      <span class="cartao">${iconeDaConta(cartao)}<span>${escapar(cartao.nome)}</span></span>
      <span class="mes">${escapar(nomeDaFatura(fatura.key))}<small class="${classeDoAviso}">${aviso}</small></span>
      <span class="valor">${escapar(dinheiro(fatura.total))}</span>
      <span class="fstat ${status.classe}">${status.texto}</span>
      <button class="btn ghost" data-detalhes="${escapar(cartao.id)}|${fatura.key}">Detalhes</button>
    </div>`;
  }
  $("fatLista").innerHTML = html;

  // se a janela de detalhes estiver aberta, atualiza também
  if (detalhe && !$("fdSheet").hidden) {
    desenharDetalhes();
  }
}

$("fatCards").addEventListener("click", function (evento) {
  if (evento.target.closest("[data-nova-fatura]")) {
    abrirNovaFatura();
    return;
  }
  const botao = evento.target.closest("[data-fc]");
  if (botao) {
    estado.cartaoDaFatura = botao.dataset.fc;
    desenharFaturas();
  }
});

$("fatLista").addEventListener("click", function (evento) {
  const botao = evento.target.closest("[data-detalhes]");
  if (botao) {
    const [cartao, chave] = botao.dataset.detalhes.split("|");
    abrirDetalhesDaFatura(cartao, chave);
  }
});

$("fatNova").onclick = function () {
  abrirNovaFatura(estado.cartaoDaFatura === "*" ? null : estado.cartaoDaFatura);
};

$("fatCfgBtn").onclick = function () {
  abrirConta(buscarConta($("fatCfgBtn").dataset.cartao));
};

// ---------- janela de detalhes ----------

export function abrirDetalhesDaFatura(idDoCartao, chave) {
  detalhe = { cartao: idDoCartao, chave: chave };
  desenharDetalhes();
  $("fdSheet").hidden = false;
}

function faturaDoDetalhe() {
  const cartao = buscarConta(detalhe.cartao);
  if (!cartao) {
    return null;
  }
  const fatura = faturasDoCartao(cartao).find(function (f) {
    return f.key === detalhe.chave;
  });
  return fatura ? { cartao: cartao, fatura: fatura } : null;
}

function desenharDetalhes() {
  const encontrada = faturaDoDetalhe();
  if (!encontrada) {
    $("fdSheet").hidden = true;
    return;
  }
  const { cartao, fatura } = encontrada;
  const status = statusParaMostrar(fatura);

  $("fdT").textContent = "Fatura de " + nomeDaFatura(fatura.key);
  $("fdCartao").textContent = cartao.nome;
  $("fdValor").textContent = dinheiro(fatura.total);
  $("fdStatus").textContent = fatura.status === "vencida" ? "Fechada · vencida" : status.texto;
  $("fdStatus").className = "fstat " + status.classe;

  if (temCiclo(cartao)) {
    $("fdFecha").textContent = formatarData(fatura.fecha) + "/" + fatura.fecha.slice(0, 4);
    $("fdVence").textContent = formatarData(fatura.vence) + "/" + fatura.vence.slice(0, 4);
  } else {
    $("fdFecha").textContent = "configure o cartão";
    $("fdVence").textContent = "configure o cartão";
  }
  $("fdPago").textContent = dinheiro(fatura.pago);
  $("fdFalta").textContent = dinheiro(Math.max(0, arredondar(fatura.total - fatura.pago)));

  $("fatPagar").hidden = fatura.status === "paga" || fatura.total <= 0.005;
  $("fatDesfazer").hidden = !cartao.pagas[fatura.key];

  // limite do cartão
  const usado = limiteUsado(cartao);
  if (cartao.limite) {
    const porcentagem = Math.min(100, usado / cartao.limite * 100);
    $("fatLimBar").style.width = porcentagem.toFixed(1) + "%";
    $("fatLimBar").className = porcentagem > 90 ? "over" : "";
    $("fatLimSub").textContent = `Limite total ${dinheiro(cartao.limite)} · ${porcentagem.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% usado`;
    $("fatUsado").textContent = dinheiro(usado);
    $("fatDisp").textContent = dinheiro(Math.max(0, cartao.limite - usado));
  } else {
    $("fatLimBar").style.width = "0";
    $("fatLimSub").textContent = "Informe o limite em “Configurar cartão” para acompanhar o disponível.";
    $("fatUsado").textContent = dinheiro(usado);
    $("fatDisp").textContent = "—";
  }

  // compras e gastos da fatura
  const quantidade = fatura.itens.length;
  $("fatItensN").textContent = quantidade ? quantidade + (quantidade > 1 ? " itens" : " item") : "";

  if (!quantidade) {
    $("fatItens").innerHTML = `<div class="empty">Nenhuma compra nesta fatura. Use “+ Adicionar compra” para lançar o que aparece no app do banco.</div>`;
    return;
  }

  let html = "";
  for (const item of fatura.itens) {
    if (!item.id) {
      // dívida informada ao cadastrar o cartão
      html += `<div class="fd-item"><span class="dia">${formatarData(item.data)}</span><div><b>${escapar(item.desc)}</b><small>Informado ao cadastrar o cartão</small></div><span class="amt neg">− ${escapar(dinheiro(item.valor))}</span></div>`;
      continue;
    }
    const estorno = item.valor < 0;
    let marcas = "";
    if (item.parc && item.parc.de > 1) {
      marcas += `<span class="tag">parcela ${item.parc.n}/${item.parc.de}</span>`;
    }
    if (item.rec) {
      marcas += `<span class="tag">↻ fixo</span>`;
    }
    if (estorno) {
      marcas += `<span class="tag">estorno</span>`;
    }
    const valor = estorno ? "+ " + dinheiro(-item.valor) : "− " + dinheiro(item.valor);
    html += `<div class="fd-item" data-id="${escapar(item.id)}"><span class="dia">${formatarData(item.data)}</span><div><b>${escapar(item.desc)}</b><small>${escapar(item.cat)}${marcas}</small></div><span class="amt ${estorno ? "pos" : "neg"}">${escapar(valor)}</span></div>`;
  }
  $("fatItens").innerHTML = html;
}

function fecharDetalhes() {
  $("fdSheet").hidden = true;
}

$("fdFechar").onclick = fecharDetalhes;

// Clicar numa compra: fecha os detalhes e abre o lançamento para editar
$("fatItens").addEventListener("click", function (evento) {
  const linha = evento.target.closest(".fd-item[data-id]");
  if (!linha) {
    return;
  }
  const lancamento = estado.lancamentos.find(function (l) {
    return l.id === linha.dataset.id;
  });
  if (lancamento) {
    fecharDetalhes();
    abrirLancamento(lancamento);
  }
});

$("fatCfg2").onclick = function () {
  fecharDetalhes();
  abrirConta(buscarConta(detalhe.cartao));
};

// "+ Adicionar compra": abre o lançamento já no cartão, no crédito, com uma data dentro desta fatura
$("fatAdd").onclick = function () {
  const { cartao, fatura } = faturaDoDetalhe();
  fecharDetalhes();

  abrirLancamento(null);
  escolherTipo("d");
  $("fConta").value = cartao.id;
  escolherPagamento("credito");

  let data = HOJE_TEXTO;
  if (cicloDaFatura(cartao, data).key !== fatura.key) {
    // um dia antes do fechamento dessa fatura
    const diaAnterior = new Date(fatura.fecha + "T12:00");
    diaAnterior.setDate(diaAnterior.getDate() - 1);
    data = dataParaTexto(diaAnterior);
  }
  $("fData").value = data;
  atualizarCamposDoPagamento();
};

// ---------- janela "Pagar fatura" ----------
// Pagar só marca a fatura como paga (guardado no próprio cartão).
// Não sai de nenhuma conta e não conta como despesa: as compras já foram contadas.

$("fatPagar").onclick = function () {
  const { fatura } = faturaDoDetalhe();
  $("pT").textContent = "Pagar fatura de " + nomeDaFatura(fatura.key);
  $("pValor").value = valorParaCampo(arredondar(fatura.total - fatura.pago));
  $("pData").value = HOJE_TEXTO;
  $("pmsg").textContent = "";
  $("pHelp").textContent = "A fatura fica marcada como paga. Se pagou só uma parte, informe o valor pago.";
  $("pSheet").hidden = false;
};

$("pCancel").onclick = function () {
  $("pSheet").hidden = true;
};

$("pForm").addEventListener("submit", function (evento) {
  evento.preventDefault();
  const valor = lerValor($("pValor").value);
  const { cartao, fatura } = faturaDoDetalhe();
  if (!valor) {
    $("pmsg").textContent = "Informe o valor.";
    return;
  }

  // soma com o que já foi marcado antes nesta fatura (pagamento em partes)
  const pagas = { ...cartao.pagas };
  const anterior = pagas[fatura.key] ? pagas[fatura.key].valor : 0;
  pagas[fatura.key] = { valor: arredondar(anterior + valor), data: $("pData").value || HOJE_TEXTO };

  atualizar(refConta(cartao.id), { pagas: pagas });
  $("pSheet").hidden = true;
  aviso("Fatura de " + nomeDaFatura(fatura.key) + " marcada como paga (" + dinheiro(valor) + ").");
});

// Desfazer: tira a marca de paga desta fatura
$("fatDesfazer").onclick = function () {
  const { cartao, fatura } = faturaDoDetalhe();
  const pagas = { ...cartao.pagas };
  delete pagas[fatura.key];
  atualizar(refConta(cartao.id), { pagas: pagas });
  aviso("Pagamento desfeito.");
};
