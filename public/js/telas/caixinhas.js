// ==========================================================
// telas/caixinhas.js
// Tela "Patrimônio > Caixinhas": dinheiro guardado, metas,
// rendimento e a reserva de emergência.
// ==========================================================

import { estado } from "../estado.js";
import { ICONES, SUGESTOES_DE_CAIXINHA, MESES_CURTOS } from "../constantes.js";
import {
  $, escapar, dinheiro, arredondar, normalizar, lerNumero, lerValor, chaveDoMes, mesesEntre,
  dataParaTexto, valorParaCampo, aviso, HOJE, HOJE_TEXTO, MES_DE_HOJE
} from "../util.js";
import { buscarConta, nomeDaConta, saldoDaConta, mediaDeDespesas, aporteMensal } from "../calculos.js";
import { iconeDaConta, iconeSvg } from "../componentes.js";
import { marcasDoEixo, linhasDeFundo } from "../graficos.js";
import { refConta, refLancamento, novoIdDeConta, gravar, apagar } from "../banco-de-dados.js";

// "2027-06" -> "jun/2027"
function mesEAno(chave) {
  return MESES_CURTOS[Number(chave.slice(5, 7)) - 1] + "/" + chave.slice(0, 4);
}

function caixinhas() {
  return estado.contas.filter(function (c) {
    return c.tipo === "reserva";
  });
}

export function desenharCaixinhas() {
  const lista = caixinhas();
  const ids = lista.map(function (c) {
    return c.id;
  });

  // --- total guardado ---
  let total = 0;
  for (const c of lista) {
    total += saldoDaConta(c.id, HOJE_TEXTO);
  }
  $("gTot").textContent = dinheiro(arredondar(total));
  if (lista.length) {
    $("gTotSub").textContent = `Em ${lista.length} caixinha${lista.length > 1 ? "s" : ""}`;
  } else {
    $("gTotSub").textContent = "Crie sua primeira caixinha abaixo";
  }

  // --- rendimento (receitas lançadas dentro das caixinhas) ---
  const inicio12Meses = new Date(HOJE.getFullYear(), HOJE.getMonth() - 11, 1);
  const chave12Meses = chaveDoMes(inicio12Meses.getFullYear(), inicio12Meses.getMonth());
  const rendimentos = estado.lancamentos.filter(function (l) {
    return l.tipo === "r" && ids.includes(l.conta);
  });

  let rendimentoDoMes = 0;
  let rendimento12Meses = 0;
  for (const l of rendimentos) {
    if (l.data.slice(0, 7) === MES_DE_HOJE) {
      rendimentoDoMes += l.valor;
    }
    if (l.data.slice(0, 7) >= chave12Meses) {
      rendimento12Meses += l.valor;
    }
  }
  $("gRend").textContent = dinheiro(rendimentoDoMes);
  $("gRend12").textContent = rendimento12Meses ? dinheiro(rendimento12Meses) + " nos últimos 12 meses" : "Use “Rendimento” para atualizar o valor";

  // --- reserva de emergência: quantos meses de despesas ela cobre ---
  const reservas = lista.filter(function (c) {
    return c.emerg;
  });
  let totalReserva = 0;
  for (const c of reservas) {
    totalReserva += saldoDaConta(c.id, HOJE_TEXTO);
  }
  const media = mediaDeDespesas();

  if (!reservas.length) {
    $("gCob").textContent = "—";
    $("gCobSub").textContent = "Marque uma caixinha como reserva de emergência";
  } else if (media > 0) {
    const meses = totalReserva / media;
    $("gCob").textContent = meses.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " meses";
    let cor = "";
    if (meses >= 6) {
      cor = "pos";
    } else if (meses < 3) {
      cor = "neg";
    }
    $("gCob").className = "v " + cor;
    $("gCobSub").textContent = `das suas despesas (média ${dinheiro(media)}/mês). O ideal é 6 ou mais.`;
  } else {
    $("gCob").textContent = dinheiro(totalReserva);
    $("gCob").className = "v";
    $("gCobSub").textContent = "Lance despesas para calcular quantos meses ela cobre";
  }

  // --- um cartão para cada caixinha ---
  let html = "";
  for (const c of lista) {
    html += cartaoDaCaixinha(c, media);
  }
  html += `<button class="addacct" id="addCx">+ Nova caixinha</button>`;
  $("caixas").innerHTML = html;

  // --- sugestões de caixinhas ---
  const nomes = lista.map(function (c) {
    return normalizar(c.nome);
  });
  const sugestoes = SUGESTOES_DE_CAIXINHA.filter(function (s) {
    return !nomes.includes(normalizar(s[0]));
  });
  $("gQuickCard").hidden = !sugestoes.length || lista.length >= 4;
  let botoes = "";
  for (const [nome, icone] of sugestoes) {
    botoes += `<button data-cxquick="${escapar(nome)}"><i style="background:${ICONES[icone][0]}"></i>${escapar(nome)}</button>`;
  }
  $("gQuick").innerHTML = botoes;

  $("gChartCard").hidden = !lista.length;
}

