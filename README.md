<div align="center">

<img src="public/icons/icon-192.png" width="72" alt="Logo do Finly">

# Finly

**Seu dinheiro, suas escolhas, seu controle.**

Controle financeiro pessoal que funciona no computador e no celular, com os mesmos dados em todos os aparelhos.
Faturas de cartão, assinaturas, caixinhas, fundos imobiliários e relatórios em um só lugar.

[**Acessar o Finly**](https://finlyhub.web.app) · [Funcionalidades](#funcionalidades) · [Tecnologias](#tecnologias) · [Como rodar](#como-rodar)

</div>

<br>

<img src="docs/prints/inicio.png" alt="Tela inicial do Finly com o resumo do mês, próximos pagamentos e gráficos">

> As imagens usam dados de exemplo.

## Sobre o projeto

Criei o Finly para organizar as minhas próprias finanças. Eu usava vários bancos (Nubank, Inter, Banco do Brasil),
cartões com datas de fechamento diferentes, assinaturas que vencem todo mês e investimentos em fundos imobiliários,
e não encontrava um app que juntasse tudo de um jeito simples.

O Finly é um **aplicativo web instalável (PWA)**: abre no navegador, pode ser instalado no PC e no celular como um
app comum e continua funcionando sem internet. Os dados ficam no **Firebase**, então o que é lançado no celular
aparece na hora no computador.

## Funcionalidades

### Faturas do cartão
- Lista de faturas com **cartão, mês de referência, valor total e status** (aberta, fechada ou paga)
- **Detalhes** de cada fatura com todas as compras, parcelas e assinaturas que a compõem
- **Nova fatura**: lança várias compras de uma vez, copiando o que aparece no app do banco
- **Parcelas automáticas**: informando "3/10", as parcelas seguintes entram sozinhas nas próximas faturas
- Controle de **limite usado e disponível** e marcação de fatura paga (com opção de desfazer)

<table>
  <tr>
    <td width="50%"><img src="docs/prints/faturas.png" alt="Lista de faturas"></td>
    <td width="50%"><img src="docs/prints/fatura-detalhes.png" alt="Detalhes de uma fatura"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/prints/nova-fatura.png" alt="Janela de nova fatura com várias compras"></td>
  </tr>
</table>

### Fixos e assinaturas
- Netflix, internet, aluguel, salário… cadastrados uma vez e **lançados sozinhos todo mês**, no dia certo
- Podem ser pausados, ter data de término ou pular um mês específico

### Relatórios
- Gasto médio por mês, mês com mais gastos e quanto os fixos pesam no orçamento
- Gráfico de **gastos por mês** com linha de média
- Ranking de **onde você mais gasta**, com porcentagem e média mensal por categoria
- **Faturas por cartão** mês a mês e evolução do dinheiro **guardado e investido**
- **Limites de gasto** por categoria, com alerta quando passa do limite

<img src="docs/prints/relatorios.png" alt="Tela de relatórios">

### Patrimônio
- **Caixinhas** com meta, prazo e quanto guardar por mês para chegar lá; a reserva de emergência mostra quantos meses de despesas ela cobre
- **Fundos imobiliários** com cotação em tempo real (API da brapi.dev), preço médio, resultado e gráfico de dividendos

<table>
  <tr>
    <td width="50%"><img src="docs/prints/caixinhas.png" alt="Caixinhas com metas"></td>
    <td width="50%"><img src="docs/prints/fundos.png" alt="Carteira de fundos imobiliários"></td>
  </tr>
</table>

### E também
- **Importação de extratos** OFX e CSV (Nubank, Inter, BB e outros), com categoria sugerida automaticamente e detecção de transferências entre as próprias contas
- **Login** com conta Google ou e-mail e senha, com confirmação de e-mail e recuperação de senha
- **Backup em CSV** e opção de apagar todos os dados
- **Tema escuro**, layout responsivo e barra inferior no celular adaptada a cada aparelho

<table>
  <tr>
    <td width="33%"><img src="docs/prints/celular-inicio.png" alt="Início no celular"></td>
    <td width="33%"><img src="docs/prints/celular-faturas.png" alt="Faturas no celular"></td>
    <td width="33%"><img src="docs/prints/login.png" alt="Tela de login"></td>
  </tr>
</table>

## Tecnologias

| Parte | Tecnologia |
|---|---|
| Interface | HTML, CSS e JavaScript puro (módulos ES), sem framework e sem etapa de build |
| Gráficos e ícones | SVG desenhado no próprio código |
| Login | Firebase Authentication (Google e e-mail/senha) |
| Banco de dados | Cloud Firestore, com cache offline e sincronização em tempo real |
| Hospedagem | Firebase Hosting |
| App instalável | PWA: manifest e service worker |
| Cotações da B3 | [brapi.dev](https://brapi.dev) |

### Decisões do projeto
- **Sem framework**: o código é JavaScript simples, dividido em arquivos pequenos por tela, para ser fácil de ler e manter.
- **Segurança no servidor**: as regras do Firestore garantem que cada usuário só lê e grava a própria pasta, e só depois de confirmar o e-mail. As senhas ficam com o Firebase Authentication, nunca no app.
- **Offline primeiro**: o Firestore guarda os dados no aparelho e envia as mudanças quando a internet volta.
- **Cálculos separados da tela**: saldos, faturas e médias ficam em `calculos.js`, sem mexer no HTML.

## Estrutura do código

```
finly/
├── firebase.json          configuração da hospedagem
├── firestore.rules        regras de segurança do banco
└── public/                tudo que vai para o site
    ├── index.html         estrutura das telas
    ├── estilo.css         visual (tema escuro)
    ├── config.js          configuração do projeto Firebase
    ├── manifest.webmanifest   nome e ícone do app instalado
    ├── sw.js              modo offline (service worker)
    └── js/
        ├── app.js             navegação e conexão com o banco
        ├── calculos.js        saldos, faturas, médias
        ├── banco-de-dados.js  tudo que grava ou apaga no Firestore
        ├── lancamento.js      janela de novo/editar lançamento
        ├── importar.js        importação de extratos OFX e CSV
        ├── login.js           login, cadastro e recuperação de senha
        └── telas/             um arquivo por tela (início, relatórios, faturas,
                               nova fatura, fixos, bancos e cartões, caixinhas,
                               fundos, configurações)
```

### Dados no Firestore

```
users/{uid}/lancamentos/{id}   receitas, despesas e transferências
users/{uid}/contas/{id}        bancos, cartões, caixinhas e a conta dos fundos
users/{uid}/recorrentes/{id}   fixos e assinaturas
users/{uid}/ativos/{TICKER}    fundos imobiliários
users/{uid}/config/...         limites, perfil e categorias
```

## Como rodar

O projeto não tem dependências nem etapa de build: são arquivos estáticos.

1. Crie um projeto no [Firebase](https://console.firebase.google.com) e ative **Authentication** (Google e E-mail/senha) e **Firestore**.
2. Coloque a configuração do seu projeto em `public/config.js`.
3. Para testar no computador, sirva a pasta `public` com qualquer servidor local, por exemplo:
   ```bash
   npx serve public
   ```
4. Para publicar (com a [Firebase CLI](https://firebase.google.com/docs/cli) instalada e logada):
   ```bash
   firebase deploy --only hosting,firestore:rules
   ```

> Ao publicar uma nova versão, aumente o número do cache em `public/sw.js` (ex.: `finly-v18` → `finly-v19`) para os aparelhos baixarem os arquivos novos.

## Autor

Feito por **Bruno Forato** · [GitHub](https://github.com/brunoforatoo)
