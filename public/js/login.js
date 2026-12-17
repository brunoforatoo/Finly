// ==========================================================
// login.js
// Tela de login com quatro modos:
//   entrar     -> e-mail e senha (ou Google)
//   criar      -> nome, e-mail, senha e confirmação
//   recuperar  -> envia um link para criar uma nova senha
//   verificar  -> pede para confirmar o e-mail antes de entrar
//
// Segurança: as senhas nunca passam pelo nosso código de gravação nem
// pelo banco de dados. Quem guarda e protege as senhas é o Firebase
// Authentication (com criptografia e bloqueio de muitas tentativas).
// ==========================================================

import {
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut,
  setPersistence, browserLocalPersistence, browserSessionPersistence, sendEmailVerification, updateProfile
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth, tudoFoiEnviado, limparDadosDoAparelho } from "./firebase.js";
import { ERROS_DE_LOGIN } from "./constantes.js";
import { $, aviso } from "./util.js";
import { abertoComoApp, ehIphone } from "./pwa.js";

const SLOGAN = "Seu dinheiro, suas escolhas, seu controle.";
let modo = "entrar";

// e-mails do Firebase (confirmação e nova senha) em português
if (auth) {
  auth.languageCode = "pt-BR";
}

// ---------- mensagens ----------

function mostrarErro(erro) {
  $("lmsg").className = "lmsg";
  $("lmsg").textContent = ERROS_DE_LOGIN[erro.code] || ("Erro: " + (erro.code || erro.message));
}

function mostrarMensagem(texto, deuCerto) {
  $("lmsg").className = deuCerto ? "lmsg ok" : "lmsg";
  $("lmsg").textContent = texto;
}

// ---------- regras de senha ----------

// Confere a senha do cadastro: 8+ caracteres, com letra e número, e igual à confirmação
export function conferirSenha(senha, confirmacao) {
  return {
    tamanho: senha.length >= 8,
    letra: /[A-Za-zÀ-ÿ]/.test(senha),
    numero: /\d/.test(senha),
    iguais: senha.length > 0 && senha === confirmacao
  };
}

function senhaValida(regras) {
  return regras.tamanho && regras.letra && regras.numero && regras.iguais;
}

// Marca em verde os requisitos já atendidos
function atualizarRequisitos() {
  const regras = conferirSenha($("lPass").value, $("lPass2").value);
  document.querySelectorAll("#lReq li").forEach(function (item) {
    item.classList.toggle("ok", regras[item.dataset.r]);
  });
}
$("lPass").addEventListener("input", atualizarRequisitos);
$("lPass2").addEventListener("input", atualizarRequisitos);

// ---------- modos da tela ----------

function mudarModo(novoModo) {
  modo = novoModo;
  const criando = novoModo === "criar";
  const recuperando = novoModo === "recuperar";
  const verificando = novoModo === "verificar";

  $("lform").hidden = verificando;
  $("lVerif").hidden = !verificando;
  $("lOr").hidden = verificando || recuperando;
  $("gLogin").hidden = verificando || recuperando;

  $("wNome").hidden = !criando;
  $("wPass").hidden = recuperando;
  $("wPass2").hidden = !criando;
  $("lReq").hidden = !criando;
  $("lOpts").hidden = criando || recuperando;

  $("lPass").autocomplete = criando ? "new-password" : "current-password";
  $("lPass").placeholder = "senha";

  if (criando) {
    $("lsub").textContent = "Crie sua conta grátis.";
    $("lGo").textContent = "Criar conta";
    $("lSwapT").textContent = "Já tem uma conta?";
    $("lCreate").textContent = "Entrar";
    atualizarRequisitos();
  } else if (recuperando) {
    $("lsub").textContent = "Digite seu e-mail. Vamos enviar um link para você criar uma nova senha.";
    $("lGo").textContent = "Enviar link";
    $("lSwapT").textContent = "Lembrou a senha?";
    $("lCreate").textContent = "Entrar";
  } else if (verificando) {
    $("lsub").textContent = "Falta só confirmar seu e-mail.";
  } else {
    $("lsub").textContent = SLOGAN;
    $("lGo").textContent = "Entrar";
    $("lSwapT").textContent = "Não tem uma conta?";
    $("lCreate").textContent = "Criar conta";
  }
  $("lmsg").textContent = "";
}