// Cartão de uma caixinha com meta, progresso e previsão
function cartaoDaCaixinha(c, media) {
  const saldo = saldoDaConta(c.id, HOJE_TEXTO);
  const icone = ICONES[c.icone] || ICONES.cofre;
  const meta = c.meta;
  const falta = meta ? arredondar(meta - saldo) : 0;
  const porcentagem = meta ? Math.max(0, Math.min(100, saldo / meta * 100)) : 0;
  const ritmo = aporteMensal(c.id);
  const linhas = [];

  if (meta) {
    if (falta > 0) {
      linhas.push(`<div class="line">Faltam <b>${escapar(dinheiro(falta))}</b></div>`);
    } else {
      linhas.push(`<div class="line pos"><b>Meta atingida!</b></div>`);
    }
  }

  // quanto guardar por mês para chegar na meta até o prazo
  if (meta && c.prazo && falta > 0) {
    const mesesAteOPrazo = mesesEntre(MES_DE_HOJE, c.prazo);
    if (mesesAteOPrazo > 0) {
      linhas.push(`<div class="line">Guardar <b>${escapar(dinheiro(falta / mesesAteOPrazo))}/mês</b> até ${mesEAno(c.prazo)}</div>`);
    } else {
      linhas.push(`<div class="line neg">Prazo (${mesEAno(c.prazo)}) já passou</div>`);
    }
  }

  // previsão pelo ritmo dos últimos 3 meses
  if (meta && falta > 0) {
    if (ritmo > 0) {
      const meses = Math.ceil(falta / ritmo);
      linhas.push(`<div class="line m">No ritmo atual (${escapar(dinheiro(ritmo))}/mês), chega lá em ~${meses} ${meses === 1 ? "mês" : "meses"}</div>`);
    } else {
      linhas.push(`<div class="line m">Sem aportes nos últimos 3 meses</div>`);
    }
  } else if (!meta) {
    const texto = ritmo > 0 ? "Você guarda em média " + escapar(dinheiro(ritmo)) + "/mês aqui" : "Defina uma meta para acompanhar o progresso";
    linhas.push(`<div class="line m">${texto}</div>`);
  }

  if (c.emerg && media > 0) {
    linhas.push(`<span class="emb">Cobre ${(saldo / media).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} meses de despesas</span>`);
  }

  const origem = c.origem ? "No " + escapar(nomeDaConta(c.origem)) : "Caixinha";
  const emergencia = c.emerg ? " · Emergência" : "";
  const progresso = meta
    ? `<div class="goal">de ${escapar(dinheiro(meta))} · ${Math.floor(porcentagem)}%</div><div class="bar"><i style="width:${porcentagem.toFixed(1)}%"></i></div>`
    : "";

  return `<div class="card acct cx" style="--cx:${icone[0]}"><div class="band" style="background:${icone[0]}"></div><div class="in">
      <div class="hd">${iconeDaConta(c)}<div><b>${escapar(c.nome)}</b><small>${origem}${emergencia}</small></div><button class="ed" data-cxedit="${escapar(c.id)}" aria-label="Editar">Editar</button></div>
      <div class="sal">${escapar(dinheiro(saldo))}</div>${progresso}${linhas.join("")}</div>
      <div class="ft"><button class="btn ghost" data-cxm="g:${escapar(c.id)}">Guardar</button><button class="btn ghost" data-cxm="s:${escapar(c.id)}">Resgatar</button><button class="btn ghost" data-cxm="y:${escapar(c.id)}">Rendimento</button></div></div>`;
}

