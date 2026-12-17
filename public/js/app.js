// ==========================================================
// app.js
// Arquivo principal: junta as telas, controla a navegação
// e liga o app ao Firebase depois do login.
// ==========================================================

import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { auth, configuracaoOk } from "./firebase.js";
import { estado, registrarAcoes } from "./estado.js";
import { SECOES, TELAS, TELAS_ANTIGAS, BANCOS, TIPOS_DE_CONTA, ICONES } from "./constantes.js";
import { $, diaValido, mostrarStatus, dataParaTexto, HOJE_TEXTO, MES_DE_HOJE } from "./util.js";
import { pastaLancamentos, pastaContas, pastaRecorrentes, pastaFundos, documentoDeConfig } from "./banco-de-dados.js";

import { desenharInicio, desenharGraficoDoMes, desenharGraficoSeisMeses } from "./telas/inicio.js";
import { desenharRelatorios, desenharGraficosDosRelatorios } from "./telas/relatorios.js";
import { desenharContas } from "./telas/contas.js";
import { desenharCaixinhas, desenharGraficoDasCaixinhas } from "./telas/caixinhas.js";
import { desenharFundos, desenharGraficoDeDividendos, atualizarCotacoes } from "./telas/fundos.js";
import { desenharFaturas } from "./telas/faturas.js";
import { desenharFixos, gerarLancamentosFixos } from "./telas/fixos.js";
import { desenharCategorias } from "./telas/configuracoes.js";
import { esquecerLancamentoAberto } from "./lancamento.js";
import "./importar.js";
import "./telas/nova-fatura.js";
import "./pwa.js";
import { iniciarLogin, precisaConfirmarEmail, mostrarConfirmacaoDeEmail, voltarParaEntrar } from "./login.js";
import { atualizarSecaoDeSenha } from "./telas/configuracoes.js";
import { salvarPerfil } from "./banco-de-dados.js";

// ---------- desenhar todas as telas ----------

function desenharTudo() {
  desenharInicio();
  desenharRelatorios();
  desenharContas();
  desenharCaixinhas();
  desenharFundos();
  desenharFaturas();
  desenharFixos();
  desenharCategorias();
  desenharGraficoDasCaixinhas();
  desenharGraficoDeDividendos();
}

// Os gráficos se redesenham quando o tamanho da tela muda
const observador = new ResizeObserver(function () {
  desenharGraficoDoMes();
  desenharGraficoSeisMeses();
  desenharGraficoDasCaixinhas();
  desenharGraficoDeDividendos();
  desenharGraficosDosRelatorios();
});
observador.observe($("fig1"));
observador.observe($("fig2"));
observador.observe($("fig3"));
observador.observe($("fig4"));
observador.observe($("fig5"));
observador.observe($("fig6"));

// ---------- navegação ----------

// Em qual seção do menu fica cada tela
function secaoDaTela(tela) {
  for (const secao in SECOES) {
    const temATela = SECOES[secao].telas.some(function (t) {
      return t[0] === tela;
    });
    if (temATela) {
      return secao;
    }
  }
  return "inicio";
}

function irParaTela(tela) {
  if (TELAS_ANTIGAS[tela]) {
    tela = TELAS_ANTIGAS[tela];
  }
  if (!TELAS.includes(tela)) {
    tela = "geral";
  }

  estado.telaAtual = tela;

  // mostra só a tela escolhida
  for (const t of TELAS) {
    $("v-" + t).hidden = t !== tela;
  }

  // título e abas da seção
  const secao = secaoDaTela(tela);
  estado.ultimaTelaDaSecao[secao] = tela;
  $("vtitle").textContent = SECOES[secao].titulo;

  const abas = SECOES[secao].telas;
  $("subnav").hidden = abas.length < 2;
  if (abas.length < 2) {
    $("subnav").innerHTML = "";
  } else {
    $("subnav").innerHTML = abas.map(function ([codigo, nome]) {
      return `<button data-v="${codigo}">${nome}</button>`;
    }).join("");
  }

  // marca o botão ativo no menu, na barra de baixo e nas abas
  document.querySelectorAll("[data-v]").forEach(function (botao) {
    if (botao.dataset.v === tela) {
      botao.setAttribute("aria-current", "page");
    } else {
      botao.removeAttribute("aria-current");
    }
  });
  document.querySelectorAll("[data-g]").forEach(function (botao) {
    if (botao.dataset.g === secao) {
      botao.setAttribute("aria-current", "page");
    } else {
      botao.removeAttribute("aria-current");
    }
  });

  // o seletor de mês só aparece onde faz sentido
  const usaMes = tela === "geral";
  $("prev").parentElement.style.display = usaMes ? "" : "none";

  try {
    history.replaceState(null, "", "#" + tela);
  } catch (erro) {
    // alguns navegadores bloqueiam; não faz diferença
  }
  desenharTudo();
}

