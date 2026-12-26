// O release de resultados simulado, em PDF.
// PDF mínimo, com uma linha de texto por página.
export function pdf(paginas: string[]) {
  const objetos = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
  paginas.forEach((t, i) => {
    const conteudo = `BT /F1 10 Tf 20 700 Td (${t}) Tj ET`;
    objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 900 800] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`);
  });
  let texto = "%PDF-1.4\n";
  const inicios = objetos.map((o, i) => { const n = texto.length; texto += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; });
  const fim = texto.length;
  texto += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${inicios.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${fim}\n%%EOF`;
  return { name: "release-4t25.pdf", mimeType: "application/pdf", buffer: Buffer.from(texto, "latin1") };
}
export const PAGINAS = Array.from({ length: 45 }, (_, i) => `Página ${i + 1} do release de resultados do quarto trimestre de 2025.`);
PAGINAS[1] = "Receita líquida 52.073.804 em R$ mil. EBITDA ajustado de R$ 12.190 milhões no exercício.";
PAGINAS[2] = "Dívida líquida de 41.926 em R$ milhões. Dívida líquida/EBITDA de 2,6x. Capex de 10.985.";
