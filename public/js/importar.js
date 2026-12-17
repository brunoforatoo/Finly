// ==========================================================
// importar.js
// Importação de extratos do banco (OFX ou CSV):
// lê o arquivo, monta uma prévia e grava o que foi confirmado.
//
// Na prévia, cada linha recebe uma "ação" no formato "tipo:valor":
//   cat:Alimentação   -> vira despesa/receita nessa categoria
//   tr:{conta}        -> vira transferência para/de outra conta
//   pair:{id}         -> junta com um lançamento de outra conta (vira uma transferência só)
//   half:{id}         -> é o outro lado de uma transferência já registrada
//   link:{id}         -> já foi lançado à mão; só liga ao extrato
// ==========================================================

import { estado } from "./estado.js";
import { BANCOS } from "./constantes.js";
import {
  $, escapar, dinheiro, arredondar, normalizar, diferencaEmDias, formatarData, formatarDataComAno,
  lerNumero, lerData, aviso
} from "./util.js";
import { buscarConta, nomeDaConta, categorias, adivinharCategoria } from "./calculos.js";
import { opcoesDeContas } from "./componentes.js";
import { refLancamento, refConta, refRecorrente, novoLote, enviarLote } from "./banco-de-dados.js";

// ---------- leitura do arquivo ----------

// Tenta ler como UTF-8; se falhar, usa a codificação antiga do Windows (comum em OFX de banco)
function lerTextoDoArquivo(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (erro) {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// Pega o valor de uma tag do OFX. Ex.: <TRNAMT>-50.00
function valorDaTag(texto, tag) {
  const achado = texto.match(new RegExp("<" + tag + ">([^<\\r\\n]*)", "i"));
  return achado ? achado[1].trim() : "";
}

// Lê um arquivo OFX
function lerOfx(texto) {
  const linhas = [];
  const blocos = /<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi;
  let achado;

  while ((achado = blocos.exec(texto))) {
    const bloco = achado[1];
    const data = lerData(valorDaTag(bloco, "DTPOSTED"));
    const valor = lerNumero(valorDaTag(bloco, "TRNAMT"));
    if (!data || !isFinite(valor) || !valor) {
      continue;
    }

    const memo = valorDaTag(bloco, "MEMO");
    const nome = valorDaTag(bloco, "NAME");
    let descricao;
    if (memo && nome && !normalizar(memo).includes(normalizar(nome))) {
      descricao = nome + " - " + memo;
    } else {
      descricao = memo || nome || "Sem descrição";
    }

    linhas.push({ data: data, valor: valor, desc: descricao.replace(/\s+/g, " ").slice(0, 80), fitid: valorDaTag(bloco, "FITID") });
  }

  // saldo informado pelo banco no fim do extrato
  let saldo = null;
  const blocoSaldo = texto.match(/<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|<\/CCSTMTRS>)/i);
  if (blocoSaldo) {
    const valor = lerNumero(valorDaTag(blocoSaldo[1], "BALAMT"));
    const data = lerData(valorDaTag(blocoSaldo[1], "DTASOF"));
    if (isFinite(valor) && data) {
      saldo = { valor: valor, data: data };
    }
  }

  return {
    rows: linhas,
    saldo: saldo,
    fmt: "ofx",
    bank: (valorDaTag(texto, "BANKID") || "").replace(/^0+/, ""),
    org: normalizar(valorDaTag(texto, "ORG")),
    card: /<CREDITCARDMSGSRS/i.test(texto)
  };
}

// Divide um CSV em linhas e colunas (aceita ; , ou tab, e campos entre aspas)
function dividirCsv(texto) {
  texto = texto.replace(/^﻿/, "");
  const primeiraLinha = texto.split(/\r?\n/).find(function (l) {
    return l.trim();
  }) || "";

  // o separador é o que mais aparece na primeira linha
  const separador = [";", ",", "\t"].sort(function (a, b) {
    return primeiraLinha.split(b).length - primeiraLinha.split(a).length;
  })[0];

  const linhas = [];
  let linha = [];
  let campo = "";
  let dentroDeAspas = false;

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (dentroDeAspas) {
      if (c == '"') {
        if (texto[i + 1] == '"') {
          campo += '"';
          i++;
        } else {
          dentroDeAspas = false;
        }
      } else {
        campo += c;
      }
    } else if (c == '"') {
      dentroDeAspas = true;
    } else if (c === separador) {
      linha.push(campo);
      campo = "";
    } else if (c == "\n") {
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = "";
    } else if (c != "\r") {
      campo += c;
    }
  }
  if (campo || linha.length) {
    linha.push(campo);
    linhas.push(linha);
  }

  return linhas.filter(function (l) {
    return l.some(function (x) {
      return x.trim();
    });
  });
}

