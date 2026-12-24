// O app do aluno é código escrito pelo Claude: abre sem acesso à sessão, à página e à rede.
// Quatro barreiras: o sandbox do iframe, a política de conteúdo, a moldura e o roteiro que roda antes do app.

const POLITICA = [
  "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", "img-src data:", "font-src data:",
  "frame-src 'none'", "form-action 'none'", "base-uri 'none'",
  "require-trusted-types-for 'script'", "trusted-types default",
].join("; ");
const META = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLITICA}">`;

// A política não cobre WebRTC. O roteiro o apaga e impede que o app crie outra página, onde ele existiria de novo.
// document.write e os métodos "stream" recebem HTML em pedaços, que esconderiam a etiqueta proibida.
const ROTEIRO = `<script>(() => {
  for (const n of Object.getOwnPropertyNames(window)) if (/RTC/.test(n)) delete window[n];
  for (const c of [Element, ShadowRoot, Document]) for (const o of [c, c.prototype]) for (const n of Object.getOwnPropertyNames(o)) if (/^stream|Unsafe$/.test(n)) delete o[n];
  const proibida = /<(iframe|frame|object|embed|link|base|portal|fencedframe)/i;
  window.trustedTypes?.createPolicy("default", {
    createHTML: (html, tipo, destino) => { if (/^Document/.test(destino) || proibida.test(html)) throw new TypeError("Não permitido neste app"); return html; },
    createScript: (codigo) => codigo,
  });
  addEventListener("click", (e) => { const a = e.composedPath().find((x) => x.localName === "a"); if (a && !/^#/.test(a.getAttribute("href") ?? "#")) e.preventDefault(); }, true);
})()</script>`;

// O HTML do app não passa pelo roteiro: suas etiquetas proibidas viram texto aqui.
const semEtiquetas = (html: string) => html.replace(/<(?=(iframe|frame|object|embed|link|base|portal|fencedframe))/gi, "&lt;").replace(/http-equiv/gi, "data-http-equiv");
const atributo = (texto: string) => texto.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

// O app fica dentro de uma moldura escrita aqui. É a política da moldura que impede o app de navegar para fora,
// e o app não alcança a moldura. A política repetida na frente do app só pode ficar mais rígida, nunca ser anulada.
export const documentoIsolado = (html: string) => `<!DOCTYPE html><html lang="pt-BR">${META}<title>Área isolada</title><style>html, body, iframe { margin: 0; border: 0; width: 100%; height: 100%; display: block }</style><iframe title="App" sandbox="allow-scripts" srcdoc="${atributo(`<!DOCTYPE html>${META}${ROTEIRO}${semEtiquetas(html)}`)}"></iframe></html>`;

// Recusa o que o app não pode ter. A área isolada já bloqueia; aqui o motivo é o app publicado, que roda sem ela.
const PROIBIDOS: [RegExp, string][] = [
  [/<(iframe|frame|object|embed|link|base|portal|fencedframe)\b/i, "outra página ou outro arquivo dentro do app"],
  [/<script[^>]*\ssrc\s*=/i, "código de outro arquivo"],
  [/\b(fetch|sendBeacon|importScripts)\s*\(|\b(XMLHttpRequest|WebSocket|WebTransport|EventSource|RTCPeerConnection)\b|\bimport\s*\(/, "acesso à internet"],
  [/\b(src|srcset|poster)\s*=\s*["']?\s*(https?:)?\/\/|url\(\s*["']?\s*(https?:)?\/\/|@import\b/i, "imagem, fonte ou estilo de outro site"],
  [/http-equiv\s*=\s*["']?\s*refresh/i, "desvio para outra página"],
  [/type\s*=\s*["']?password/i, "campo de senha"],
];
export const foraDosLimites = (html: string) => PROIBIDOS.find(([padrao]) => padrao.test(html))?.[1] ?? null;
