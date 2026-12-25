// Tabelas do módulo; vêm depois das do cérebro. Só comandos que podem ser repetidos sem apagar nada.
export const CHAT = `
CREATE TABLE IF NOT EXISTS chat_perguntas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios ON DELETE CASCADE,
  setor text NOT NULL, -- o id do cérebro; as linhas da versão 1 têm o setor e ficam sem uso
  pergunta text NOT NULL,
  tipo text CHECK (tipo IN ('wiki', 'fora', 'sem-apoio')), -- null enquanto o Claude responde
  texto text NOT NULL DEFAULT '',
  paginas jsonb NOT NULL DEFAULT '[]', -- as citadas; em 'fora', a página em que o tema caberia
  avisos text[] NOT NULL DEFAULT '{}',
  criada_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE chat_perguntas ADD COLUMN IF NOT EXISTS citacoes jsonb NOT NULL DEFAULT '[]'; -- o marcador [n] do texto aponta para citacoes[n - 1]
ALTER TABLE chat_perguntas ADD COLUMN IF NOT EXISTS pagina_id uuid REFERENCES cerebro_paginas ON DELETE SET NULL; -- a página em que a resposta foi guardada
CREATE INDEX IF NOT EXISTS chat_perguntas_usuario ON chat_perguntas (usuario_id, setor, criada_em);
-- Uma pergunta por vez: impede pagar duas vezes por dois cliques.
CREATE UNIQUE INDEX IF NOT EXISTS chat_perguntas_uma_por_vez ON chat_perguntas (usuario_id, setor) WHERE tipo IS NULL;
`;
