// ==========================================================
// telas/configuracoes.js
// Tela "Configurações": nome nos extratos, chave da brapi,
// categorias personalizadas e atalhos.
// ==========================================================

import { linkWithCredential, EmailAuthProvider, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "../firebase.js";
import { estado, redesenhar, irPara } from "../estado.js";
import { ERROS_DE_LOGIN } from "../constantes.js";
import { CATEGORIAS_PADRAO } from "../constantes.js";
import { conferirSenha } from "../login.js";
import { $, escapar, dinheiro, normalizar, aviso, HOJE_TEXTO } from "../util.js";
import { categorias, nomeDaConta } from "../calculos.js";
import { documentoDeConfig, gravar, salvarPerfil, refLancamento, refConta, refRecorrente, refFundo, apagarDocumentos } from "../banco-de-dados.js";
import { consultarBrapi, guardarCotacoes, mensagemDeErroDaBrapi } from "./fundos.js";

// ---------- seu nome nos extratos ----------

let esperaDoNome = null;
$("pNome").oninput = function () {
  // espera a pessoa parar de digitar para salvar
  clearTimeout(esperaDoNome);
  esperaDoNome = setTimeout(function () {
    estado.perfil = { ...estado.perfil, nome: $("pNome").value.trim().slice(0, 60) };
    salvarPerfil({ nome: estado.perfil.nome });
  }, 800);
};

// ---------- chave da brapi ----------

let esperaDaChave = null;

$("fiiTok").oninput = function () {
  clearTimeout(esperaDaChave);
  esperaDaChave = setTimeout(function () {
    salvarPerfil({ brapi: $("fiiTok").value.trim() });
  }, 900);
};

// "Salvar e testar": salva a chave e faz uma consulta para ver se funciona
$("fiiTokGo").onclick = async function () {
  const chave = $("fiiTok").value.trim();
  const mensagem = $("fiiTokMsg");
  mensagem.className = "";

  if (!chave) {
    mensagem.className = "neg";
    mensagem.textContent = "Cole a chave no campo acima.";
    return;
  }

  clearTimeout(esperaDaChave);
  estado.perfil = { ...estado.perfil, brapi: chave };
  salvarPerfil({ brapi: chave });

  $("fiiTokGo").disabled = true;
  mensagem.textContent = "Testando…";

  // testa com os seus fundos ou, se não tiver nenhum, com o MXRF11
  const tickers = estado.fundos.length
    ? estado.fundos.map(function (f) {
      return f.ticker;
    })
    : ["MXRF11"];

  try {
    const resposta = await consultarBrapi(tickers, chave);
    if (!resposta.ok) {
      mensagem.className = "neg";
      mensagem.textContent = mensagemDeErroDaBrapi(resposta.status);
    } else {
      const recebidas = guardarCotacoes(await resposta.json());
      estado.infoCotacoes = { hora: Date.now(), erro: "" };
      const primeira = estado.cotacoes[tickers[0]];
      if (recebidas) {
        mensagem.className = "pos";
        mensagem.textContent = `Chave salva e funcionando! ${tickers[0]} está ${dinheiro(primeira.preco)}.` +
          (estado.fundos.length ? "" : " Agora cadastre seus fundos em “+ Registrar compra”.");
      } else {
        mensagem.className = "neg";
        mensagem.textContent = "A chave foi aceita, mas a brapi não devolveu cotação para " + tickers.join(", ") + ".";
      }
      redesenhar();
    }
  } catch (erro) {
    mensagem.className = "neg";
    mensagem.textContent = "Não consegui falar com a brapi (" + (erro.message || "erro de conexão") + "). Confira a internet e tente de novo.";
  }
  $("fiiTokGo").disabled = false;
};

// ---------- atalhos ----------

// ---------- exportar CSV (backup) ----------

const NOMES_DOS_TIPOS = { r: "receita", d: "despesa", t: "transferencia" };

// Textos que começam com = + - @ viram fórmula no Excel. Um apóstrofo na frente
// faz o Excel mostrar o texto como texto (proteção contra "fórmula escondida" vinda de extrato).
function textoSeguro(texto) {
  const valor = String(texto ?? "");
  return /^[=+\-@\t\r]/.test(valor) ? "'" + valor : valor;
}

function exportarCsv() {
  const linhas = [["data", "tipo", "descricao", "categoria", "valor", "conta", "conta_destino"]];

  const ordenados = estado.lancamentos.slice().sort(function (a, b) {
    return a.data.localeCompare(b.data);
  });
  for (const l of ordenados) {
    linhas.push([
      l.data,
      NOMES_DOS_TIPOS[l.tipo],
      textoSeguro(l.desc),
      l.tipo === "t" ? "" : textoSeguro(l.cat),
      String(l.valor).replace(".", ","),
      textoSeguro(nomeDaConta(l.tipo === "t" ? l.de : l.conta)),
      l.tipo === "t" ? textoSeguro(nomeDaConta(l.para)) : ""
    ]);
  }

  // cada campo entre aspas, separado por ponto e vírgula (abre direto no Excel)
  const texto = linhas.map(function (linha) {
    return linha.map(function (campo) {
      return '"' + String(campo).replace(/"/g, '""') + '"';
    }).join(";");
  }).join("\n");
  const csv = "﻿" + texto;

  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = "finly-" + HOJE_TEXTO + ".csv";
  document.body.appendChild(link);
  link.click();
  setTimeout(function () {
    URL.revokeObjectURL(link.href);
    link.remove();
  }, 1000);
}

$("cfgCsv").onclick = exportarCsv;

// "Mostrar primeiros passos" de novo
$("cfgGuia").onclick = function () {
  estado.perfil = { ...estado.perfil, guia: false };
  salvarPerfil({ guia: false });
  irPara("geral");
  scrollTo(0, 0);
};

// ---------- categorias personalizadas ----------

let tipoDasCategorias = "d";

export function desenharCategorias() {
  const padrao = CATEGORIAS_PADRAO[tipoDasCategorias];
  let html = "";
  for (const categoria of categorias(tipoDasCategorias)) {
    if (padrao.includes(categoria)) {
      // as que vêm prontas não podem ser removidas
      html += `<button class="fixed" type="button" tabindex="-1">${escapar(categoria)}</button>`;
    } else {
      html += `<button type="button" data-cdel="${escapar(categoria)}">${escapar(categoria)} <span class="cdel">×</span></button>`;
    }
  }
  $("catList").innerHTML = html;
}

$("catTipo").onclick = function (evento) {
  const botao = evento.target.closest("[data-t]");
  if (!botao) {
    return;
  }
  tipoDasCategorias = botao.dataset.t;
  [...$("catTipo").children].forEach(function (b) {
    b.setAttribute("aria-pressed", b === botao);
  });
  desenharCategorias();
};

function salvarCategorias() {
  gravar(documentoDeConfig("categorias"), { d: estado.categoriasExtras.d, r: estado.categoriasExtras.r });
}

// adicionar categoria
$("catForm").addEventListener("submit", function (evento) {
  evento.preventDefault();
  const nome = $("catNova").value.trim().replace(/\s+/g, " ").slice(0, 30);
  if (!nome) {
    return;
  }
  const jaExiste = categorias(tipoDasCategorias).some(function (c) {
    return normalizar(c) === normalizar(nome);
  });
  if (jaExiste) {
    aviso("Essa categoria já existe.");
    return;
  }
  estado.categoriasExtras = {
    ...estado.categoriasExtras,
    [tipoDasCategorias]: [...estado.categoriasExtras[tipoDasCategorias], nome]
  };
  $("catNova").value = "";
  salvarCategorias();
  redesenhar();
});

// remover categoria (primeiro toque pede confirmação)
$("catList").addEventListener("click", function (evento) {
  const botao = evento.target.closest("[data-cdel]");
  if (!botao) {
    return;
  }
  const nome = botao.dataset.cdel;

  if (botao.dataset.arm !== "1") {
    botao.dataset.arm = "1";
    botao.innerHTML = escapar(nome) + ' <span class="cdel">remover?</span>';
    setTimeout(desenharCategorias, 3000);
    return;
  }

  estado.categoriasExtras = {
    ...estado.categoriasExtras,
    [tipoDasCategorias]: estado.categoriasExtras[tipoDasCategorias].filter(function (c) {
      return c !== nome;
    })
  };
  salvarCategorias();
  redesenhar();
  aviso("Categoria removida. Lançamentos antigos mantêm o nome.");
});

// ---------- senha da conta ----------

// Quem entra só com o Google pode criar uma senha; quem já tem senha pode pedir o link para trocar
export function atualizarSecaoDeSenha(usuario) {
  const temSenha = usuario.providerData.some(function (p) {
    return p.providerId === "password";
  });
  $("cfgSenhaCriar").hidden = temSenha || !usuario.email;
  $("cfgSenhaTrocar").hidden = !temSenha;
  $("cfgSenhaEmail").textContent = usuario.email || "";
  $("cfgSenhaMsg").textContent = "";
}

function mensagemDaSenha(texto, deuCerto) {
  $("cfgSenhaMsg").className = deuCerto ? "sub pos" : "sub neg";
  $("cfgSenhaMsg").textContent = texto;
}

$("cfgSenhaForm").addEventListener("submit", async function (evento) {
  evento.preventDefault();
  const usuario = auth.currentUser;
  const senha = $("cfgSenha1").value;
  const regras = conferirSenha(senha, $("cfgSenha2").value);

  if (!regras.tamanho || !regras.letra || !regras.numero) {
    mensagemDaSenha("A senha precisa ter 8 ou mais caracteres, com pelo menos uma letra e um número.");
    return;
  }
  if (!regras.iguais) {
    mensagemDaSenha("As duas senhas não são iguais.");
    return;
  }

  try {
    // liga a senha à mesma conta do Google (os dados continuam os mesmos)
    await linkWithCredential(usuario, EmailAuthProvider.credential(usuario.email, senha));
    $("cfgSenha1").value = "";
    $("cfgSenha2").value = "";
    atualizarSecaoDeSenha(auth.currentUser);
    mensagemDaSenha("Senha criada! Agora você também pode entrar com e-mail e senha.", true);
  } catch (erro) {
    mensagemDaSenha(ERROS_DE_LOGIN[erro.code] || ("Erro: " + (erro.code || erro.message)));
  }
});

$("cfgSenhaLink").onclick = async function () {
  try {
    await sendPasswordResetEmail(auth, auth.currentUser.email, { url: location.origin + location.pathname });
    mensagemDaSenha("Enviamos um link para " + auth.currentUser.email + ". Confira também o spam.", true);
  } catch (erro) {
    mensagemDaSenha(ERROS_DE_LOGIN[erro.code] || ("Erro: " + (erro.code || erro.message)));
  }
};

// ---------- apagar todos os dados ----------

function contarItens(quantidade, singular, plural) {
  return quantidade + " " + (quantidade === 1 ? singular : plural);
}

$("cfgApagar").onclick = function () {
  const bancosECartoes = estado.contas.filter(function (c) {
    return c.tipo !== "reserva" && !c.fii;
  }).length;
  const caixinhas = estado.contas.filter(function (c) {
    return c.tipo === "reserva";
  }).length;

  $("zResumo").innerHTML = "Serão apagados:<ul>" + [
    contarItens(estado.lancamentos.length, "lançamento", "lançamentos"),
    contarItens(bancosECartoes, "banco ou cartão", "bancos e cartões"),
    contarItens(estado.recorrentes.length, "fixo ou assinatura", "fixos e assinaturas"),
    contarItens(caixinhas, "caixinha", "caixinhas"),
    contarItens(estado.fundos.length, "fundo imobiliário", "fundos imobiliários"),
    "limites, categorias criadas e configurações"
  ].map(function (item) {
    return "<li>" + escapar(item) + "</li>";
  }).join("") + "</ul>";

  $("zConfirma").value = "";
  $("zGo").disabled = true;
  $("zMsg").textContent = "";
  $("zSheet").hidden = false;
  setTimeout(function () {
    $("zConfirma").focus();
  }, 50);
};

$("zConfirma").oninput = function () {
  $("zGo").disabled = $("zConfirma").value.trim().toUpperCase() !== "APAGAR";
};

$("zCancelar").onclick = function () {
  $("zSheet").hidden = true;
};

$("zForm").addEventListener("submit", async function (evento) {
  evento.preventDefault();
  if ($("zConfirma").value.trim().toUpperCase() !== "APAGAR" || !estado.usuario) {
    return;
  }
  $("zGo").disabled = true;
  $("zCancelar").disabled = true;
  $("zMsg").textContent = "Apagando…";

  try {
    // 1º os fixos, para eles não criarem lançamentos de novo enquanto o resto é apagado
    await apagarDocumentos(estado.recorrentes.map(function (r) {
      return refRecorrente(r.id);
    }));

    const referencias = [];
    for (const l of estado.lancamentos) {
      referencias.push(refLancamento(l.id));
    }
    for (const c of estado.contas) {
      referencias.push(refConta(c.id));
    }
    for (const f of estado.fundos) {
      referencias.push(refFundo(f.id));
    }
    for (const nome of ["orcamento", "perfil", "categorias"]) {
      referencias.push(documentoDeConfig(nome));
    }
    await apagarDocumentos(referencias);

    $("zSheet").hidden = true;
    aviso("Pronto: todos os dados foram apagados.");
    irPara("geral");
  } catch (erro) {
    $("zMsg").textContent = "Não foi possível apagar (" + ((erro && erro.code) || "erro") + "). Confira a internet e tente de novo.";
  } finally {
    $("zCancelar").disabled = false;
    $("zGo").disabled = $("zConfirma").value.trim().toUpperCase() !== "APAGAR";
  }
});
