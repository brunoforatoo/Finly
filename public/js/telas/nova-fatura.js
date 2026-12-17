// ==========================================================
// telas/nova-fatura.js
// Janela "Nova fatura": escolhe o cartão (ou cadastra um novo),
// o mês da fatura e lança várias compras de uma vez.
// Cada compra vira um lançamento de despesa no cartão, com uma data
// dentro da fatura escolhida. Parcelas ("3/10") criam também as próximas.
// ==========================================================

import { estado } from "../estado.js";
import { BANCOS, BANCOS_POPULARES, MESES } from "../constantes.js";
import { $, escapar, dinheiro, arredondar, lerValor, diaValido, somarMeses, chaveDoMes, aviso, HOJE_TEXTO } from "../util.js";
import { buscarConta, categorias, adivinharCategoria, cicloDaFatura, dataDentroDaFatura, temCiclo } from "../calculos.js";
import { refConta, refLancamento, novoIdDeConta, novoIdDeLancamento, novoLote, enviarLote, atualizar } from "../banco-de-dados.js";

const CARTAO_NOVO = "__novo";

function cartoes() {
  return estado.contas.filter(function (c) {
    return c.tipo === "cartao";
  });
}

// ---------- abrir ----------

export function abrirNovaFatura(idDoCartao) {
  const lista = cartoes();

  let opcoes = "";
  for (const c of lista) {
    opcoes += `<option value="${escapar(c.id)}">${escapar(c.nome)}</option>`;
  }
  opcoes += `<option value="${CARTAO_NOVO}">+ Cadastrar novo cartão</option>`;
  $("nfCartao").innerHTML = opcoes;

  let bancos = "";
  for (const codigo of [...BANCOS_POPULARES, "outro"]) {
    bancos += `<option value="${codigo}">${escapar(BANCOS[codigo].nome)}</option>`;
  }
  $("nfBanco").innerHTML = bancos;

  const existe = lista.some(function (c) {
    return c.id === idDoCartao;
  });
  $("nfCartao").value = existe ? idDoCartao : (lista.length ? lista[0].id : CARTAO_NOVO);
  $("nfNome").value = "";
  $("nfFecha").value = "";
  $("nfVence").value = "";
  $("nfMsg").textContent = "";
  $("nfItens").innerHTML = "";
  adicionarLinha();
  adicionarLinha();
  adicionarLinha();

  ajustarCamposDoCartao();
  $("nfSheet").hidden = false;
}

// ---------- cartão escolhido ----------

// O cartão como ele vai ficar (com os dias digitados, se faltarem)
function cartaoDoFormulario() {
  const escolhido = $("nfCartao").value;
  const existente = escolhido === CARTAO_NOVO ? null : buscarConta(escolhido);
  const precisaDosDias = !existente || !temCiclo(existente);
  return {
    novo: !existente,
    existente: existente,
    precisaDosDias: precisaDosDias,
    fechamento: precisaDosDias ? diaValido($("nfFecha").value) : existente.fechamento,
    vencimento: precisaDosDias ? diaValido($("nfVence").value) : existente.vencimento
  };
}

function ajustarCamposDoCartao() {
  const cartao = cartaoDoFormulario();
  $("nfBancoW").hidden = !cartao.novo;
  $("nfNomeW").hidden = !cartao.novo;
  $("nfFechaW").hidden = !cartao.precisaDosDias;
  $("nfVenceW").hidden = !cartao.precisaDosDias;
  if (cartao.novo && !$("nfNome").value.trim()) {
    sugerirNome();
  }
  montarMeses();
}

// Nome sugerido pelo banco: "Cartão Nubank"
let nomeSugerido = "";
function sugerirNome() {
  if ($("nfNome").value.trim() && $("nfNome").value !== nomeSugerido) {
    return;
  }
  const codigo = $("nfBanco").value;
  nomeSugerido = codigo === "outro" ? "" : "Cartão " + BANCOS[codigo].nome.replace("Banco do Brasil", "BB");
  $("nfNome").value = nomeSugerido;
}