// Lê um extrato em CSV, descobrindo sozinho quais colunas são data, valor e descrição
function lerCsv(texto) {
  const linhas = dividirCsv(texto);

  // linha de cabeçalho: a que tem "data" e "valor"
  const indiceCabecalho = linhas.findIndex(function (l) {
    const temData = l.some(function (c) {
      return /^(data|date)/.test(normalizar(c));
    });
    const temValor = l.some(function (c) {
      return /^(valor|amount|value)/.test(normalizar(c));
    });
    return temData && temValor;
  });
  if (indiceCabecalho < 0) {
    return null;
  }

  const cabecalho = linhas[indiceCabecalho].map(normalizar);
  function coluna(expressao) {
    return cabecalho.findIndex(function (nome) {
      return expressao.test(nome);
    });
  }

  const colData = coluna(/^(data|date)/);
  const colValor = coluna(/^(valor|amount|value)/);
  const colTipo = coluna(/^(tipo|natureza|d\/c|entrada\/saida)/);
  const colCategoria = coluna(/^(categoria|category)$/);
  const colSaldo = cabecalho.findIndex(function (nome, i) {
    return i !== colValor && /^saldo/.test(nome);
  });

  // colunas de descrição (pode ter mais de uma, são juntadas)
  const colunasDeDescricao = [];
  cabecalho.forEach(function (nome, i) {
    if (i === colData || i === colValor || i === colSaldo) return;
    if (/^(data|date|tipo|saldo|valor)/.test(nome)) return;
    if (/descri|historico|title|lancamento|detalhe|estabelecimento|memo|beneficiario/.test(nome)) {
      colunasDeDescricao.push(i);
    }
  });

  const saldos = [];
  const resultado = [];

  for (const l of linhas.slice(indiceCabecalho + 1)) {
    const data = lerData(l[colData]);
    let valor = lerNumero(l[colValor]);
    if (!data || !isFinite(valor) || !valor) {
      continue;
    }

    // coluna de tipo (entrada/saída) define o sinal
    if (colTipo >= 0) {
      const tipo = normalizar(l[colTipo]);
      if (/despesa|saida|debito|^d$|^-$/.test(tipo)) {
        valor = -Math.abs(valor);
      } else if (/receita|entrada|credito|^c$/.test(tipo)) {
        valor = Math.abs(valor);
      } else if (/transfer/.test(tipo)) {
        continue;
      }
    }

    const partes = [];
    for (const i of colunasDeDescricao) {
      const parte = (l[i] || "").trim();
      if (parte && !partes.includes(parte)) {
        partes.push(parte);
      }
    }
    const descricao = partes.join(" - ") || "Sem descrição";

    // linhas de "Saldo do dia" não são lançamentos
    if (/^(saldo|s a l d o)/.test(normalizar(descricao))) {
      continue;
    }

    if (colSaldo >= 0) {
      const valorDoSaldo = lerNumero(l[colSaldo]);
      if (isFinite(valorDoSaldo)) {
        saldos.push({ data: data, valor: arredondar(valorDoSaldo) });
      }
    }

    resultado.push({
      data: data,
      valor: valor,
      desc: descricao.replace(/\s+/g, " ").slice(0, 80),
      cat: colCategoria >= 0 ? (l[colCategoria] || "").trim() : ""
    });
  }

  // saldo do último dia do extrato (vale para arquivos em ordem crescente ou decrescente)
  let saldo = null;
  if (saldos.length) {
    const crescente = saldos[0].data <= saldos[saldos.length - 1].data;
    let ultimaData = "";
    for (const s of saldos) {
      if (s.data > ultimaData) {
        ultimaData = s.data;
      }
    }
    const doUltimoDia = saldos.filter(function (s) {
      return s.data === ultimaData;
    });
    saldo = crescente ? doUltimoDia[doUltimoDia.length - 1] : doUltimoDia[0];
  }

  return { rows: resultado, saldo: saldo, fmt: "csv", temTipo: colTipo >= 0, bank: "", org: "", card: false };
}