registrarAcoes(desenharTudo, irParaTela);

// Cliques no menu, na barra de baixo, nas abas e em links internos
document.addEventListener("click", function (evento) {
  const botao = evento.target.closest("[data-v],[data-go],[data-g]");
  if (!botao || botao.closest(".sheet")) {
    return;
  }
  if (botao.dataset.g) {
    // seção: volta para a última aba aberta nela
    const secao = botao.dataset.g;
    irParaTela(estado.ultimaTelaDaSecao[secao] || SECOES[secao].telas[0][0]);
  } else {
    irParaTela(botao.dataset.v || botao.dataset.go);
  }
  scrollTo(0, 0);
});

addEventListener("hashchange", function () {
  irParaTela(location.hash.slice(1));
});

// Seletor de mês
$("prev").onclick = function () {
  const [ano, mes] = estado.mesEscolhido;
  estado.mesEscolhido = mes ? [ano, mes - 1] : [ano - 1, 11];
  desenharTudo();
};
$("next").onclick = function () {
  const [ano, mes] = estado.mesEscolhido;
  estado.mesEscolhido = mes < 11 ? [ano, mes + 1] : [ano + 1, 0];
  desenharTudo();
};

// Fechar janelas clicando fora delas ou com Esc
document.querySelectorAll(".sheet").forEach(function (janela) {
  janela.addEventListener("click", function (evento) {
    if (evento.target === janela) {
      janela.hidden = true;
      esquecerLancamentoAberto();
    }
  });
});
addEventListener("keydown", function (evento) {
  if (evento.key === "Escape") {
    document.querySelectorAll(".sheet").forEach(function (janela) {
      janela.hidden = true;
    });
  }
});

irParaTela(location.hash.slice(1) || "geral");

// O app guarda a data de "hoje" ao abrir. Se ele ficar aberto de um dia para o outro
// (comum no celular), recarrega para os fixos do dia novo entrarem e as datas ficarem certas.
// Só recarrega quando nenhuma janela está aberta, para não perder o que está sendo digitado.
function conferirSeODiaMudou() {
  if (dataParaTexto(new Date()) === HOJE_TEXTO) {
    return;
  }
  const janelaAberta = [...document.querySelectorAll(".sheet")].some(function (janela) {
    return !janela.hidden;
  });
  if (!janelaAberta) {
    location.reload();
  }
}
setInterval(conferirSeODiaMudou, 60e3);
addEventListener("visibilitychange", function () {
  if (!document.hidden) {
    conferirSeODiaMudou();
  }
});

// ---------- Firebase ----------

if (!configuracaoOk) {
  $("login").hidden = false;
  $("lsub").textContent = "Falta configurar: cole os dados do seu projeto Firebase no arquivo config.js e publique de novo.";
  $("gLogin").disabled = true;
  throw new Error("config.js sem configuração");
}

iniciarLogin();

// ---------- leitura dos dados do banco ----------
// Os dados chegam como "documentos". Aqui cada um é convertido num objeto
// com todos os campos certinhos (e valores padrão quando faltar algo).

const MES_VALIDO = /^\d{4}-\d\d$/;
const DATA_VALIDA = /^\d{4}-\d\d-\d\d$/;

function lerLancamento(documento) {
  const d = documento.data();
  let pagamento = "";
  if (d.pag === "debito" || d.pag === "credito") {
    pagamento = d.pag;
  }
  let parcela = null;
  if (d.parc && typeof d.parc === "object") {
    parcela = { id: String(d.parc.id ?? ""), n: Number(d.parc.n) || 0, de: Number(d.parc.de) || 0 };
  }
  return {
    id: documento.id,
    tipo: ["r", "d", "t"].includes(d.tipo) ? d.tipo : "d",
    valor: Number(d.valor) || 0,
    desc: String(d.desc ?? ""),
    cat: String(d.cat ?? "Outros"),
    data: DATA_VALIDA.test(d.data) ? d.data : HOJE_TEXTO,
    conta: String(d.conta ?? ""),
    de: String(d.de ?? ""),
    para: String(d.para ?? ""),
    ext: d.ext || null,
    extDe: d.extDe || null,
    extPara: d.extPara || null,
    cartao: String(d.cartao ?? ""),
    pag: pagamento,
    rec: String(d.rec ?? ""),
    fatura: MES_VALIDO.test(d.fatura || "") ? d.fatura : "",
    parc: parcela,
    criado: Number(d.criado) || 0
  };
}

