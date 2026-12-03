// ==========================================================
// util.js
// Funções pequenas usadas em vários lugares:
// datas, dinheiro, leitura de números e avisos na tela.
// ==========================================================

// Atalho para pegar um elemento pelo id
export function $(id) {
  return document.getElementById(id);
}

// Protege um texto antes de colocar dentro do HTML (evita que < e > virem tags)
export function escapar(texto) {
  const trocas = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(texto).replace(/[&<>"']/g, function (caractere) {
    return trocas[caractere];
  });
}

// Formata um número como dinheiro: 1234.5 -> "R$ 1.234,50"
export function dinheiro(valor) {
  if (Object.is(valor, -0)) {
    valor = 0;
  }
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// Coloca zero à esquerda: 5 -> "05"
export function doisDigitos(numero) {
  return String(numero).padStart(2, "0");
}

// Arredonda para centavos
export function arredondar(valor) {
  return Math.round(valor * 100) / 100;
}

// Deixa o texto minúsculo, sem acentos e sem espaços repetidos (para comparar textos)
export function normalizar(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Diferença em dias entre duas datas "AAAA-MM-DD"
export function diferencaEmDias(dataA, dataB) {
  return Math.abs((Date.parse(dataA) - Date.parse(dataB)) / 864e5);
}

// ---------- datas ----------

// Data de hoje (fica fixa enquanto o app está aberto)
export const HOJE = new Date();
export const HOJE_TEXTO = HOJE.getFullYear() + "-" + doisDigitos(HOJE.getMonth() + 1) + "-" + doisDigitos(HOJE.getDate());
export const MES_DE_HOJE = HOJE_TEXTO.slice(0, 7);

// Transforma ano e mês (0 a 11) no texto "AAAA-MM"
export function chaveDoMes(ano, mes) {
  return ano + "-" + doisDigitos(mes + 1);
}

// Soma meses: (2026, 11, 1) -> [2027, 0]
export function somarMeses(ano, mes, quantidade) {
  const data = new Date(ano, mes + quantidade, 1);
  return [data.getFullYear(), data.getMonth()];
}

// Monta "AAAA-MM-DD". Se o dia não existir no mês (ex.: 31 de fevereiro), usa o último dia.
export function montarData(ano, mes, dia) {
  const ultimoDia = new Date(ano, mes + 1, 0).getDate();
  return ano + "-" + doisDigitos(mes + 1) + "-" + doisDigitos(Math.min(dia, ultimoDia));
}

// Converte um objeto Date em "AAAA-MM-DD"
export function dataParaTexto(data) {
  return data.getFullYear() + "-" + doisDigitos(data.getMonth() + 1) + "-" + doisDigitos(data.getDate());
}

// "2026-11-05" -> "05/11"
export function formatarData(data) {
  const d = new Date(data + "T12:00");
  return doisDigitos(d.getDate()) + "/" + doisDigitos(d.getMonth() + 1);
}

// "2026-11-05" -> "05/11/2026"
export function formatarDataComAno(data) {
  return formatarData(data) + "/" + data.slice(0, 4);
}

// Quantos meses de "AAAA-MM" até "AAAA-MM"
export function mesesEntre(inicio, fim) {
  const mesesFim = Number(fim.slice(0, 4)) * 12 + Number(fim.slice(5, 7));
  const mesesInicio = Number(inicio.slice(0, 4)) * 12 + Number(inicio.slice(5, 7));
  return mesesFim - mesesInicio;
}

// Confere se é um dia de 1 a 31. Devolve o dia ou 0 se for inválido.
export function diaValido(valor) {
  const numero = parseInt(valor, 10);
  if (numero >= 1 && numero <= 31) {
    return numero;
  }
  return 0;
}

// ---------- leitura de números e datas digitados ----------

// Lê um número escrito de qualquer jeito: "1.234,56", "-1234.56", "R$ 10", "(50,00)"
export function lerNumero(texto) {
  texto = String(texto ?? "").trim();
  const negativo = /^\(.*\)$/.test(texto) || /-/.test(texto);

  texto = texto.replace(/[^\d,.]/g, "");
  const ultimaVirgula = texto.lastIndexOf(",");
  const ultimoPonto = texto.lastIndexOf(".");

  if (ultimaVirgula > -1 && ultimoPonto > -1) {
    // tem vírgula e ponto: o que vier por último é o separador de centavos
    if (ultimaVirgula > ultimoPonto) {
      texto = texto.replace(/\./g, "").replace(",", ".");
    } else {
      texto = texto.replace(/,/g, "");
    }
  } else if (ultimaVirgula > -1) {
    texto = texto.replace(/\./g, "").replace(",", ".");
  } else if (ultimoPonto > -1 && /\.\d{3}$/.test(texto)) {
    // "1.000" é mil, não um vírgula zero
    texto = texto.replace(/\./g, "");
  }

  const numero = parseFloat(texto);
  if (!isFinite(numero)) {
    return NaN;
  }
  return negativo ? -numero : numero;
}

// Lê um valor em dinheiro maior que zero. Devolve null se for inválido.
export function lerValor(texto) {
  const numero = lerNumero(texto);
  if (numero > 0) {
    return arredondar(numero);
  }
  return null;
}

// Lê datas nos formatos "2026-11-05", "05/11/2026", "05/11/26" e "20261105"
export function lerData(texto) {
  texto = String(texto || "").trim();
  let partes;

  partes = texto.match(/^(\d{4})-(\d\d)-(\d\d)/);
  if (partes) {
    return partes[1] + "-" + partes[2] + "-" + partes[3];
  }

  partes = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (partes) {
    let ano = partes[3];
    if (ano.length === 2) {
      ano = "20" + ano;
    }
    return ano + "-" + doisDigitos(partes[2]) + "-" + doisDigitos(partes[1]);
  }

  partes = texto.match(/^(\d{4})(\d\d)(\d\d)/);
  if (partes) {
    return partes[1] + "-" + partes[2] + "-" + partes[3];
  }

  return null;
}

// Soma os valores dos lançamentos de um tipo ("r", "d" ou "t")
export function somarPorTipo(lancamentos, tipo) {
  let total = 0;
  for (const lancamento of lancamentos) {
    if (lancamento.tipo === tipo) {
      total += lancamento.valor;
    }
  }
  return total;
}

// Remove os campos "undefined" antes de salvar no banco
export function semCamposVazios(objeto) {
  const resultado = {};
  for (const chave in objeto) {
    if (objeto[chave] !== undefined) {
      resultado[chave] = objeto[chave];
    }
  }
  return resultado;
}

// ---------- avisos na tela ----------

// Mostra uma mensagem rápida que some sozinha
export function aviso(texto) {
  document.querySelectorAll(".toast").forEach(function (antigo) {
    antigo.remove();
  });
  const elemento = document.createElement("div");
  elemento.className = "toast";
  elemento.textContent = texto;
  document.body.appendChild(elemento);
  setTimeout(function () {
    elemento.remove();
  }, 3800);
}

// Atualiza o texto e a bolinha de status ("Sincronizado", "Conectando…")
export function mostrarStatus(texto, tipo) {
  $("status").textContent = texto;
  $("status2").textContent = texto;
  $("dot").className = "dot " + (tipo || "");
  $("dot2").className = "dot " + (tipo || "");
}

// Formata um número no padrão brasileiro com casas decimais fixas
export function numeroComCasas(valor, casas) {
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

// Valor em dinheiro para colocar num campo de texto: 1234.5 -> "1.234,50"
export function valorParaCampo(valor) {
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 });
}
