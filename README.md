# Finly

Sistema de controle financeiro pessoal. Funciona no navegador do computador e do
celular e pode ser instalado como aplicativo (PWA). Os dados ficam no Firebase,
então aparecem iguais em todos os aparelhos.

Endereço: https://finlyhub.web.app

## Tecnologias

- **HTML, CSS e JavaScript puro**, sem framework e sem etapa de compilação
- **Firebase Authentication**: login com e-mail/senha e conta Google
- **Cloud Firestore**: banco de dados, com cache offline
- **Firebase Hosting**: hospedagem
- **brapi.dev**: cotações dos fundos imobiliários
- **SVG**: gráficos e ícones

## Estrutura das pastas

```
finly/
├── firebase.json          configuração da hospedagem
├── firestore.rules        regras de segurança do banco
└── public/                tudo que vai para o site
    ├── index.html         estrutura das telas
    ├── estilo.css         visual (tema preto)
    ├── config.js          chaves do projeto Firebase
    ├── manifest.webmanifest   nome e ícone do app instalado
    ├── sw.js              modo offline (service worker)
    ├── icons/             ícones do app
    └── js/
        ├── app.js             arquivo principal: navegação e conexão com o banco
        ├── constantes.js      listas fixas (categorias, bancos, ícones, meses)
        ├── util.js            funções pequenas (dinheiro, datas, números)
        ├── estado.js          dados carregados e escolhas atuais da tela
        ├── firebase.js        inicializa o Firebase
        ├── banco-de-dados.js  tudo que grava ou apaga no Firestore
        ├── calculos.js        saldos, faturas, médias
        ├── componentes.js     pedaços de HTML reaproveitados
        ├── graficos.js        apoio para desenhar os gráficos
        ├── lancamento.js      janela de novo/editar lançamento
        ├── importar.js        importação de extratos OFX e CSV
        ├── login.js           tela de login
        ├── pwa.js             instalar como aplicativo
        └── telas/
            ├── inicio.js          resumo do mês, gráficos, próximos pagamentos
            ├── relatorios.js      gastos por mês, categorias, faturas por cartão, guardado
            ├── orcamento.js       limites por categoria (card dentro de Relatórios)
            ├── contas.js          Pagamentos › Bancos e cartões
            ├── nova-fatura.js     janela "Nova fatura" (várias compras de uma vez)
            ├── caixinhas.js       dinheiro guardado e metas
            ├── fundos.js          fundos imobiliários e cotações
            ├── faturas.js         faturas do cartão
            ├── fixos.js           assinaturas e contas fixas (lançamento automático)
            └── configuracoes.js   conta, senha, chave da brapi, categorias e backup CSV
```

## Como o código funciona

1. O `index.html` carrega o `js/app.js`. Cada arquivo de tela, ao ser carregado,
   já liga os seus botões.
2. Depois do login, o `app.js` passa a "escutar" o banco de dados (`onSnapshot`).
   Sempre que algo muda, os dados vão para o objeto `estado` e a função
   `desenharTudo()` atualiza todas as telas.
3. Para gravar, as telas usam as funções do `banco-de-dados.js` (`gravar`,
   `atualizar`, `apagar`). A tela se atualiza sozinha quando o banco responde.
4. Os cálculos (saldo de uma conta, faturas de um cartão, média de despesas)
   ficam separados em `calculos.js` e não mexem na tela.

## Dados no Firestore

Cada usuário tem a própria pasta, e as regras de `firestore.rules` impedem que
um usuário veja a pasta do outro.

```
users/{uid}/lancamentos/{id}   receitas (r), despesas (d) e transferências (t)
users/{uid}/contas/{id}        bancos, cartões, caixinhas e a conta dos fundos
                               (no cartão, "pagas" guarda as faturas marcadas como pagas)
users/{uid}/recorrentes/{id}   fixos e assinaturas
users/{uid}/ativos/{TICKER}    fundos imobiliários
users/{uid}/config/orcamento   limites por categoria
users/{uid}/config/perfil      nome nos extratos, chave da brapi
users/{uid}/config/categorias  categorias criadas pelo usuário
```

## Publicar uma nova versão

1. Altere os arquivos em `public/`.
2. Em `public/sw.js`, aumente o número da versão do cache (`finly-v18` → `finly-v19`)
   para os aparelhos baixarem a versão nova.
3. Na pasta `finly`, rode:

```
firebase deploy --only hosting
```
