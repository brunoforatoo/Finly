// ==========================================================
// componentes.js
// Pedaços de HTML usados em mais de uma tela.
// ==========================================================

import { estado } from "./estado.js";
import { ICONES } from "./constantes.js";
import { escapar, dinheiro, formatarData } from "./util.js";
import { bancoDaConta, nomeDaConta, ondeFoiPago } from "./calculos.js";

// Desenho SVG de um ícone de caixinha
export function iconeSvg(nome) {
  const icone = ICONES[nome] || ICONES.cofre;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">${icone[1]}</svg>`;
}

// Quadradinho colorido com a sigla do banco (ou o ícone da caixinha)
export function iconeDaConta(conta) {
  if (conta && conta.tipo === "reserva") {
    const icone = ICONES[conta.icone] || ICONES.cofre;
    return `<span class="bk" style="background:${icone[0]}">${iconeSvg(conta.icone)}</span>`;
  }
  const banco = bancoDaConta(conta);
  const texto = conta && conta.tipo === "cartao" ? "▭" : banco.sigla;
  return `<span class="bk" style="background:${banco.cor}">${escapar(texto)}</span>`;
}

// Opções de um <select> com as contas.
// "escolhida" fica selecionada; "comSemConta" adiciona a opção "Sem conta" no final.
export function opcoesDeContas(escolhida, comSemConta = true) {
  let html = "";
  for (const conta of estado.contas) {
    const marcada = conta.id === escolhida ? " selected" : "";
    html += `<option value="${escapar(conta.id)}"${marcada}>${escapar(conta.nome)}</option>`;
  }
  if (comSemConta) {
    const marcada = !escolhida ? " selected" : "";
    html += `<option value=""${marcada}>Sem conta</option>`;
  }
  return html;
}

// Uma linha de lançamento (usada no Início e na fatura)
export function linhaDeLancamento(l) {
  if (l.tipo === "t") {
    return `<div class="tx" data-id="${escapar(l.id)}" style="cursor:pointer"><span class="ic t">⇄</span><div><b>${escapar(l.desc || "Transferência")}</b><small>${escapar(nomeDaConta(l.de))} → ${escapar(nomeDaConta(l.para))} · ${formatarData(l.data)}</small></div><span class="amt t">${escapar(dinheiro(l.valor))}</span></div>`;
  }

  const letra = (l.cat || "?").slice(0, 1);
  const onde = l.conta ? " · " + escapar(ondeFoiPago(l)) : "";
  const seloFixo = l.rec ? '<span class="rec">↻ fixo</span>' : "";
  const cor = l.tipo === "r" ? "pos" : "neg";
  const sinal = l.tipo === "r" ? "+" : "−";

  return `<div class="tx" data-id="${escapar(l.id)}" style="cursor:pointer"><span class="ic ${l.tipo}">${escapar(letra)}</span><div><b>${escapar(l.desc)}</b><small>${escapar(l.cat)}${onde} · ${formatarData(l.data)}${seloFixo}</small></div><span class="amt ${cor}">${sinal} ${escapar(dinheiro(l.valor))}</span></div>`;
}
