// ==========================================================
// telas/fixos.js
// Tela "Pagamentos > Fixos e assinaturas" e o gerador que cria
// os lançamentos automáticos todo mês.
// ==========================================================

import { estado } from "../estado.js";
import { MESES_CURTOS, SUGESTOES_DE_FIXOS } from "../constantes.js";
import {
  $, escapar, dinheiro, normalizar, formatarData, lerValor, diaValido, chaveDoMes, somarMeses,
  montarData, semCamposVazios, valorParaCampo, aviso, HOJE_TEXTO, MES_DE_HOJE
} from "../util.js";
import { buscarConta, categorias, contaEPagamento, ehGuardado, proximaData, ondeCaiOFixo } from "../calculos.js";
import { opcoesDeContas } from "../componentes.js";
import { refLancamento, refRecorrente, gravar, apagar, novoLote, enviarLote } from "../banco-de-dados.js";

// ---------- gerador automático ----------

// Cria os lançamentos dos fixos que já chegaram no dia e ainda não existem.
// O id é sempre "rec_{fixo}_{AAAA-MM}", então nunca duplica (nem com dois aparelhos abertos).
export function gerarLancamentosFixos() {
  if (!estado.usuario || !estado.lancamentosDoServidor || !estado.recorrentesProntos) {
    return;
  }

  const idsExistentes = new Set(estado.lancamentos.map(function (l) {
    return l.id;
  }));
  const novos = [];

  for (const fixo of estado.recorrentes) {
    if (!fixo.ativo) {
      continue;
    }
    // vai mês a mês desde o início do fixo, olhando no máximo os últimos 3 anos
    // (assim um fixo antigo continua sendo lançado todo mês)
    let ano = Number(fixo.inicio.slice(0, 4));
    let mes = Number(fixo.inicio.slice(5, 7)) - 1;
    const [anoLimite, mesLimite] = somarMeses(Number(MES_DE_HOJE.slice(0, 4)), Number(MES_DE_HOJE.slice(5, 7)) - 1, -35);
    if (chaveDoMes(ano, mes) < chaveDoMes(anoLimite, mesLimite)) {
      ano = anoLimite;
      mes = mesLimite;
    }

    for (let i = 0; i < 36; i++) {
      const chave = chaveDoMes(ano, mes);
      if (chave > MES_DE_HOJE || (fixo.fim && chave > fixo.fim)) {
        break;
      }
      const data = montarData(ano, mes, fixo.dia);
      const id = "rec_" + fixo.id + "_" + chave;

      const jaChegouODia = data <= HOJE_TEXTO;
      const jaExiste = idsExistentes.has(id) || estado.recorrentesGerados.has(id);
      const foiPulado = fixo.pulados.includes(chave); // o usuário excluiu esse mês

      if (jaChegouODia && !jaExiste && !foiPulado) {
        estado.recorrentesGerados.add(id);
        novos.push([id, semCamposVazios({
          tipo: fixo.tipo,
          valor: fixo.valor,
          desc: fixo.desc,
          cat: fixo.cat,
          data: data,
          criado: Date.now(),
          rec: fixo.id,
          ...contaEPagamento(fixo.conta, fixo.pag, fixo.tipo)
        })]);
      }
      [ano, mes] = somarMeses(ano, mes, 1);
    }
  }

  for (let i = 0; i < novos.length; i += 400) {
    const lote = novoLote();
    for (const [id, dados] of novos.slice(i, i + 400)) {
      lote.set(refLancamento(id), dados);
    }
    enviarLote(lote);
  }
}

// confere de novo a cada 30 minutos (para quem deixa o app aberto)
setInterval(gerarLancamentosFixos, 30 * 60e3);

// ---------- tela ----------

