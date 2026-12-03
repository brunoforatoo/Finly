// ==========================================================
// constantes.js
// Listas e valores fixos usados no app inteiro.
// ==========================================================

// Categorias que já vêm prontas.
// "d" = despesa e "r" = receita (mesmo padrão salvo no banco de dados).
export const CATEGORIAS_PADRAO = {
  d: ["Moradia", "Alimentação", "Transporte", "Saúde", "Contas", "Lazer", "Educação", "Compras", "Assinaturas", "Outros"],
  r: ["Salário", "Freelance", "Investimentos", "Dividendos FII", "Presente", "Outros"]
};

// Bancos conhecidos: nome, cor do ícone, sigla e o código do banco que aparece no arquivo OFX
export const BANCOS = {
  nubank: { nome: "Nubank", cor: "#820ad1", sigla: "NU", codigos: ["260"] },
  inter: { nome: "Inter", cor: "#ff7a00", sigla: "IN", codigos: ["77"] },
  bb: { nome: "Banco do Brasil", cor: "#0038a8", sigla: "BB", codigos: ["1"] },
  itau: { nome: "Itaú", cor: "#ec7000", sigla: "IT", codigos: ["341"] },
  bradesco: { nome: "Bradesco", cor: "#cc092f", sigla: "BR", codigos: ["237"] },
  caixa: { nome: "Caixa", cor: "#005ca9", sigla: "CX", codigos: ["104"] },
  santander: { nome: "Santander", cor: "#ec0000", sigla: "SA", codigos: ["33"] },
  c6: { nome: "C6 Bank", cor: "#3a3a3a", sigla: "C6", codigos: ["336"] },
  picpay: { nome: "PicPay", cor: "#11a85f", sigla: "PP", codigos: ["380"] },
  mercadopago: { nome: "Mercado Pago", cor: "#009ee3", sigla: "MP", codigos: ["323"] },
  outro: { nome: "Outro banco", cor: "#64748b", sigla: "$", codigos: [] },
  dinheiro: { nome: "Dinheiro", cor: "#05804f", sigla: "R$", codigos: [] }
};

// Bancos mais usados, na ordem em que aparecem nas sugestões
export const BANCOS_POPULARES = ["nubank", "inter", "bb", "itau", "bradesco", "caixa", "santander", "c6", "picpay", "mercadopago"];

// Tipos de conta
export const TIPOS_DE_CONTA = {
  corrente: "Conta corrente",
  cartao: "Cartão de crédito",
  carteira: "Dinheiro / carteira",
  invest: "Poupança / investimento",
  reserva: "Caixinha"
};

// Tipos de conta que contam como "dinheiro guardado"
export const TIPOS_GUARDADOS = ["reserva", "invest"];

// Ícones das caixinhas: [cor, desenho em SVG]
export const ICONES = {
  escudo: ["#05804f", '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'],
  aviao: ["#0284c7", '<path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/>'],
  casa: ["#b45309", '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'],
  carro: ["#dc2626", '<path d="M3 17h18v-4l-2-6H5l-2 6z"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>'],
  estudo: ["#4f46e5", '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>'],
  presente: ["#db2777", '<rect x="3" y="8" width="18" height="13" rx="1"/><path d="M12 8v13M3 12h18M12 8C10 4 6 4 6 6.5S12 8 12 8zm0 0c2-4 6-4 6-1.5S12 8 12 8z"/>'],
  estrela: ["#d97706", '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>'],
  cofre: ["#820ad1", '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>']
};

// Sugestões de caixinhas: [nome, ícone, é reserva de emergência?]
export const SUGESTOES_DE_CAIXINHA = [
  ["Reserva de emergência", "escudo", true],
  ["Viagem", "aviao"],
  ["Casa própria", "casa"],
  ["Carro", "carro"],
  ["Estudos", "estudo"],
  ["Presentes e datas", "presente"],
  ["Sonho grande", "estrela"]
];

// Sugestões de contas: [nome, banco, tipo]
// Para cada banco popular: a conta e o cartão (ex.: "Nubank" e "Cartão Nubank")
export const SUGESTOES_DE_CONTA = [];
for (const codigo of BANCOS_POPULARES) {
  const nome = BANCOS[codigo].nome;
  SUGESTOES_DE_CONTA.push([nome, codigo, "corrente"]);
  SUGESTOES_DE_CONTA.push(["Cartão " + nome.replace("Banco do Brasil", "BB"), codigo, "cartao"]);
}
SUGESTOES_DE_CONTA.push(["Carteira", "dinheiro", "carteira"]);

// Sugestões de lançamentos fixos: [nome, categoria, tipo (se for receita)]
export const SUGESTOES_DE_FIXOS = [
  ["Netflix", "Assinaturas"],
  ["Spotify", "Assinaturas"],
  ["Amazon Prime", "Assinaturas"],
  ["YouTube Premium", "Assinaturas"],
  ["Internet", "Contas"],
  ["Celular", "Contas"],
  ["Conta de luz", "Contas"],
  ["Aluguel", "Moradia"],
  ["Academia", "Saúde"],
  ["Salário", "Salário", "r"]
];

export const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

