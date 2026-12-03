// ==========================================================
// graficos.js
// Funções de apoio para desenhar os gráficos em SVG.
// ==========================================================

// Escolhe valores "redondos" para as linhas do gráfico (0, 25, 50, 75, 100...)
export function marcasDoEixo(minimo, maximo, quantidade) {
  const passoBruto = (maximo - minimo) / quantidade;
  const grandeza = 10 ** Math.floor(Math.log10(passoBruto || 1));
  const opcoes = [1, 2, 2.5, 5, 10].map(function (k) {
    return k * grandeza;
  });
  const passo = opcoes.find(function (k) {
    return k >= passoBruto;
  });

  const marcas = [];
  for (let valor = Math.floor(minimo / passo) * passo; ; valor += passo) {
    marcas.push(valor);
    if (valor >= maximo - 1e-9 || marcas.length > 12) {
      break;
    }
  }
  return marcas;
}

// Número curto para o eixo: 1500 -> "1,5k"
export function numeroCurto(valor) {
  if (Math.abs(valor) >= 1000) {
    return (valor / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "k";
  }
  return valor.toLocaleString("pt-BR", { maximumFractionDigits: Math.abs(valor) < 10 ? 1 : 0 });
}

// Linhas horizontais do fundo com o valor escrito à esquerda
export function linhasDeFundo(marcas, margem, largura, posicaoY, destacarZero) {
  let svg = "";
  for (const valor of marcas) {
    const y = posicaoY(valor);
    const grossa = destacarZero && valor === 0 ? 'stroke-width="1.5"' : "";
    if (destacarZero) {
      svg += `<line x1="${margem.l}" x2="${largura - margem.r}" y1="${y}" y2="${y}" stroke="var(--rule)" ${grossa}/>`;
    } else {
      svg += `<line x1="${margem.l}" x2="${largura - margem.r}" y1="${y}" y2="${y}" stroke="var(--rule)"/>`;
    }
    svg += `<text x="${margem.l - 8}" y="${posicaoY(valor) + 4}" text-anchor="end">${numeroCurto(valor)}</text>`;
  }
  return svg;
}