export function desenharFixos() {
  // ativos e ainda não encerrados
  const ativos = estado.recorrentes.filter(function (r) {
    return r.ativo && (!r.fim || r.fim >= MES_DE_HOJE);
  });
  const despesas = ativos.filter(function (r) {
    return r.tipo === "d";
  });
  const receitas = ativos.filter(function (r) {
    return r.tipo === "r";
  });

  let totalDespesas = 0;
  for (const r of despesas) {
    totalDespesas += r.valor;
  }
  let totalReceitas = 0;
  for (const r of receitas) {
    totalReceitas += r.valor;
  }

  $("xDesp").textContent = dinheiro(totalDespesas);
  if (despesas.length) {
    const plural = despesas.length > 1 ? "s" : "";
    $("xDespSub").textContent = `${despesas.length} item${plural} ativo${plural}`;
  } else {
    $("xDespSub").textContent = "Nenhuma ainda";
  }

  $("xRec").textContent = dinheiro(totalReceitas);
  $("xRecSub").textContent = receitas.length ? `${receitas.length} item${receitas.length > 1 ? "s" : ""}` : " ";

  // próximo lançamento
  const proximos = [];
  for (const r of ativos) {
    const data = proximaData(r);
    if (data) {
      proximos.push({ fixo: r, data: data });
    }
  }
  proximos.sort(function (a, b) {
    return a.data.localeCompare(b.data);
  });
  const proximo = proximos[0];
  $("xProx").textContent = proximo ? proximo.fixo.desc : "—";
  $("xProxSub").textContent = proximo ? `${formatarData(proximo.data)} · ${dinheiro(proximo.fixo.valor)}` : " ";

  // lista: ativos primeiro, depois por dia
  const ordenados = estado.recorrentes.slice().sort(function (a, b) {
    return b.ativo - a.ativo || a.dia - b.dia;
  });

  if (!ordenados.length) {
    $("xList").innerHTML = `<div class="empty">Nenhuma recorrência ainda. Cadastre assinaturas e contas fixas para elas entrarem sozinhas todo mês.</div>`;
  } else {
    let html = "";
    for (const r of ordenados) {
      const data = r.ativo ? proximaData(r) : null;
      let situacao;
      if (!r.ativo) {
        situacao = " · pausada";
      } else if (data) {
        situacao = " · próximo " + formatarData(data);
      } else {
        situacao = " · encerrada";
      }
      const ate = r.fim ? " · até " + MESES_CURTOS[Number(r.fim.slice(5)) - 1] + "/" + r.fim.slice(0, 4) : "";

      html += `<div class="xr ${r.ativo ? "" : "off"}" data-rec="${escapar(r.id)}"><span class="d"><b>${r.dia}</b><small>dia</small></span>
    <div class="w"><b>${escapar(r.desc)}</b><small>${escapar(r.cat)} · ${escapar(ondeCaiOFixo(r))}${situacao}${ate}</small></div>
    <b class="${r.tipo === "r" ? "pos" : "neg"}" style="white-space:nowrap">${r.tipo === "r" ? "+" : "−"} ${escapar(dinheiro(r.valor))}</b></div>`;
    }
    $("xList").innerHTML = html;
  }

  // ideias que ainda não foram cadastradas
  const nomes = estado.recorrentes.map(function (r) {
    return normalizar(r.desc);
  });
  let ideias = "";
  for (const [nome, , tipo] of SUGESTOES_DE_FIXOS) {
    if (!nomes.includes(normalizar(nome))) {
      ideias += `<button data-xq="${escapar(nome)}"><i style="background:${tipo === "r" ? "var(--pos)" : "#a3a3a3"}"></i>${escapar(nome)}</button>`;
    }
  }
  $("xQuick").innerHTML = ideias;
}

// ---------- janela "Nova recorrência / Editar recorrência" ----------

let tipoDoFixo = "d";
let pagamentoDoFixo = "credito";
let fixoEditado = null;
let confirmarExclusao = false;

function escolherTipoDoFixo(tipo, categoria) {
  tipoDoFixo = tipo;
  [...$("xTipo").children].forEach(function (b) {
    b.setAttribute("aria-pressed", b.dataset.t === tipo);
  });

  const lista = categorias(tipo).slice();
  if (categoria && !lista.includes(categoria)) {
    lista.push(categoria);
  }
  $("xCat").innerHTML = lista.map(function (c) {
    return `<option>${escapar(c)}</option>`;
  }).join("");
  if (categoria) {
    $("xCat").value = categoria;
  }
  mostrarOuEsconderPagamento();
}

function escolherPagamentoDoFixo(pagamento) {
  pagamentoDoFixo = pagamento;
  [...$("xPag").children].forEach(function (b) {
    b.setAttribute("aria-pressed", b.dataset.p === pagamento);
  });
}

// Crédito/Débito só aparece para despesa num cartão que tem débito
function mostrarOuEsconderPagamento() {
  const conta = buscarConta($("xConta").value);
  $("xPagW").hidden = !(tipoDoFixo === "d" && conta && conta.tipo === "cartao" && conta.debito);
}