// "Criar conta" / "Entrar" embaixo do botão
$("lCreate").onclick = function () {
  mudarModo(modo === "entrar" ? "criar" : "entrar");
};

// "Esqueci minha senha"
$("lReset").onclick = function () {
  mudarModo("recuperar");
  $("lEmail").focus();
};

// ---------- campos ----------

// E-mail sempre em letras minúsculas e sem espaços
$("lEmail").addEventListener("input", function (evento) {
  const campo = evento.target;
  const posicao = campo.selectionStart;
  const corrigido = campo.value.toLowerCase().replace(/\s/g, "");
  if (corrigido !== campo.value) {
    campo.value = corrigido;
    try {
      campo.setSelectionRange(posicao, posicao);
    } catch (erro) {
      // alguns tipos de campo não aceitam mudar o cursor
    }
  }
});

// Cadeado: mostrar ou esconder a senha
function ligarOlho(botao, campo) {
  botao.onclick = function () {
    const mostrar = campo.type === "password";
    campo.type = mostrar ? "text" : "password";
    botao.setAttribute("aria-label", mostrar ? "Esconder senha" : "Mostrar senha");
    botao.classList.toggle("on", mostrar);
  };
}
ligarOlho($("lEye"), $("lPass"));
ligarOlho($("lEye2"), $("lPass2"));

// Com "Lembrar de mim", o login continua ao fechar o navegador; sem, vale só até fechar
function aplicarLembrarDeMim() {
  return setPersistence(auth, $("lRem").checked ? browserLocalPersistence : browserSessionPersistence);
}

// Endereço para onde o link do e-mail leva de volta
function voltarParaOApp() {
  return { url: location.origin + location.pathname };
}

// ---------- enviar o formulário ----------

$("lform").addEventListener("submit", async function (evento) {
  evento.preventDefault();
  $("lmsg").className = "lmsg";

  const email = $("lEmail").value.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    mostrarMensagem("Digite um e-mail válido.");
    return;
  }

  if (modo === "recuperar") {
    await enviarLinkDeNovaSenha(email);
    return;
  }

  const senha = $("lPass").value;

  if (modo === "criar") {
    const nome = $("lNome").value.trim();
    if (!nome) {
      mostrarMensagem("Digite seu nome.");
      return;
    }
    const regras = conferirSenha(senha, $("lPass2").value);
    if (!regras.tamanho || !regras.letra || !regras.numero) {
      mostrarMensagem("A senha precisa ter 8 ou mais caracteres, com pelo menos uma letra e um número.");
      return;
    }
    if (!senhaValida(regras)) {
      mostrarMensagem("As duas senhas não são iguais.");
      return;
    }
    await criarConta(nome, email, senha);
    return;
  }

  // entrar
  if (senha.length < 6) {
    mostrarMensagem("Digite sua senha.");
    return;
  }
  $("lGo").disabled = true;
  try {
    await aplicarLembrarDeMim();
    await signInWithEmailAndPassword(auth, email, senha);
  } catch (erro) {
    mostrarErro(erro);
  }
  $("lGo").disabled = false;
});

async function criarConta(nome, email, senha) {
  $("lGo").disabled = true;
  try {
    await aplicarLembrarDeMim();
    const resultado = await createUserWithEmailAndPassword(auth, email, senha);
    await updateProfile(resultado.user, { displayName: nome });
    await sendEmailVerification(resultado.user, voltarParaOApp());
    // a tela de confirmação aparece pelo app.js (usuário ainda não verificado)
  } catch (erro) {
    mostrarErro(erro);
  }
  $("lGo").disabled = false;
}