function lerRecorrente(documento) {
  const d = documento.data();
  let pagamento = "";
  if (d.pag === "debito" || d.pag === "credito") {
    pagamento = d.pag;
  }
  return {
    id: documento.id,
    tipo: d.tipo === "r" ? "r" : "d",
    valor: Number(d.valor) || 0,
    desc: String(d.desc ?? ""),
    cat: String(d.cat ?? "Outros"),
    conta: String(d.conta ?? ""),
    pag: pagamento,
    dia: diaValido(d.dia) || 1,
    inicio: MES_VALIDO.test(d.inicio || "") ? d.inicio : MES_DE_HOJE,
    fim: MES_VALIDO.test(d.fim || "") ? d.fim : null,
    ativo: d.ativo !== false,
    pulados: Array.isArray(d.pulados) ? d.pulados.map(String) : [],
    criado: Number(d.criado) || 0
  };
}

// Faturas marcadas como pagas no cartão: { "AAAA-MM": { valor, data } }
function lerFaturasPagas(pagas) {
  const resultado = {};
  if (pagas && typeof pagas === "object") {
    for (const chave in pagas) {
      const valor = Number(pagas[chave] && pagas[chave].valor);
      if (MES_VALIDO.test(chave) && valor > 0) {
        const data = String(pagas[chave].data || "");
        resultado[chave] = { valor: valor, data: DATA_VALIDA.test(data) ? data : "" };
      }
    }
  }
  return resultado;
}

function lerConta(documento) {
  const d = documento.data();
  return {
    id: documento.id,
    nome: String(d.nome ?? "Conta"),
    banco: BANCOS[d.banco] ? d.banco : "outro",
    tipo: TIPOS_DE_CONTA[d.tipo] ? d.tipo : "corrente",
    saldoInicial: Number(d.saldoInicial) || 0,
    criado: Number(d.criado) || 0,
    // caixinhas
    meta: Number(d.meta) > 0 ? Number(d.meta) : null,
    prazo: MES_VALIDO.test(d.prazo || "") ? d.prazo : null,
    icone: ICONES[d.icone] ? d.icone : "cofre",
    origem: String(d.origem ?? ""),
    emerg: Boolean(d.emerg),
    // conta dos fundos
    fii: Boolean(d.fii),
    // cartões
    debito: String(d.debito ?? ""),
    fechamento: Math.min(31, Math.max(0, Number(d.fechamento) || 0)),
    vencimento: Math.min(31, Math.max(0, Number(d.vencimento) || 0)),
    limite: Number(d.limite) > 0 ? Number(d.limite) : 0,
    pagas: lerFaturasPagas(d.pagas)
  };
}

function lerFundo(documento) {
  const d = documento.data();
  return {
    id: documento.id,
    ticker: String(d.ticker || documento.id).toUpperCase(),
    cotas: Number(d.cotas) || 0,
    pm: Number(d.pm) || 0
  };
}

// ---------- quando a pessoa entra ou sai ----------

let pararDeOuvir = []; // funções que desligam as escutas do banco

onAuthStateChanged(auth, function (usuario) {
  // limpa tudo da sessão anterior
  pararDeOuvir.forEach(function (parar) {
    parar();
  });
  pararDeOuvir = [];
  estado.recorrentes = [];
  estado.recorrentesProntos = false;
  estado.lancamentosDoServidor = false;
  estado.recorrentesGerados = new Set();
  estado.lancamentos = [];
  estado.contas = [];
  estado.limites = {};
  estado.perfil = { nome: "", brapi: "" };
  estado.fundos = [];
  estado.categoriasExtras = { d: [], r: [] };

  if (!usuario) {
    estado.usuario = null;
    $("app").hidden = true;
    $("login").hidden = false;
    voltarParaEntrar();
    return;
  }

  // conta criada com e-mail e senha: só entra depois de confirmar o e-mail
  if (precisaConfirmarEmail(usuario)) {
    estado.usuario = null;
    $("app").hidden = true;
    $("login").hidden = false;
    mostrarConfirmacaoDeEmail(usuario);
    return;
  }

  abrirSessao(usuario);
});

// Depois de tocar em "Já confirmei" na tela de confirmação de e-mail
addEventListener("finly:email-confirmado", function () {
  if (auth.currentUser) {
    abrirSessao(auth.currentUser);
  }
});