// Opções de mês: 3 meses antes até 2 depois da fatura aberta hoje
function montarMeses() {
  const cartao = cartaoDoFormulario();
  const escolhido = $("nfMes").value;
  const temDias = cartao.fechamento && cartao.vencimento;
  const aberta = temDias ? cicloDaFatura(cartao, HOJE_TEXTO).key : HOJE_TEXTO.slice(0, 7);

  let opcoes = "";
  for (let i = 2; i >= -3; i--) {
    const [ano, mes] = somarMeses(Number(aberta.slice(0, 4)), Number(aberta.slice(5, 7)) - 1, i);
    const chave = chaveDoMes(ano, mes);
    const marca = chave === aberta ? " (aberta)" : "";
    opcoes += `<option value="${chave}">${MESES[mes]} ${ano}${marca}</option>`;
  }
  $("nfMes").innerHTML = opcoes;
  const existe = [...$("nfMes").options].some(function (o) {
    return o.value === escolhido;
  });
  $("nfMes").value = existe ? escolhido : aberta;
}

$("nfCartao").onchange = ajustarCamposDoCartao;
$("nfBanco").onchange = sugerirNome;
$("nfFecha").oninput = montarMeses;
$("nfVence").oninput = montarMeses;

// ---------- linhas de compras ----------

function opcoesDeCategoria(escolhida) {
  return categorias("d").map(function (c) {
    return `<option${c === escolhida ? " selected" : ""}>${escapar(c)}</option>`;
  }).join("");
}

function adicionarLinha() {
  const linha = document.createElement("div");
  linha.className = "nf-linha";
  linha.innerHTML = `<input class="nf-desc" maxlength="60" placeholder="Ex.: Supermercado" aria-label="Descrição">
    <input class="nf-valor" inputmode="decimal" placeholder="0,00" aria-label="Valor">
    <input class="nf-parc" maxlength="7" placeholder="à vista" aria-label="Parcela">
    <select class="nf-cat" aria-label="Categoria">${opcoesDeCategoria("Outros")}</select>
    <button type="button" class="nf-x" aria-label="Remover compra">×</button>`;
  $("nfItens").appendChild(linha);
  return linha;
}

$("nfMais").onclick = function () {
  adicionarLinha().querySelector(".nf-desc").focus();
};

$("nfItens").addEventListener("click", function (evento) {
  const remover = evento.target.closest(".nf-x");
  if (remover) {
    remover.parentElement.remove();
    if (!$("nfItens").children.length) {
      adicionarLinha();
    }
    atualizarTotal();
  }
});

// Ao sair da descrição, sugere a categoria (se ainda estiver em "Outros")
$("nfItens").addEventListener("change", function (evento) {
  if (evento.target.classList.contains("nf-desc")) {
    const categoria = evento.target.parentElement.querySelector(".nf-cat");
    if (categoria.value === "Outros" && evento.target.value.trim()) {
      categoria.value = adivinharCategoria(evento.target.value, "d");
    }
  }
});
$("nfItens").addEventListener("input", atualizarTotal);

// Lê "3/10", "3 de 10" ou "3x10". Vazio = à vista. Devolve null se for inválido.
function lerParcela(texto) {
  const limpo = texto.trim().toLowerCase();
  if (!limpo || limpo === "à vista" || limpo === "a vista" || limpo === "1") {
    return { n: 1, de: 1 };
  }
  const partes = limpo.match(/^(\d{1,2})\s*(?:\/|de|x)\s*(\d{1,2})$/);
  if (!partes) {
    return null;
  }
  const n = Number(partes[1]);
  const de = Number(partes[2]);
  if (n < 1 || de < 1 || n > de || de > 48) {
    return null;
  }
  return { n: n, de: de };
}

// Lê todas as linhas preenchidas. Devolve { compras } ou { erro }
function lerCompras() {
  const compras = [];
  let numero = 0;
  for (const linha of $("nfItens").children) {
    numero++;
    const desc = linha.querySelector(".nf-desc").value.trim();
    const textoDoValor = linha.querySelector(".nf-valor").value.trim();
    const textoDaParcela = linha.querySelector(".nf-parc").value;
    if (!desc && !textoDoValor && !textoDaParcela.trim()) {
      continue; // linha vazia
    }
    const valor = lerValor(textoDoValor);
    if (!desc) {
      return { erro: `Compra ${numero}: falta a descrição.` };
    }
    if (!valor) {
      return { erro: `Compra ${numero}: valor inválido.` };
    }
    const parcela = lerParcela(textoDaParcela);
    if (!parcela) {
      return { erro: `Compra ${numero}: escreva a parcela como 3/10.` };
    }
    compras.push({ desc: desc, valor: valor, parcela: parcela, cat: linha.querySelector(".nf-cat").value });
  }
  return { compras: compras };
}