// sugestao = [nome, categoria, tipo] das "Ideias para cadastrar"
export function abrirFixo(fixo, sugestao) {
  fixoEditado = fixo ? fixo.id : null;
  confirmarExclusao = false;
  $("xDel").textContent = "Excluir";
  $("xDel").hidden = !fixo;
  $("xmsg").textContent = "";
  $("xT").textContent = fixo ? "Editar recorrência" : "Nova recorrência";

  // conta padrão: um cartão, ou a primeira conta comum
  let contaPadrao;
  if (fixo) {
    contaPadrao = fixo.conta;
  } else {
    const cartao = estado.contas.find(function (c) {
      return c.tipo === "cartao";
    });
    const comum = estado.contas.find(function (c) {
      return !ehGuardado(c.tipo);
    });
    contaPadrao = (cartao && cartao.id) || (comum && comum.id) || "";
  }
  $("xConta").innerHTML = opcoesDeContas(contaPadrao);

  if (fixo) {
    escolherTipoDoFixo(fixo.tipo, fixo.cat);
  } else {
    escolherTipoDoFixo((sugestao && sugestao[2]) || "d", sugestao && sugestao[1]);
  }
  escolherPagamentoDoFixo((fixo && fixo.pag) || "credito");

  $("xDesc").value = fixo ? fixo.desc : ((sugestao && sugestao[0]) || "");
  $("xValor").value = fixo ? valorParaCampo(fixo.valor) : "";
  $("xDia").value = fixo ? fixo.dia : "";
  $("xIni").value = fixo ? fixo.inicio : MES_DE_HOJE;
  $("xFim").value = (fixo && fixo.fim) || "";
  $("xAtivo").checked = fixo ? fixo.ativo : true;

  mostrarOuEsconderPagamento();
  $("xSheet").hidden = false;
  setTimeout(function () {
    (sugestao || fixo ? $("xValor") : $("xDesc")).focus();
  }, 50);
}

$("xTipo").onclick = function (evento) {
  const botao = evento.target.closest("[data-t]");
  if (botao) {
    escolherTipoDoFixo(botao.dataset.t);
  }
};
$("xPag").onclick = function (evento) {
  const botao = evento.target.closest("[data-p]");
  if (botao) {
    escolherPagamentoDoFixo(botao.dataset.p);
  }
};
$("xConta").onchange = mostrarOuEsconderPagamento;
$("xAdd").onclick = function () {
  abrirFixo(null);
};
$("xCancel").onclick = function () {
  $("xSheet").hidden = true;
};

$("v-fixos").addEventListener("click", function (evento) {
  const ideia = evento.target.closest("[data-xq]");
  if (ideia) {
    const sugestao = SUGESTOES_DE_FIXOS.find(function (s) {
      return s[0] === ideia.dataset.xq;
    });
    abrirFixo(null, sugestao);
    return;
  }
  const linha = evento.target.closest("[data-rec]");
  if (linha) {
    abrirFixo(estado.recorrentes.find(function (r) {
      return r.id === linha.dataset.rec;
    }));
  }
});

$("xForm").addEventListener("submit", function (evento) {
  evento.preventDefault();

  const descricao = $("xDesc").value.trim();
  const valor = lerValor($("xValor").value);
  const dia = diaValido($("xDia").value);
  const inicio = $("xIni").value;
  const fim = $("xFim").value || null;

  if (!descricao) {
    $("xmsg").textContent = "Dê um nome.";
    return;
  }
  if (!valor) {
    $("xmsg").textContent = "Informe o valor.";
    return;
  }
  if (!dia) {
    $("xmsg").textContent = "Dia deve ser de 1 a 31.";
    return;
  }
  if (!inicio) {
    $("xmsg").textContent = "Informe o mês de início.";
    return;
  }
  if (fim && fim < inicio) {
    $("xmsg").textContent = "O fim não pode ser antes do início.";
    return;
  }

  const antigo = estado.recorrentes.find(function (r) {
    return r.id === fixoEditado;
  });
  const contaId = $("xConta").value;
  const conta = buscarConta(contaId);
  const usaPagamento = tipoDoFixo === "d" && conta && conta.tipo === "cartao" && conta.debito;

  gravar(refRecorrente(fixoEditado), {
    tipo: tipoDoFixo,
    valor: valor,
    desc: descricao,
    cat: $("xCat").value,
    conta: contaId,
    pag: usaPagamento ? pagamentoDoFixo : "",
    dia: dia,
    inicio: inicio,
    fim: fim,
    ativo: $("xAtivo").checked,
    pulados: (antigo && antigo.pulados) || [],
    criado: (antigo && antigo.criado) || Date.now()
  });

  $("xSheet").hidden = true;
  if (fixoEditado) {
    aviso("Recorrência atualizada. Vale a partir do próximo lançamento.");
  } else {
    aviso(`“${descricao}” vai entrar sozinho todo dia ${dia}.`);
  }
});

// Excluir a recorrência (os lançamentos que já foram criados continuam)
$("xDel").onclick = function () {
  if (!confirmarExclusao) {
    confirmarExclusao = true;
    $("xDel").textContent = "Excluir (lançamentos antigos ficam)";
    return;
  }
  apagar(refRecorrente(fixoEditado));
  $("xSheet").hidden = true;
};