// Seções do menu e as abas de cada uma: [código da tela, nome da aba]
export const SECOES = {
  inicio: { titulo: "Início", telas: [["geral", "Resumo"]] },
  relatorios: { titulo: "Relatórios", telas: [["relatorios", "Relatórios"]] },
  pagamentos: { titulo: "Pagamentos", telas: [["faturas", "Faturas do cartão"], ["fixos", "Fixos e assinaturas"], ["contas", "Bancos e cartões"]] },
  patrimonio: { titulo: "Patrimônio", telas: [["guardado", "Caixinhas"], ["fundos", "Fundos"]] },
  config: { titulo: "Configurações", telas: [["config", "Configurações"]] }
};

// Todas as telas que existem (o id no HTML é "v-" + código)
export const TELAS = ["config", "geral", "relatorios", "contas", "guardado", "faturas", "fixos", "fundos"];

// Endereços antigos que mudaram de lugar (ex.: um atalho salvo no celular)
export const TELAS_ANTIGAS = { lancamentos: "relatorios", orcamento: "relatorios" };

export const STATUS_DA_FATURA = {
  aberta: "Aberta",
  fechada: "Fechada · a pagar",
  vencida: "Vencida",
  paga: "Paga"
};

// Palavras que ajudam a adivinhar a categoria de uma despesa (o texto já vem sem acentos e minúsculo)
export const REGRAS_DE_DESPESA = [
  [/ifood|rappi|supermerc|mercado(?! ?(livre|pago))|padaria|restaurante|lanchonete|acougue|atacad|assai|carrefour|pao de acucar|hortifruti|burger|mcdonald|pizza|cafe |sorvet|zé delivery|ze delivery/, "Alimentação"],
  [/uber|\b99\b|99app|99pop|posto|combust|shell|ipiranga|petrobras|estacion|pedagio|sem parar|veloe|conectcar|metro|onibus|bilhete unico|passagem/, "Transporte"],
  [/netflix|spotify|prime video|primevideo|disney|hbo|max\.com|youtube|deezer|apple\.com|icloud|google one|chatgpt|openai|anthropic|claude\.ai|globoplay|paramount|crunchyroll/, "Assinaturas"],
  [/energia|enel|cemig|copel|celesc|neoenergia|equatorial|cpfl|sabesp|saneamento|copasa|sanepar|internet|\bvivo\b|\bclaro\b|\btim\b|\boi\b|conta de luz|comgas|naturgy/, "Contas"],
  [/farmac|drogasil|droga raia|drogaria|pague menos|panvel|hospital|clinica|laborat|unimed|amil|hapvida|odonto|dentist|medic|consulta/, "Saúde"],
  [/aluguel|condominio|iptu|imobiliar/, "Moradia"],
  [/escola|faculdade|universidade|curso|udemy|alura|livraria|mensalidade/, "Educação"],
  [/cinema|cinemark|ingresso|sympla|steam|playstation|xbox|nintendo|bar |cervej|hotel|airbnb|booking|decolar|latam|gol linhas|azul linhas/, "Lazer"],
  [/mercado ?livre|mercadolivre|shopee|amazon|magalu|magazine luiza|americanas|shein|aliexpress|casas bahia|renner|riachuelo|c&a|centauro|kabum/, "Compras"]
];

// O mesmo para receitas
export const REGRAS_DE_RECEITA = [
  [/\b[a-z]{4}11\b|dividend|provento|rend(imento)?s? (de )?fii/, "Dividendos FII"],
  [/salario|folha|proventos|remuneracao|vencimento/, "Salário"],
  [/rendimento|juros|dividend|resgate|cdb|tesouro|lci|lca/, "Investimentos"]
];

// Mensagens de erro do login
export const ERROS_DE_LOGIN = {
  "auth/invalid-credential": "E-mail ou senha incorretos.",
  "auth/missing-password": "Digite sua senha.",
  "auth/wrong-password": "E-mail ou senha incorretos.",
  "auth/user-not-found": "Conta não encontrada.",
  "auth/email-already-in-use": "Já existe uma conta com esse e-mail. Use “Entrar”. Se você entra com o Google, entre por ele e crie uma senha em Configurações.",
  "auth/credential-already-in-use": "Esse e-mail já está ligado a outra conta.",
  "auth/provider-already-linked": "Esta conta já tem senha. Use “Enviar link para trocar a senha”.",
  "auth/requires-recent-login": "Por segurança, saia e entre de novo, depois tente outra vez.",
  "auth/password-does-not-meet-requirements": "A senha não atende às regras de segurança. Use 8 ou mais caracteres, com letra e número.",
  "auth/missing-email": "Digite seu e-mail.",
  "auth/user-disabled": "Esta conta foi desativada.",
  "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
  "auth/invalid-email": "E-mail inválido.",
  "auth/popup-closed-by-user": "Login cancelado.",
  "auth/network-request-failed": "Sem internet.",
  "auth/unauthorized-domain": "Este endereço não está autorizado no Firebase (Authentication → Configurações → Domínios autorizados).",
  "auth/operation-not-allowed": "Esse tipo de login não está ativado no Firebase.",
  "auth/too-many-requests": "Muitas tentativas. Aguarde um pouco."
};