// Gráfico: total nas caixinhas no fim de cada um dos últimos 12 meses
export function desenharGraficoDasCaixinhas() {
  const caixa = $("fig3");
  const svg = $("svg3");
  const largura = caixa.clientWidth;
  const altura = caixa.clientHeight;
  if (!largura) {
    return;
  }

  const lista = caixinhas();
  const pontos = [];
  for (let i = 11; i >= 0; i--) {
    const fimDoMes = new Date(HOJE.getFullYear(), HOJE.getMonth() - i + 1, 0);
    const ate = i ? dataParaTexto(fimDoMes) : HOJE_TEXTO;
    let total = 0;
    for (const c of lista) {
      total += saldoDaConta(c.id, ate);
    }
    pontos.push({ nome: MESES_CURTOS[fimDoMes.getMonth()], valor: total });
  }

  const maior = Math.max(100, ...pontos.map(function (p) {
    return p.valor;
  }));
  const marcas = marcasDoEixo(0, maior, 4);
  const topo = marcas[marcas.length - 1];

  const margem = { l: 46, r: 16, t: 16, b: 26 };
  const larguraUtil = largura - margem.l - margem.r;
  const alturaUtil = altura - margem.t - margem.b;
  const posX = function (i) {
    return margem.l + i / 11 * larguraUtil;
  };
  const posY = function (valor) {
    return margem.t + (topo - valor) / topo * alturaUtil;
  };

  let desenho = linhasDeFundo(marcas, margem, largura, posY, false);
  pontos.forEach(function (p, i) {
    if (largura >= 480 || i % 2 === 1) {
      desenho += `<text x="${posX(i)}" y="${altura - 6}" text-anchor="middle">${p.nome}</text>`;
    }
  });

  let linha = "";
  pontos.forEach(function (p, i) {
    linha += (i ? "L" : "M") + posX(i) + "," + posY(p.valor);
  });
  const ultimo = pontos[11];

  const crescimento = pontos[11].valor - pontos[0].valor;
  $("g3t").textContent = crescimento > 0 ? "Seu guardado cresceu " + dinheiro(crescimento) + " em 12 meses" : "Evolução do guardado";

  svg.innerHTML = `<defs><linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05804f" stop-opacity=".25"/><stop offset="1" stop-color="#05804f" stop-opacity="0"/></linearGradient></defs>` + desenho +
    `<path d="${linha}L${posX(11)},${posY(0)}L${posX(0)},${posY(0)}Z" fill="url(#gg)"/>` +
    `<path d="${linha}" fill="none" stroke="var(--pos)" stroke-width="2.4" stroke-linejoin="round"/>` +
    `<circle cx="${posX(11)}" cy="${posY(ultimo.valor)}" r="4.5" fill="var(--pos)" stroke="var(--card)" stroke-width="2"/>` +
    `<text x="${posX(11) - 10}" y="${Math.max(margem.t + 12, posY(ultimo.valor) - 10)}" text-anchor="end" style="fill:var(--ink);font-weight:600;font-size:13px">${escapar(dinheiro(ultimo.valor))}</text>`;
}

// ---------- cliques na tela ----------