// Descobre de qual conta é o extrato pelo código do banco ou pelo nome do arquivo
function descobrirConta(extrato, nomeDoArquivo) {
  const arquivo = normalizar(nomeDoArquivo);
  let banco = null;

  for (const [codigo, dados] of Object.entries(BANCOS)) {
    if (dados.codigos.includes(extrato.bank)) {
      banco = codigo;
    }
  }
  if (!banco) {
    if (/nu ?pagamentos|nubank/.test(extrato.org) || /nubank|^nu_/.test(arquivo)) {
      banco = "nubank";
    } else if (/inter/.test(extrato.org) || /inter/.test(arquivo)) {
      banco = "inter";
    } else if (/banco do brasil/.test(extrato.org)) {
      banco = "bb";
    }
  }
  if (!banco) {
    return null;
  }

  const ehFatura = extrato.card || /fatura|cartao|card/.test(arquivo);
  // extrato de conta vai para a conta corrente (nunca para uma caixinha do mesmo banco)
  const exata = estado.contas.find(function (c) {
    if (c.banco !== banco) return false;
    return ehFatura ? c.tipo === "cartao" : (c.tipo === "corrente" || c.tipo === "carteira");
  });
  const mesmoBanco = estado.contas.find(function (c) {
    return c.banco === banco && c.tipo !== "reserva" && !c.fii;
  });
  const conta = exata || mesmoBanco;
  return (conta && conta.id) || null;
}

// ---------- janela de importação ----------

let importacao = { parsed: null, conta: "", items: [] };

export function abrirImportacao(contaId) {
  importacao = { parsed: null, conta: contaId || "", items: [] };
  $("iFile").value = "";
  $("imsg1").textContent = "";
  $("imp1").hidden = false;
  $("imp2").hidden = true;

  const primeira = estado.contas[0] && estado.contas[0].id;
  $("iConta").innerHTML = opcoesDeContas(contaId || primeira || "");
  if (!estado.contas.length) {
    $("imsg1").textContent = "Dica: cadastre suas contas primeiro (tela Contas) para separar os saldos e reconhecer transferências.";
  }
  $("iSheet").hidden = false;
}

$("cfgImp").onclick = function () {
  abrirImportacao(null);
};
$("iCancel1").onclick = function () {
  $("iSheet").hidden = true;
};
$("iBack").onclick = function () {
  $("imp1").hidden = false;
  $("imp2").hidden = true;
};

// Quando o arquivo é escolhido
$("iFile").onchange = async function () {
  const arquivo = $("iFile").files[0];
  if (!arquivo) {
    return;
  }
  $("imsg1").textContent = "";

  const texto = lerTextoDoArquivo(await arquivo.arrayBuffer());
  const ehOfx = /<OFX>|OFXHEADER/i.test(texto);
  const extrato = ehOfx ? lerOfx(texto) : lerCsv(texto);

  if (!extrato || !extrato.rows.length) {
    importacao.parsed = null;
    $("imsg1").textContent = "Não encontrei lançamentos neste arquivo. Use o extrato em OFX ou CSV exportado pelo banco.";
    return;
  }

  importacao.parsed = extrato;
  const conta = descobrirConta(extrato, arquivo.name);
  if (conta) {
    $("iConta").value = conta;
  }
};

$("iNext").onclick = function () {
  if (!importacao.parsed) {
    $("imsg1").textContent = "Escolha o arquivo do extrato.";
    return;
  }
  importacao.conta = $("iConta").value;
  importacao.items = montarPrevia(importacao.parsed, importacao.conta);
  desenharPrevia();
  $("imp1").hidden = true;
  $("imp2").hidden = false;
};

// ---------- prévia ----------