async function enviarLinkDeNovaSenha(email) {
  $("lGo").disabled = true;
  try {
    await sendPasswordResetEmail(auth, email, voltarParaOApp());
    mostrarMensagem("Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha. Confira também o spam.", true);
  } catch (erro) {
    // por segurança, não contamos se o e-mail existe ou não
    if (erro.code === "auth/user-not-found") {
      mostrarMensagem("Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha. Confira também o spam.", true);
    } else {
      mostrarErro(erro);
    }
  }
  $("lGo").disabled = false;
}

// ---------- confirmação de e-mail ----------

// Quem criou conta com e-mail e senha precisa confirmar o e-mail antes de usar o app.
// (Contas do Google já vêm confirmadas.)
export function precisaConfirmarEmail(usuario) {
  if (usuario.emailVerified) {
    return false;
  }
  return usuario.providerData.some(function (p) {
    return p.providerId === "password";
  });
}

export function mostrarConfirmacaoDeEmail(usuario) {
  $("lVerifEmail").textContent = usuario.email || "";
  mudarModo("verificar");
}

// "Já confirmei": recarrega o usuário para saber se o e-mail foi confirmado
$("lVerifOk").onclick = async function () {
  const usuario = auth.currentUser;
  if (!usuario) {
    return;
  }
  $("lVerifOk").disabled = true;
  try {
    await usuario.reload();
    if (auth.currentUser.emailVerified) {
      await auth.currentUser.getIdToken(true); // atualiza a permissão de acesso ao banco
      mudarModo("entrar");
      dispatchEvent(new CustomEvent("finly:email-confirmado"));
    } else {
      mostrarMensagem("Ainda não recebemos a confirmação. Toque no link do e-mail e tente de novo.");
    }
  } catch (erro) {
    mostrarErro(erro);
  }
  $("lVerifOk").disabled = false;
};

// Reenviar o e-mail (espera 60 segundos entre um envio e outro)
let ultimoEnvio = 0;
$("lVerifRe").onclick = async function () {
  const espera = Math.ceil((60000 - (Date.now() - ultimoEnvio)) / 1000);
  if (espera > 0) {
    mostrarMensagem(`Aguarde ${espera} segundos para reenviar.`);
    return;
  }
  try {
    await sendEmailVerification(auth.currentUser, voltarParaOApp());
    ultimoEnvio = Date.now();
    mostrarMensagem("E-mail reenviado. Confira também o spam.", true);
  } catch (erro) {
    mostrarErro(erro);
  }
};

$("lVerifSair").onclick = function () {
  signOut(auth);
  mudarModo("entrar");
};

// ---------- Google ----------

$("gLogin").onclick = async function () {
  const google = new GoogleAuthProvider();
  try {
    await aplicarLembrarDeMim();
    // no app instalado do iPhone a janela de login não abre; usa redirecionamento
    if (abertoComoApp && ehIphone) {
      await signInWithRedirect(auth, google);
    } else {
      await signInWithPopup(auth, google);
    }
  } catch (erro) {
    if (erro.code === "auth/popup-blocked" || erro.code === "auth/operation-not-supported-in-this-environment") {
      signInWithRedirect(auth, google).catch(mostrarErro);
    } else {
      mostrarErro(erro);
    }
  }
};

// Volta do login por redirecionamento
export function iniciarLogin() {
  getRedirectResult(auth).catch(mostrarErro);
}

// Ao sair da conta, a tela de login volta ao modo "entrar"
export function voltarParaEntrar() {
  if (modo !== "entrar") {
    mudarModo("entrar");
  }
}

// Sair: confere se tudo foi enviado, encerra o login e apaga a cópia dos dados deste aparelho
$("logout").onclick = async function () {
  const botao = $("logout");
  botao.disabled = true;
  const enviado = await tudoFoiEnviado(5000);
  if (!enviado) {
    botao.disabled = false;
    aviso("Ainda há alterações sem enviar. Conecte-se à internet e tente sair de novo.");
    return;
  }
  await signOut(auth).catch(function () {});
  await limparDadosDoAparelho();
  location.reload();
};
