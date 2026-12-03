// ==========================================================
// pwa.js
// Instalar o Finly como aplicativo (PC e celular) e modo offline.
// ==========================================================

import { $, aviso } from "./util.js";

// O app está aberto como aplicativo instalado?
export const abertoComoApp = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const ehIphone = /iphone|ipad|ipod/i.test(navigator.userAgent);

// O navegador avisa quando dá para instalar; guardamos o aviso para usar no botão
let pedidoDeInstalacao = null;

function mostrarBotaoInstalar(mostrar) {
  $("inst2").hidden = !mostrar;
}

addEventListener("beforeinstallprompt", function (evento) {
  evento.preventDefault();
  pedidoDeInstalacao = evento;
  mostrarBotaoInstalar(true);
});

addEventListener("appinstalled", function () {
  mostrarBotaoInstalar(false);
  pedidoDeInstalacao = null;
});

$("inst2").onclick = async function () {
  if (pedidoDeInstalacao) {
    pedidoDeInstalacao.prompt();
    await pedidoDeInstalacao.userChoice;
    pedidoDeInstalacao = null;
    mostrarBotaoInstalar(false);
  } else if (ehIphone) {
    // no iPhone não existe botão de instalar: é pelo menu Compartilhar
    aviso("No iPhone: toque em Compartilhar e depois em “Adicionar à Tela de Início”.");
  }
};

if (ehIphone && !abertoComoApp) {
  $("inst2").hidden = false;
}

// Service worker: guarda o app no aparelho para abrir rápido e funcionar sem internet
if ("serviceWorker" in navigator) {
  addEventListener("load", function () {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  });
}
