// "Antes dizia X, agora diz Y": texto contra texto, linha por linha, sem o Claude.
export type Diferenca = { tipo: "igual" | "mudou" | "entrou" | "saiu"; antes: string; depois: string };

const MAXIMO_DE_CASAS = 4_000_000; // da tabela da comparação; acima disso, o miolo inteiro conta como mudado

// O número da citação muda quando outra entra antes: não é mudança de texto.
export const semMarcadores = (t: string) => t.replace(/[ \t]*\[\d+\](?!\()/g, "");

// Juntar os "antes", menos os de "entrou", devolve o texto anterior; os "depois", menos os de "saiu", o novo.
export function comparar(antes: string, depois: string): Diferenca[] {
  const a = antes.split("\n"), b = depois.split("\n");
  const x = a.map((l) => semMarcadores(l).trimEnd()), y = b.map((l) => semMarcadores(l).trimEnd());
  let inicio = 0, fimA = a.length, fimB = b.length;
  while (inicio < fimA && inicio < fimB && x[inicio] === y[inicio]) inicio++;
  while (fimA > inicio && fimB > inicio && x[fimA - 1] === y[fimB - 1]) { fimA--; fimB--; }

  // Maior sequência comum do miolo: tabela[i][j] é o tamanho dela a partir da linha i de um e j do outro.
  const n = fimA - inicio, m = fimB - inicio, cabe = n * m <= MAXIMO_DE_CASAS;
  const tabela = new Uint32Array(cabe ? (n + 1) * (m + 1) : 0);
  const casa = (i: number, j: number) => i * (m + 1) + j;
  if (cabe) for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    tabela[casa(i, j)] = x[inicio + i] === y[inicio + j] ? tabela[casa(i + 1, j + 1)] + 1 : Math.max(tabela[casa(i + 1, j)], tabela[casa(i, j + 1)]);

  const saida: Diferenca[] = [];
  let iguais: [string[], string[]] = [[], []], sairam: string[] = [], entraram: string[] = [];
  const fecharIguais = () => {
    if (iguais[0].length) saida.push({ tipo: "igual", antes: iguais[0].join("\n"), depois: iguais[1].join("\n") });
    iguais = [[], []];
  };
  const fecharMudancas = () => {
    if (sairam.length && sairam.length === entraram.length) sairam.forEach((l, i) => saida.push({ tipo: "mudou", antes: l, depois: entraram[i] }));
    else if (sairam.length || entraram.length) saida.push({ tipo: !entraram.length ? "saiu" : !sairam.length ? "entrou" : "mudou", antes: sairam.join("\n"), depois: entraram.join("\n") });
    sairam = []; entraram = [];
  };
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    const k = i - inicio, l = j - inicio, noMiolo = i >= inicio && (i < fimA || j < fimB);
    if (!noMiolo || (cabe && k < n && l < m && x[i] === y[j])) { fecharMudancas(); iguais[0].push(a[i++]); iguais[1].push(b[j++]); continue; }
    fecharIguais();
    if (k < n && (l >= m || !cabe || tabela[casa(k + 1, l)] >= tabela[casa(k, l + 1)])) sairam.push(a[i++]);
    else entraram.push(b[j++]);
  }
  fecharMudancas();
  fecharIguais();
  return saida;
}

// O que muda dentro de um trecho, em palavras inteiras: comeco + antes + fim, comeco + depois + fim.
export function trechoQueMudou(antes: string, depois: string): { comeco: string; antes: string; depois: string; fim: string } {
  const a = antes.split(/(?<=\s)/), b = depois.split(/(?<=\s)/);
  let i = 0, j = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  let miolo = [a.slice(i, a.length - j).join(""), b.slice(i, b.length - j).join("")];
  let fim = a.slice(a.length - j).join("");
  if (miolo.every((t) => t.endsWith(" "))) { miolo = miolo.map((t) => t.slice(0, -1)); fim = ` ${fim}`; }
  return { comeco: a.slice(0, i).join(""), antes: miolo[0], depois: miolo[1], fim };
}
