// Tabelas do módulo. Só comandos que podem ser repetidos sem apagar nada.
export const CONTRATO = `
-- Um contrato por aluno: anexar outro substitui o anterior. O nome fica vazio enquanto não há quadro pronto.
CREATE TABLE IF NOT EXISTS contratos (
  usuario_id uuid PRIMARY KEY REFERENCES usuarios ON DELETE CASCADE,
  nome text,
  total_de_paginas int NOT NULL DEFAULT 0,
  resumo jsonb NOT NULL DEFAULT '[]',
  nao_diz jsonb NOT NULL DEFAULT '[]',
  paginas jsonb NOT NULL DEFAULT '{}', -- número e texto só das páginas citadas, para mostrar os trechos e servir de fonte na wiki
  aviso text,
  exportado_em timestamptz, -- volta a null quando o quadro muda
  gerando_ate timestamptz -- trava contra pagar duas vezes; vence se o servidor cair
);
CREATE TABLE IF NOT EXISTS contrato_linhas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES usuarios ON DELETE CASCADE,
  secao text NOT NULL CHECK (secao IN ('quadro', 'preco', 'desempenho')),
  ordem int NOT NULL,
  sorteio int NOT NULL, -- posição no sorteio: conferem-se as cinco primeiras linhas do quadro
  texto text NOT NULL,
  quem text NOT NULL,
  prazo text NOT NULL,
  consequencia text NOT NULL,
  clausula text NOT NULL CHECK (clausula <> ''),
  pagina int,
  conferencia text CHECK (conferencia IN ('confere', 'nao-confere')),
  corrigida boolean NOT NULL DEFAULT false,
  versao int NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS contrato_linhas_usuario ON contrato_linhas (usuario_id);
`;