$("v-guardado").addEventListener("click", function (evento) {
  const sugestao = evento.target.closest("[data-cxquick]");
  if (sugestao) {
    const dados = SUGESTOES_DE_CAIXINHA.find(function (s) {
      return s[0] === sugestao.dataset.cxquick;
    });
    abrirCaixinha(null, dados);
    return;
  }

  const editar = evento.target.closest("[data-cxedit]");
  if (editar) {
    abrirCaixinha(buscarConta(editar.dataset.cxedit));
    return;
  }

  const movimento = evento.target.closest("[data-cxm]");
  if (movimento) {
    const [modo, id] = movimento.dataset.cxm.split(":");
    abrirMovimento(modo, id);
    return;
  }

  if (evento.target.closest("#addCx")) {
    abrirCaixinha(null);
  }
});

// ---------- janela "Nova caixinha / Editar caixinha" ----------

let caixinhaEditada = null;
let confirmarExclusao = false;
let iconeEscolhido = "escudo";

// sugestao = [nome, ícone, é emergência?] quando vem das "Ideias de caixinhas"
function abrirCaixinha(caixinha, sugestao) {
  caixinhaEditada = caixinha ? caixinha.id : null;
  confirmarExclusao = false;
  $("rDel").textContent = "Excluir";
  $("rmsg").textContent = "";
  $("rT").textContent = caixinha ? "Editar caixinha" : "Nova caixinha";
  $("rDel").hidden = !caixinha;

  iconeEscolhido = (caixinha && caixinha.icone) || (sugestao && sugestao[1]) || "cofre";
  let icones = "";
  for (const [nome, [cor]] of Object.entries(ICONES)) {
    icones += `<button type="button" data-ico="${nome}" style="background:${cor}" aria-pressed="${nome === iconeEscolhido}" aria-label="${nome}">${iconeSvg(nome)}</button>`;
  }
  $("rIco").innerHTML = icones;

  $("rNome").value = (caixinha && caixinha.nome) || (sugestao && sugestao[0]) || "";
  $("rMeta").value = caixinha && caixinha.meta ? valorParaCampo(caixinha.meta) : "";
  $("rPrazo").value = (caixinha && caixinha.prazo) || "";

  // em qual banco o dinheiro fica (não pode ser cartão nem outra caixinha)
  const bancos = estado.contas.filter(function (c) {
    return c.tipo !== "reserva" && c.tipo !== "cartao";
  });
  let padrao = caixinha && caixinha.origem;
  if (!padrao) {
    const nubank = bancos.find(function (c) {
      return c.banco === "nubank";
    }) || bancos[0];
    padrao = (nubank && nubank.id) || "";
  }
  let opcoes = "";
  for (const c of bancos) {
    opcoes += `<option value="${escapar(c.id)}">${escapar(c.nome)}</option>`;
  }
  opcoes += `<option value="">Outro lugar</option>`;
  $("rOrigem").innerHTML = opcoes;
  $("rOrigem").value = padrao;

  $("rSaldo").value = caixinha ? valorParaCampo(saldoDaConta(caixinha.id, HOJE_TEXTO)) : "";
  $("rEmerg").checked = caixinha ? caixinha.emerg : Boolean(sugestao && sugestao[2]);

  $("rSheet").hidden = false;
  setTimeout(function () {
    (caixinha ? $("rMeta") : $("rNome")).focus();
  }, 50);
}

$("rIco").onclick = function (evento) {
  const botao = evento.target.closest("[data-ico]");
  if (!botao) {
    return;
  }
  iconeEscolhido = botao.dataset.ico;
  [...$("rIco").children].forEach(function (b) {
    b.setAttribute("aria-pressed", b === botao);
  });
};

$("rCancel").onclick = function () {
  $("rSheet").hidden = true;
};