// Para cada linha do extrato decide o que fazer (categoria, transferência, duplicado...)
function montarPrevia(extrato, contaId) {
  const conta = buscarConta(contaId);
  const ehCartao = conta && conta.tipo === "cartao";

  // na fatura em CSV as compras vêm positivas; invertemos para virarem saídas
  const linhas = extrato.rows.map(function (r) {
    const inverter = extrato.fmt === "csv" && ehCartao && !extrato.temTipo;
    return { ...r, valor: inverter ? -r.valor : r.valor };
  });

  // códigos de lançamentos já importados antes (para não duplicar)
  const jaImportados = new Set();
  for (const l of estado.lancamentos) {
    for (const codigo of [l.ext, l.extDe, l.extPara]) {
      if (codigo) {
        jaImportados.add(codigo);
      }
    }
  }

  const usados = new Set();        // lançamentos já ligados a alguma linha
  const vistosNoArquivo = new Set();
  const meuNome = normalizar(estado.perfil.nome);

  linhas.sort(function (a, b) {
    return a.data.localeCompare(b.data);
  });

  return linhas.map(function (r) {
    const tipo = r.valor > 0 ? "r" : "d";
    const valor = arredondar(Math.abs(r.valor));
    const codigo = (contaId || "sem") + "|" + (r.fitid || (r.data + "|" + valor + "|" + tipo + "|" + normalizar(r.desc)));
    const categoria = r.cat && categorias(tipo).includes(r.cat) ? r.cat : adivinharCategoria(r.desc, tipo);

    const item = { data: r.data, desc: r.desc, valor: valor, tipo: tipo, ext: codigo, on: true, nota: "", cls: "", acao: "cat:" + categoria };

    // já importado antes, ou repetido no mesmo arquivo
    if (jaImportados.has(codigo) || vistosNoArquivo.has(codigo)) {
      item.on = false;
      item.nota = "Já importado";
      item.cls = "dup";
      return item;
    }
    vistosNoArquivo.add(codigo);

    if (contaId) {
      // 1) transferência já registrada (ex.: pelo botão "Guardar") esperando este lado
      const metade = estado.lancamentos.find(function (l) {
        if (l.tipo !== "t" || usados.has(l.id) || l.valor !== valor || diferencaEmDias(l.data, r.data) > 3) return false;
        if (tipo === "r") return l.para === contaId && !l.extPara;
        return l.de === contaId && !l.extDe;
      });
      if (metade) {
        usados.add(metade.id);
        item.acao = "half:" + metade.id;
        item.nota = "Transferência já registrada";
        item.cls = "tr";
        return item;
      }

      // 2) mesmo valor no sentido oposto em outra conta sua (até 3 dias de diferença).
      // Compras no cartão de crédito não são transferências, por isso ficam de fora.
      const candidatos = estado.lancamentos.filter(function (l) {
        const outraConta = buscarConta(l.conta);
        return l.tipo === (tipo === "r" ? "d" : "r") && l.conta && l.conta !== contaId && !usados.has(l.id) &&
          !(outraConta && outraConta.tipo === "cartao") &&
          l.valor === valor && diferencaEmDias(l.data, r.data) <= 3;
      }).sort(function (a, b) {
        return diferencaEmDias(a.data, r.data) - diferencaEmDias(b.data, r.data);
      });
      const par = candidatos[0];
      if (par) {
        usados.add(par.id);
        item.acao = "pair:" + par.id;
        item.par = par;
        item.nota = "Transferência " + (tipo === "d" ? "para " : "de ") + nomeDaConta(par.conta);
        item.cls = "tr";
        return item;
      }

      // 3) já lançado à mão nesta conta
      const manual = estado.lancamentos.find(function (l) {
        return l.tipo === tipo && l.conta === contaId && !l.ext && !usados.has(l.id) && l.valor === valor && diferencaEmDias(l.data, r.data) <= 3;
      });
      if (manual) {
        usados.add(manual.id);
        item.acao = "link:" + manual.id;
        item.nota = "Já lançado à mão: será vinculado";
        item.cls = "dup";
        return item;
      }
    }

    const texto = normalizar(r.desc);
    const caixinhas = estado.contas.filter(function (c) {
      return c.tipo === "reserva";
    });
    const contaDosFundos = estado.contas.find(function (c) {
      return c.fii;
    });
    const banco = conta && conta.banco;

    // compra ou venda de fundos no Inter
    if (contaId && contaDosFundos && banco === "inter") {
      const palavras = tipo === "d"
        ? /compra|liquidacao|bovespa|\bb3\b|inter dtvm|corretora|negociac|investimento|aplicacao/
        : /venda|liquidacao|bovespa|\bb3\b|inter dtvm|resgate/;
      if (palavras.test(texto) && !/dividend|provento|rendimento/.test(texto)) {
        item.acao = "tr:" + contaDosFundos.id;
        item.nota = tipo === "d" ? "Compra de fundos: confira" : "Venda de fundos: confira";
        item.cls = "tr";
        return item;
      }
    }

    // dinheiro guardado ou resgatado de uma caixinha
    const pareceCaixinha = /dinheiro guardado|dinheiro resgatado|guardad|caixinha|aplicacao rdb|resgate rdb|\brdb\b/.test(texto) ||
      (banco === "nubank" && /^(aplicacao|resgate)\b/.test(texto));
    if (contaId && caixinhas.length && pareceCaixinha) {
      const caixinha = caixinhas.find(function (c) {
        return c.origem === contaId;
      }) || caixinhas[0];
      item.acao = "tr:" + caixinha.id;
      item.nota = "Caixinha " + caixinha.nome + ": confira";
      item.cls = "tr";
      return item;
    }

    // parece transferência para você mesmo (pelo seu nome ou palavras comuns)
    const palavrasDeTransferencia = /mesma titularidade|pagamento de fatura|pagto fatura|pagamento fatura|fatura do cartao|aplicacao|resgate|rdb|caixinha/;
    if (palavrasDeTransferencia.test(texto) || (meuNome.length >= 4 && texto.includes(meuNome))) {
      item.nota = "Parece transferência entre suas contas: escolha a conta abaixo";
      item.cls = "hint";
    }
    return item;
  });
}

