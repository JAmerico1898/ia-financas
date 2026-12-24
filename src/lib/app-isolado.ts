// O app do aluno é código escrito pelo Claude: abre sem acesso à sessão, à página e à rede.
// Quatro barreiras: o sandbox do iframe, a política de conteúdo, a moldura e o roteiro que roda antes do app.

const POLITICA = [
  "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", "img-src data:", "font-src data:",
  "frame-src 'none'", "form-action 'none'", "base-uri 'none'", "webrtc 'block'",
  "require-trusted-types-for 'script'", "trusted-types default",
].join("; ");
const META = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLITICA}">`;

// O Chrome ignora "webrtc 'block'". O roteiro apaga o WebRTC e impede que o app crie outra página, onde ele existiria de novo:
// nenhum srcdoc, nenhum quadro criado, copiado ou escrito. document.write e os métodos "stream" recebem HTML em pedaços, que
// esconderiam a etiqueta proibida; o DOMParser lê XML, em que ela pode vir cifrada. O protótipo de RegExp é congelado para o
// app não adulterar a conferência.
const ROTEIRO = `<script>(() => {
  for (const n of Object.getOwnPropertyNames(window)) if (/RTC|^DOMParser$|^XSLTProcessor$/.test(n)) delete window[n];
  for (const c of [Element, ShadowRoot, Document]) for (const o of [c, c.prototype]) for (const n of Object.getOwnPropertyNames(o)) if (/^stream|Unsafe$/.test(n)) delete o[n];
  Object.freeze(RegExp.prototype);
  const texto = String, chamar = Reflect.apply, barrar = () => { throw new TypeError("Não permitido neste app"); };
  const escrita = /<(?:[^\\s<>/]*:)?(iframe|frame|object|embed|link|base|portal|fencedframe)/i, quadro = /^(?:[^]*:)?(iframe|frame|object|embed|portal|fencedframe)$/i;
  window.trustedTypes?.createPolicy("default", {
    createHTML: (html, tipo, destino) => (/^Document|srcdoc/i.test(destino) || escrita.test(html) ? barrar() : html),
    createScript: (codigo) => codigo,
  });
  const trocar = (classe, nome, conferir) => { const original = classe.prototype[nome]; classe.prototype[nome] = function (...a) { conferir(this, a); return chamar(original, this, a); }; };
  const nomeEm = (i) => (_, a) => { a[i] = texto(a[i]); if (quadro.test(a[i])) barrar(); };
  trocar(Document, "createElement", nomeEm(0));
  trocar(Document, "createElementNS", nomeEm(1));
  const nomeDe = Object.getOwnPropertyDescriptor(Element.prototype, "localName").get, buscas = [Element.prototype.querySelector, Document.prototype.querySelector, DocumentFragment.prototype.querySelector];
  const semQuadro = (no) => {
    try { if (quadro.test(chamar(nomeDe, no, []))) return barrar(); } catch (e) { if (no instanceof Element) throw e; }
    for (let i = 0; i < 3; i++) { let achou = null; try { achou = chamar(buscas[i], no, ["iframe, frame, object, embed, fencedframe"]); } catch {} if (achou) barrar(); }
  };
  trocar(Node, "cloneNode", (no) => semQuadro(no));
  trocar(Document, "importNode", (_, a) => semQuadro(a[0]));
  trocar(Document, "adoptNode", (_, a) => semQuadro(a[0]));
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
  [/(?<![-\w])(?<!\b(const|let|var)\s+)location(\.href)?\s*=(?!=)(?!\s*["'`]#)|\blocation\s*\.\s*(assign|replace)\s*\(|\bwindow\s*\.\s*open\s*\(|\bnavigation\s*\.\s*navigate\s*\(/, "desvio para outra página"],
  [/type\s*=\s*["']?password/i, "campo de senha"],
];
export const foraDosLimites = (html: string) => PROIBIDOS.find(([padrao]) => padrao.test(html))?.[1] ?? null;

// O app publicado roda sem a área isolada e sem a conferência acima, que é uma lista e pode falhar. Por isso a política vai
// gravada no próprio arquivo, antes de tudo. Outra política depois dela só poderia apertar; é retirada para não confundir.
const POLITICA_DO_ARQUIVO = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'">`;
export function comPolitica(html: string): string {
  const limpo = html.replace(/<meta\b[^>]*content-security-policy[^>]*>/gi, "");
  // Um começo que fuja do comum poderia esconder a meta em um comentário ou atributo: aí ela vem logo depois do doctype.
  const comeco = /^<!doctype html>\s*<html(\s+[\w-]+(=("[^"<>]*"|'[^'<>]*'|[\w-]+))?)*\s*>\s*<head>/i.exec(limpo) ?? /^<!doctype[^>]*>/i.exec(limpo);
  const corte = comeco?.[0].length ?? 0;
  return limpo.slice(0, corte) + POLITICA_DO_ARQUIVO + limpo.slice(corte);
}