$("rForm").addEventListener("submit", function (evento) {
  evento.preventDefault();

  const nome = $("rNome").value.trim();
  if (!nome) {
    $("rmsg").textContent = "Dê um nome.";
    return;
  }

  const meta = $("rMeta").value.trim() ? lerValor($("rMeta").value) : null;
  if ($("rMeta").value.trim() && !meta) {
    $("rmsg").textContent = "Meta inválida.";
    return;
  }

  const valorAtual = $("rSaldo").value.trim() ? lerNumero($("rSaldo").value) : 0;
  if (!isFinite(valorAtual)) {
    $("rmsg").textContent = "Valor guardado inválido.";
    return;
  }

  const id = caixinhaEditada || novoIdDeConta();
  const antiga = buscarConta(id);
  const movimentos = saldoDaConta(id, HOJE_TEXTO) - (antiga ? antiga.saldoInicial : 0);
  const banco = buscarConta($("rOrigem").value);

  gravar(refConta(id), {
    nome: nome,
    tipo: "reserva",
    banco: (banco && banco.banco) || "outro",
    origem: $("rOrigem").value || "",
    icone: iconeEscolhido,
    meta: meta || null,
    prazo: $("rPrazo").value || null,
    emerg: $("rEmerg").checked,
    saldoInicial: arredondar(valorAtual - movimentos),
    criado: (antiga && antiga.criado) || Date.now()
  });
  $("rSheet").hidden = true;
});

$("rDel").onclick = function () {
  const usados = estado.lancamentos.filter(function (l) {
    return l.conta === caixinhaEditada || l.de === caixinhaEditada || l.para === caixinhaEditada;
  }).length;
  if (usados) {
    $("rmsg").textContent = `Esta caixinha tem ${usados} movimentação(ões). Resgate tudo e exclua as movimentações antes.`;
    return;
  }
  if (!confirmarExclusao) {
    confirmarExclusao = true;
    $("rDel").textContent = "Confirmar exclusão";
    return;
  }
  apagar(refConta(caixinhaEditada));
  $("rSheet").hidden = true;
};

// ---------- janela "Guardar / Resgatar / Rendimento" ----------

let modoDoMovimento = "g"; // g = guardar, s = resgatar, y = rendimento
let caixinhaDoMovimento = null;

const TITULOS_DO_MOVIMENTO = { g: "Guardar em ", s: "Resgatar de ", y: "Rendimento de " };
const BOTOES_DO_MOVIMENTO = { g: "Guardar", s: "Resgatar", y: "Atualizar" };

function escolherModo(modo) {
  modoDoMovimento = modo;
  [...$("mModo").children].forEach(function (b) {
    b.setAttribute("aria-pressed", b.dataset.m === modo);
  });

  const caixinha = buscarConta(caixinhaDoMovimento);
  const saldo = caixinha ? saldoDaConta(caixinha.id, HOJE_TEXTO) : 0;

  $("mT").textContent = TITULOS_DO_MOVIMENTO[modo] + ((caixinha && caixinha.nome) || "");
  $("mValLbl").textContent = modo === "y" ? "Valor atual na caixinha" : "Valor";

  if (modo === "y") {
    $("mHelp").textContent = `Veja no app do banco quanto tem hoje nesta caixinha. Hoje o Finly mostra ${dinheiro(saldo)}; a diferença entra como rendimento.`;
  } else if (modo === "s") {
    $("mHelp").textContent = `Disponível na caixinha: ${dinheiro(saldo)}.`;
  } else {
    $("mHelp").textContent = "Sai da conta escolhida e entra na caixinha. Não conta como despesa.";
  }

  $("mContaW").hidden = modo === "y";
  $("mContaW").firstChild.textContent = modo === "s" ? "Voltar para" : "Sair de";
  $("mGo").textContent = BOTOES_DO_MOVIMENTO[modo];

  if (modo === "y") {
    $("mValor").value = valorParaCampo(saldo);
  } else if (!$("mValor").dataset.typed) {
    $("mValor").value = "";
  }
}

