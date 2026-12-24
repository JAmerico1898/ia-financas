// Tabelas do módulo. Só comandos que podem ser repetidos sem apagar nada.
export const CHAT = `
CREATE TABLE IF NOT EXISTS chat_perguntas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios ON DELETE CASCADE,
  setor text NOT NULL,
  pergunta text NOT NULL,
  tipo text CHECK (tipo IN ('wiki', 'fora', 'sem-apoio')), -- null enquanto o Claude responde
  texto text NOT NULL DEFAULT '',
  paginas jsonb NOT NULL DEFAULT '[]', -- as citadas; em 'fora', a página em que o tema caberia
  avisos text[] NOT NULL DEFAULT '{}',
  criada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_perguntas_usuario ON chat_perguntas (usuario_id, setor, criada_em);
-- Uma pergunta por vez: impede pagar duas vezes por dois cliques.
CREATE UNIQUE INDEX IF NOT EXISTS chat_perguntas_uma_por_vez ON chat_perguntas (usuario_id, setor) WHERE tipo IS NULL;
`;