function atualizarTotal() {
  let total = 0;
  let quantas = 0;
  for (const linha of $("nfItens").children) {
    const valor = lerValor(linha.querySelector(".nf-valor").value);
    if (valor) {
      total += valor;
      quantas++;
    }
  }
  $("nfTotal").textContent = dinheiro(arredondar(total));
  $("nfQtd").textContent = quantas ? quantas + (quantas > 1 ? " compras" : " compra") : "";
}

// ---------- salvar ----------

$("nfForm").addEventListener("submit", function (evento) {
  evento.preventDefault();
  if (!estado.usuario) {
    $("nfMsg").textContent = "Sem conexão.";
    return;
  }

  const cartao = cartaoDoFormulario();
  if (cartao.novo && !$("nfNome").value.trim()) {
    $("nfMsg").textContent = "Dê um nome ao cartão.";
    return;
  }
  if (!cartao.fechamento || !cartao.vencimento) {
    $("nfMsg").textContent = "Informe o dia de fechamento e o de vencimento (1 a 31).";
    return;
  }

  const { compras, erro } = lerCompras();
  if (erro) {
    $("nfMsg").textContent = erro;
    return;
  }
  if (!compras.length) {
    $("nfMsg").textContent = "Adicione pelo menos uma compra.";
    return;
  }

  // 1º: o cartão (novo, ou só os dias que faltavam)
  let idDoCartao;
  let temDebito = false; // cartão com função débito: as compras daqui são no crédito
  if (cartao.novo) {
    idDoCartao = novoIdDeConta();
    const banco = $("nfBanco").value;
    const corrente = estado.contas.find(function (c) {
      return c.tipo === "corrente" && c.banco === banco;
    });
    temDebito = Boolean(corrente);
    const lote = novoLote();
    lote.set(refConta(idDoCartao), {
      nome: $("nfNome").value.trim(),
      banco: banco,
      tipo: "cartao",
      debito: corrente ? corrente.id : "",
      fechamento: cartao.fechamento,
      vencimento: cartao.vencimento,
      limite: 0,
      saldoInicial: 0,
      pagas: {},
      criado: Date.now()
    });
    enviarLote(lote);
  } else {
    idDoCartao = cartao.existente.id;
    temDebito = Boolean(cartao.existente.debito);
    if (cartao.precisaDosDias) {
      atualizar(refConta(idDoCartao), { fechamento: cartao.fechamento, vencimento: cartao.vencimento });
    }
  }

  // 2º: as compras. Parcela 3/10 lança da 3ª à 10ª, uma em cada fatura.
  const chave = $("nfMes").value;
  const anoDaFatura = Number(chave.slice(0, 4));
  const mesDaFatura = Number(chave.slice(5, 7)) - 1;
  let lote = novoLote();
  let operacoes = 0;
  let quantidade = 0;

  for (const compra of compras) {
    const grupo = compra.parcela.de > 1 ? novoIdDeLancamento() : null;
    for (let n = compra.parcela.n; n <= compra.parcela.de; n++) {
      const [ano, mes] = somarMeses(anoDaFatura, mesDaFatura, n - compra.parcela.n);
      const dados = {
        tipo: "d",
        valor: compra.valor,
        desc: grupo ? `${compra.desc} (${n}/${compra.parcela.de})` : compra.desc,
        cat: compra.cat,
        conta: idDoCartao,
        data: dataDentroDaFatura(cartao, chaveDoMes(ano, mes)),
        ext: null,
        criado: Date.now() + quantidade
      };
      if (temDebito) {
        dados.pag = "credito";
      }
      if (grupo) {
        dados.parc = { id: grupo, n: n, de: compra.parcela.de };
      }
      lote.set(refLancamento(), dados);
      quantidade++;
      operacoes++;
      // o Firestore aceita até 500 gravações por lote
      if (operacoes === 450) {
        enviarLote(lote);
        lote = novoLote();
        operacoes = 0;
      }
    }
  }
  enviarLote(lote);

  estado.cartaoDaFatura = idDoCartao;
  $("nfSheet").hidden = true;
  const nomeDoMes = MESES[mesDaFatura] + " " + anoDaFatura;
  aviso(`Fatura de ${nomeDoMes}: ${compras.length} compra${compras.length > 1 ? "s" : ""} lançada${compras.length > 1 ? "s" : ""}.`);
});

function fechar() {
  $("nfSheet").hidden = true;
}
$("nfFechar").onclick = fechar;
$("nfCancelar").onclick = fechar;