// Opções do <select> de cada linha da prévia
function opcoesDaLinha(item) {
  let html = "";
  if (item.acao.startsWith("pair:")) {
    html += `<option value="${escapar(item.acao)}">⇄ Transferência ${item.tipo === "d" ? "para" : "de"} ${escapar(nomeDaConta(item.par.conta))} (${formatarData(item.par.data)})</option>`;
  }
  if (item.acao.startsWith("half:")) {
    html += `<option value="${escapar(item.acao)}">⇄ Transferência já registrada</option>`;
  }
  if (item.acao.startsWith("link:")) {
    html += `<option value="${escapar(item.acao)}">Vincular ao lançamento já existente</option>`;
  }

  html += `<optgroup label="${item.tipo === "d" ? "Despesa" : "Receita"}">`;
  for (const categoria of categorias(item.tipo)) {
    html += `<option value="cat:${escapar(categoria)}">${escapar(categoria)}</option>`;
  }
  html += `</optgroup>`;

  if (importacao.conta && estado.contas.length > 1) {
    html += `<optgroup label="Transferência entre suas contas">`;
    for (const c of estado.contas) {
      if (c.id !== importacao.conta) {
        html += `<option value="tr:${escapar(c.id)}">⇄ ${item.tipo === "d" ? "Para" : "De"} ${escapar(c.nome)}</option>`;
      }
    }
    html += `</optgroup>`;
  }
  return html;
}

