// Um PDF mínimo, com uma linha de texto por página.
export function pdfDeTeste(paginas: string[]): Buffer {
  const objetos = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Kids [${paginas.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] /Count ${paginas.length} >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
  paginas.forEach((t, i) => {
    const conteudo = `BT /F1 10 Tf 20 700 Td (${t}) Tj ET`;
    objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 900 800] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`);
  });
  let texto = "%PDF-1.4\n";
  const inicios = objetos.map((o, i) => { const n = texto.length; texto += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; });
  const fim = texto.length;
  texto += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${inicios.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${fim}\n%%EOF`;
  return Buffer.from(texto, "latin1");
}