// Mostra o app e começa a ouvir os dados do usuário no banco
function abrirSessao(usuario) {
  // se já havia escutas ligadas (ex.: "Já confirmei" tocado duas vezes), desliga antes
  pararDeOuvir.forEach(function (parar) {
    parar();
  });
  pararDeOuvir = [];
  estado.usuario = usuario.uid;
  $("login").hidden = true;
  $("app").hidden = false;
  $("lmsg").textContent = "";
  const nome = usuario.email || usuario.displayName || "";
  $("who").textContent = nome;
  $("cfgWho").textContent = "Conectado como " + nome;
  atualizarSecaoDeSenha(usuario);
  mostrarStatus("Conectando…");
  desenharTudo();

  // lançamentos (o status de sincronização vem daqui)
  pararDeOuvir.push(onSnapshot(pastaLancamentos(), { includeMetadataChanges: true }, function (lista) {
    estado.lancamentos = lista.docs.map(lerLancamento);
    if (!lista.metadata.fromCache) {
      estado.lancamentosDoServidor = true;
      setTimeout(gerarLancamentosFixos, 0);
    }

    if (lista.metadata.hasPendingWrites) {
      mostrarStatus("Sincronizando…");
    } else if (lista.metadata.fromCache) {
      mostrarStatus(navigator.onLine ? "Conectando…" : "Offline: alterações serão enviadas depois");
    } else {
      mostrarStatus("Sincronizado", "ok");
    }
    desenharTudo();
  }, function (erro) {
    mostrarStatus("Erro ao carregar (" + erro.code + ")", "err");
  }));

  // fixos e assinaturas
  pararDeOuvir.push(onSnapshot(pastaRecorrentes(), function (lista) {
    estado.recorrentes = lista.docs.map(lerRecorrente);
    estado.recorrentesProntos = true;
    desenharTudo();
    gerarLancamentosFixos();
  }, function () {}));

  // contas (contas comuns primeiro, cartões no fim, na ordem em que foram criadas)
  pararDeOuvir.push(onSnapshot(pastaContas(), function (lista) {
    estado.contas = lista.docs.map(lerConta).sort(function (a, b) {
      return (a.tipo === "cartao") - (b.tipo === "cartao") || a.criado - b.criado;
    });
    desenharTudo();
  }, function () {}));

  // fundos imobiliários
  pararDeOuvir.push(onSnapshot(pastaFundos(), function (lista) {
    estado.fundos = lista.docs.map(lerFundo).filter(function (f) {
      return f.cotas > 0;
    }).sort(function (a, b) {
      return a.ticker.localeCompare(b.ticker);
    });
    desenharTudo();
    atualizarCotacoes(false);
  }, function () {}));

  // categorias criadas pelo usuário
  pararDeOuvir.push(onSnapshot(documentoDeConfig("categorias"), function (documento) {
    const d = documento.exists() ? documento.data() : {};
    function limpar(lista) {
      if (!Array.isArray(lista)) {
        return [];
      }
      return lista.map(function (x) {
        return String(x).slice(0, 30);
      }).filter(Boolean);
    }
    estado.categoriasExtras = { d: limpar(d.d), r: limpar(d.r) };
    desenharTudo();
  }, function () {}));

  // orçamento
  pararDeOuvir.push(onSnapshot(documentoDeConfig("orcamento"), function (documento) {
    const limites = documento.exists() && documento.data().limites;
    estado.limites = {};
    if (limites && typeof limites === "object") {
      for (const categoria in limites) {
        const valor = Number(limites[categoria]);
        if (valor > 0) {
          estado.limites[categoria] = valor;
        }
      }
    }
    desenharTudo();
  }, function () {}));

  // perfil (nome, chave da brapi, primeiros passos)
  pararDeOuvir.push(onSnapshot(documentoDeConfig("perfil"), { includeMetadataChanges: true }, function (documento) {
    const d = documento.exists() ? documento.data() : {};
    const chave = String(d.brapi || "");
    const chaveMudou = chave !== estado.perfil.brapi;
    estado.perfil = { nome: String(d.nome || ""), brapi: chave, guia: Boolean(d.guia) };
    // primeira vez: usa o nome da conta como "nome nos extratos".
    // Só quando o servidor confirma que o perfil não existe (o cache de um aparelho novo vem vazio).
    if (!documento.exists() && !documento.metadata.fromCache && usuario.displayName) {
      estado.perfil.nome = usuario.displayName;
      salvarPerfil({ nome: usuario.displayName });
    }
    desenharTudo();
    if (chaveMudou && chave) {
      atualizarCotacoes(true);
    }
  }, function () {}));
}

addEventListener("offline", function () {
  mostrarStatus("Offline: alterações serão enviadas depois");
});