function desenharPrevia() {
  const itens = importacao.items;
  const marcados = itens.filter(function (i) {
    return i.on;
  });
  const transferencias = marcados.filter(function (i) {
    return /^(pair|half|tr):/.test(i.acao);
  }).length;
  const ignorados = itens.filter(function (i) {
    return i.cls === "dup" && !i.on;
  }).length;

  let entradas = 0;
  let saidas = 0;
  for (const i of marcados) {
    if (i.tipo === "r") {
      entradas += i.valor;
    } else {
      saidas += i.valor;
    }
  }
  entradas = arredondar(entradas);
  saidas = arredondar(saidas);

  $("iT").textContent = "Importar extrato · " + nomeDaConta(importacao.conta);

  let resumo = `<span><b>${marcados.length}</b> para importar</span><span class="pos">Entradas <b>${escapar(dinheiro(entradas))}</b></span><span class="neg">Saídas <b>${escapar(dinheiro(saidas))}</b></span>`;
  if (transferencias) {
    resumo += `<span style="color:var(--acc)">⇄ <b>${transferencias}</b> transferência(s)</span>`;
  }
  if (ignorados) {
    resumo += `<span style="color:var(--mute)"><b>${ignorados}</b> já existente(s), ignorado(s)</span>`;
  }
  $("iSum").innerHTML = resumo;

  // opção de ajustar o saldo da conta pelo saldo do banco
  const saldo = importacao.parsed.saldo;
  $("iSaldoWrap").hidden = !(saldo && importacao.conta);
  if (saldo && importacao.conta) {
    $("iSaldoTxt").textContent = `Ajustar o saldo de ${nomeDaConta(importacao.conta)} para ${dinheiro(saldo.valor)}, informado pelo banco em ${formatarDataComAno(saldo.data)}`;
  }

  if (itens.length) {
    let html = "";
    itens.forEach(function (item, i) {
      const etiqueta = item.nota ? ` <span class="badge ${item.cls}">${escapar(item.nota)}</span>` : "";
      html += `<div class="ir ${item.on ? "" : "off"}"><input type="checkbox" data-i="${i}" ${item.on ? "checked" : ""} aria-label="Importar"><div class="d"><b>${escapar(item.desc)}</b><small>${formatarDataComAno(item.data)}${etiqueta}</small></div><span class="amt ${item.tipo === "r" ? "pos" : "neg"}">${item.tipo === "r" ? "+" : "−"} ${escapar(dinheiro(item.valor))}</span><select data-s="${i}" aria-label="Classificação">${opcoesDaLinha(item)}</select></div>`;
    });
    $("iList").innerHTML = html;
  } else {
    $("iList").innerHTML = `<div class="empty">Nada para importar.</div>`;
  }

  // deixa cada select com a ação escolhida
  itens.forEach(function (item, i) {
    const select = $("iList").querySelector(`[data-s="${i}"]`);
    if (select) {
      select.value = item.acao;
    }
  });

  $("iGo").textContent = marcados.length ? "Importar " + marcados.length : "Importar";
  $("iGo").disabled = !marcados.length && !(saldo && importacao.conta && $("iSaldo").checked);
}

// marcar/desmarcar linha ou trocar a ação
$("iList").addEventListener("change", function (evento) {
  const marcador = evento.target.dataset.i;
  const seletor = evento.target.dataset.s;
  if (marcador !== undefined) {
    importacao.items[Number(marcador)].on = evento.target.checked;
  }
  if (seletor !== undefined) {
    importacao.items[Number(seletor)].acao = evento.target.value;
  }
  desenharPrevia();
});
$("iSaldo").onchange = desenharPrevia;

// ---------- confirmar ----------

