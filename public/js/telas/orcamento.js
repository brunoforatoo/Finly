// ==========================================================
// telas/orcamento.js
// Card "Limites de gasto por categoria", dentro de Relatórios.
// Mostra quanto já foi gasto no mês atual em cada categoria.
// ==========================================================

import { estado, redesenhar } from "../estado.js";
import { $, escapar, dinheiro, lerValor, valorParaCampo, MES_DE_HOJE } from "../util.js";
import { categorias } from "../calculos.js";
import { documentoDeConfig, gravarEmOrdem } from "../banco-de-dados.js";
import { despesasPorCategoria } from "./inicio.js";

export function desenharOrcamento() {
  const doMes = estado.lancamentos.filter(function (l) {
    return l.data.slice(0, 7) === MES_DE_HOJE;
  });
  const gastos = despesasPorCategoria(doMes);
  let totalDosLimites = 0;
  let gastoComLimite = 0;
  let html = "";

  for (const categoria of categorias("d")) {
    const gasto = gastos[categoria] || 0;
    const limite = estado.limites[categoria] || 0;
    const passou = limite && gasto > limite;

    if (limite) {
      totalDosLimites += limite;
      gastoComLimite += gasto;
    }

    let resumo;
    if (!limite) {
      resumo = `Gasto ${escapar(dinheiro(gasto))} · sem limite`;
    } else if (passou) {
      resumo = `<span class="neg">Excedeu ${escapar(dinheiro(gasto - limite))}</span>`;
    } else {
      resumo = `Gasto ${escapar(dinheiro(gasto))} · resta ${escapar(dinheiro(limite - gasto))}`;
    }

    const valorDoCampo = limite ? escapar(valorParaCampo(limite)) : "";
    const largura = limite ? Math.min(100, gasto / limite * 100).toFixed(1) : 0;

    html += `<div class="orc"><div><b style="font-weight:600">${escapar(categoria)}</b><small>${resumo}</small></div><input data-lim="${escapar(categoria)}" inputmode="decimal" placeholder="Sem limite" value="${valorDoCampo}" aria-label="Limite ${escapar(categoria)}"><div class="bar"><i class="${passou ? "over" : ""}" style="width:${largura}%"></i></div></div>`;
  }
  $("orcList").innerHTML = html;

  if (totalDosLimites) {
    const sobra = totalDosLimites - gastoComLimite;
    $("orcSub").innerHTML = `Limites somam ${escapar(dinheiro(totalDosLimites))} · gasto ${escapar(dinheiro(gastoComLimite))} · <span class="${sobra < 0 ? "neg" : ""}">${sobra < 0 ? "passou " + escapar(dinheiro(-sobra)) : "resta " + escapar(dinheiro(sobra))}</span> neste mês`;
  } else {
    $("orcSub").textContent = "Digite um valor para definir o limite do mês. Os gastos são do mês atual.";
  }
}

// Quando o usuário digita um limite e sai do campo
$("orcList").addEventListener("change", function (evento) {
  const categoria = evento.target.dataset.lim;
  if (!categoria || !estado.usuario) {
    return;
  }
  const valor = lerValor(evento.target.value);
  const novosLimites = { ...estado.limites };
  if (valor) {
    novosLimites[categoria] = valor;
  } else {
    delete novosLimites[categoria];
  }
  estado.limites = novosLimites;
  redesenhar();
  gravarEmOrdem(documentoDeConfig("orcamento"), { limites: novosLimites });
});