function abrirMovimento(modo, id) {
  caixinhaDoMovimento = id;
  const caixinha = buscarConta(id);
  const contas = estado.contas.filter(function (c) {
    return c.tipo !== "reserva" && c.tipo !== "cartao";
  });

  let opcoes = "";
  for (const c of contas) {
    opcoes += `<option value="${escapar(c.id)}">${escapar(c.nome)}</option>`;
  }
  $("mConta").innerHTML = opcoes;

  const origemExiste = caixinha && caixinha.origem && contas.some(function (c) {
    return c.id === caixinha.origem;
  });
  if (origemExiste) {
    $("mConta").value = caixinha.origem;
  }

  $("mData").value = HOJE_TEXTO;
  $("mmsg").textContent = "";
  $("mValor").dataset.typed = "";
  $("mValor").value = "";

  escolherModo(modo);
  $("mSheet").hidden = false;
  setTimeout(function () {
    $("mValor").focus();
  }, 50);
}

// lembra se o usuário já digitou algo (para não apagar ao trocar de modo)
$("mValor").oninput = function () {
  $("mValor").dataset.typed = "1";
};

$("mModo").onclick = function (evento) {
  const botao = evento.target.closest("[data-m]");
  if (botao) {
    escolherModo(botao.dataset.m);
  }
};

$("mCancel").onclick = function () {
  $("mSheet").hidden = true;
};

$("mForm").addEventListener("submit", function (evento) {
  evento.preventDefault();

  const caixinha = buscarConta(caixinhaDoMovimento);
  if (!caixinha) {
    return;
  }
  const data = $("mData").value || HOJE_TEXTO;
  const agora = Date.now();

  if (modoDoMovimento === "y") {
    // rendimento: a diferença entre o valor do banco e o do Finly
    const valorNoBanco = lerNumero($("mValor").value);
    if (!isFinite(valorNoBanco)) {
      $("mmsg").textContent = "Valor inválido.";
      return;
    }
    const diferenca = arredondar(valorNoBanco - saldoDaConta(caixinha.id, data));
    if (!diferenca) {
      $("mmsg").textContent = "O valor é igual ao atual.";
      return;
    }

    if (diferenca > 0) {
      gravar(refLancamento(), { tipo: "r", valor: diferenca, desc: "Rendimento: " + caixinha.nome, cat: "Investimentos", conta: caixinha.id, data: data, criado: agora });
      aviso("Rendimento de " + dinheiro(diferenca) + " registrado.");
    } else {
      gravar(refLancamento(), { tipo: "d", valor: -diferenca, desc: "Ajuste: " + caixinha.nome, cat: "Outros", conta: caixinha.id, data: data, criado: agora });
      aviso("Ajuste de " + dinheiro(diferenca) + " registrado.");
    }
  } else {
    // guardar ou resgatar: transferência entre a conta e a caixinha
    const valor = lerValor($("mValor").value);
    if (!valor) {
      $("mmsg").textContent = "Informe um valor.";
      return;
    }
    const conta = $("mConta").value;
    if (!conta) {
      $("mmsg").textContent = "Cadastre uma conta em Contas primeiro.";
      return;
    }
    if (modoDoMovimento === "s" && valor > saldoDaConta(caixinha.id, data) + 0.001) {
      $("mmsg").textContent = "Valor maior que o guardado na caixinha.";
      return;
    }

    const guardando = modoDoMovimento === "g";
    gravar(refLancamento(), {
      tipo: "t",
      valor: valor,
      desc: (guardando ? "Guardado: " : "Resgate: ") + caixinha.nome,
      de: guardando ? conta : caixinha.id,
      para: guardando ? caixinha.id : conta,
      data: data,
      extDe: null,
      extPara: null,
      criado: agora
    });
    aviso((guardando ? "Guardado " : "Resgatado ") + dinheiro(valor) + (guardando ? " em " : " de ") + caixinha.nome + ".");
  }

  $("mSheet").hidden = true;
});