$("iGo").onclick = function () {
  const conta = importacao.conta;
  const operacoes = [];        // cada operação recebe o lote e grava nele
  const agora = Date.now();
  const removidos = new Set(); // lançamentos que viram parte de uma transferência
  const novos = [];
  const puladosNovos = {};     // fixos com meses que não devem ser criados de novo

  importacao.items.filter(function (i) {
    return i.on;
  }).forEach(function (item, n) {
    const separador = item.acao.indexOf(":");
    const acao = item.acao.slice(0, separador);
    const valorDaAcao = item.acao.slice(separador + 1);

    if (acao === "cat") {
      // despesa ou receita
      const dados = { tipo: item.tipo, valor: item.valor, desc: item.desc, cat: valorDaAcao, data: item.data, conta: conta, ext: item.ext, criado: agora + n };
      novos.push(dados);
      operacoes.push(function (lote) {
        lote.set(refLancamento(), dados);
      });
    } else if (acao === "tr") {
      // transferência para (saída) ou de (entrada) outra conta
      const saida = item.tipo === "d";
      const dados = {
        tipo: "t",
        valor: item.valor,
        desc: item.desc,
        data: item.data,
        de: saida ? conta : valorDaAcao,
        para: saida ? valorDaAcao : conta,
        extDe: saida ? item.ext : null,
        extPara: saida ? null : item.ext,
        criado: agora + n
      };
      novos.push(dados);
      operacoes.push(function (lote) {
        lote.set(refLancamento(), dados);
      });
    } else if (acao === "pair") {
      // junta os dois lados numa transferência só
      const outro = estado.lancamentos.find(function (l) {
        return l.id === valorDaAcao;
      });
      if (!outro) {
        return;
      }
      const saida = item.tipo === "d";
      removidos.add(outro.id);
      const dados = {
        tipo: "t",
        valor: item.valor,
        desc: saida ? item.desc : outro.desc,
        data: outro.data < item.data ? outro.data : item.data,
        de: saida ? conta : outro.conta,
        para: saida ? outro.conta : conta,
        extDe: saida ? item.ext : (outro.ext || null),
        extPara: saida ? (outro.ext || null) : item.ext,
        criado: agora + n
      };
      novos.push(dados);
      // se o outro lado era um lançamento automático de fixo, anota o mês como "pulado"
      // (senão o fixo cria o lançamento de novo)
      const fixo = outro.rec && estado.recorrentes.find(function (r) {
        return r.id === outro.rec;
      });
      if (fixo) {
        const mesDoFixo = (outro.id.match(/_(\d{4}-\d\d)$/) || [])[1] || outro.data.slice(0, 7);
        puladosNovos[fixo.id] = puladosNovos[fixo.id] || new Set(fixo.pulados);
        puladosNovos[fixo.id].add(mesDoFixo);
      }
      operacoes.push(function (lote) {
        lote.delete(refLancamento(outro.id));
        lote.set(refLancamento(), dados);
      });
    } else if (acao === "half") {
      // completa a transferência que já existia com o código do extrato
      const transferencia = estado.lancamentos.find(function (l) {
        return l.id === valorDaAcao;
      });
      if (!transferencia) {
        return;
      }
      const campos = transferencia.para === conta && !transferencia.extPara ? { extPara: item.ext } : { extDe: item.ext };
      operacoes.push(function (lote) {
        lote.update(refLancamento(valorDaAcao), campos);
      });
    } else if (acao === "link") {
      operacoes.push(function (lote) {
        lote.update(refLancamento(valorDaAcao), { ext: item.ext });
      });
    }
  });

  for (const idDoFixo in puladosNovos) {
    const pulados = [...puladosNovos[idDoFixo]];
    operacoes.push(function (lote) {
      lote.update(refRecorrente(idDoFixo), { pulados: pulados });
    });
  }

  // ajustar o saldo da conta pelo saldo informado pelo banco
  const saldo = importacao.parsed.saldo;
  if (saldo && conta && $("iSaldo").checked && buscarConta(conta)) {
    const todos = estado.lancamentos.filter(function (l) {
      return !removidos.has(l.id);
    }).concat(novos);

    let movimentos = 0;
    for (const l of todos) {
      if (l.data > saldo.data) {
        continue;
      }
      if (l.tipo === "t") {
        if (l.para === conta) movimentos += l.valor;
        if (l.de === conta) movimentos -= l.valor;
      } else if (l.conta === conta) {
        movimentos += l.tipo === "r" ? l.valor : -l.valor;
      }
    }
    operacoes.push(function (lote) {
      lote.update(refConta(conta), { saldoInicial: arredondar(saldo.valor - movimentos) });
    });
  }

  // grava em lotes de 200
  for (let i = 0; i < operacoes.length; i += 200) {
    const lote = novoLote();
    for (const operacao of operacoes.slice(i, i + 200)) {
      operacao(lote);
    }
    enviarLote(lote);
  }

  $("iSheet").hidden = true;

  const importados = importacao.items.filter(function (i) {
    return i.on;
  }).length;
  const comoTransferencia = importacao.items.filter(function (i) {
    return i.on && /^(pair|tr|half):/.test(i.acao);
  }).length;
  aviso(importados + " lançamento(s) importado(s)" + (comoTransferencia ? `, ${comoTransferencia} como transferência` : "") + ".");

  // mostra o mês do lançamento mais recente importado
  if (novos.length) {
    const datas = novos.map(function (d) {
      return d.data;
    }).sort();
    const ultima = datas[datas.length - 1];
    estado.mesEscolhido = [Number(ultima.slice(0, 4)), Number(ultima.slice(5, 7)) - 1];
  }
};
