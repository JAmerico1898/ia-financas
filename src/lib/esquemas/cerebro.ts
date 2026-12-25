// Tabelas do módulo. Só comandos que podem ser repetidos sem apagar nada.
export const CEREBRO = `
-- Um cérebro por aluno. O exemplo do professor é o único sem dono.
CREATE TABLE IF NOT EXISTS cerebros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid UNIQUE REFERENCES usuarios ON DELETE CASCADE,
  modelo text NOT NULL CHECK (modelo IN ('cobertura', 'pesquisa', 'contratos', 'proposta', 'outro')),
  assunto text NOT NULL,
  objetivo text NOT NULL,
  regras text NOT NULL,
  estrutura_aprovada boolean NOT NULL DEFAULT false,
  exemplo boolean NOT NULL DEFAULT false,
  baixado_em timestamptz,
  fontes_revisao int NOT NULL DEFAULT 0, -- muda a cada fonte guardada: quem leu a lista antes disso lê de novo
  gerando_ate timestamptz, -- trava enquanto o Claude monta a estrutura; vence se o servidor cair
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (exemplo = (usuario_id IS NULL))
);
-- O texto em "blocos" nunca muda depois de guardado: nenhuma função do app faz UPDATE aqui.
CREATE TABLE IF NOT EXISTS cerebro_fontes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cerebro_id uuid NOT NULL REFERENCES cerebros ON DELETE CASCADE,
  slug text NOT NULL,
  titulo text NOT NULL,
  url text, -- null em PDF enviado e em texto colado
  tipo text NOT NULL CHECK (tipo IN ('oficial', 'empresa', 'artigo', 'noticia', 'anotacao', 'cvm')),
  acesso date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  resumo text NOT NULL DEFAULT '',
  blocos jsonb NOT NULL,
  cortada boolean NOT NULL DEFAULT false,
  criada_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cerebro_id, slug),
  UNIQUE (cerebro_id, url)
);
CREATE TABLE IF NOT EXISTS cerebro_paginas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cerebro_id uuid NOT NULL REFERENCES cerebros ON DELETE CASCADE,
  slug text NOT NULL,
  titulo text NOT NULL,
  pergunta text NOT NULL,
  ordem int NOT NULL,
  inicial boolean NOT NULL DEFAULT true, -- faz parte da lista aprovada no passo 3
  fontes jsonb NOT NULL DEFAULT '[]', -- os slugs das fontes que alimentam a página
  versao int, -- a versão em uso; null enquanto a página não tem texto
  estado text NOT NULL DEFAULT 'revisao' CHECK (estado IN ('revisao', 'aceita')),
  gerando_ate timestamptz, -- trava contra escrever a mesma página duas vezes; vence se o servidor cair
  UNIQUE (cerebro_id, slug)
);
-- O marcador [n] do texto aponta para citacoes[n - 1]: { fonteId, bloco }.
CREATE TABLE IF NOT EXISTS cerebro_versoes (
  pagina_id uuid NOT NULL REFERENCES cerebro_paginas ON DELETE CASCADE,
  numero int NOT NULL,
  origem text NOT NULL CHECK (origem IN ('gerar', 'revisar', 'editar', 'mudanca', 'retirada', 'resposta', 'app')),
  texto text NOT NULL,
  citacoes jsonb NOT NULL DEFAULT '[]',
  criada_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (pagina_id, numero)
);
CREATE TABLE IF NOT EXISTS cerebro_mudancas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cerebro_id uuid NOT NULL REFERENCES cerebros ON DELETE CASCADE,
  fonte_id uuid REFERENCES cerebro_fontes ON DELETE CASCADE, -- null na revisão
  tipo text NOT NULL CHECK (tipo IN ('fonte', 'revisao')),
  plano jsonb NOT NULL DEFAULT '{}', -- vazio enquanto o Claude planeja
  comentario text NOT NULL DEFAULT '',
  situacao text NOT NULL DEFAULT 'aberta' CHECK (situacao IN ('aberta', 'decidida')),
  gerando_ate timestamptz,
  criada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cerebro_mudancas_cerebro ON cerebro_mudancas (cerebro_id, criada_em);
-- Só uma mudança aberta por vez, mesmo com dois pedidos ao mesmo tempo.
CREATE UNIQUE INDEX IF NOT EXISTS cerebro_mudancas_aberta ON cerebro_mudancas (cerebro_id) WHERE situacao = 'aberta';
CREATE TABLE IF NOT EXISTS cerebro_propostas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mudanca_id uuid NOT NULL REFERENCES cerebro_mudancas ON DELETE CASCADE,
  pagina_id uuid REFERENCES cerebro_paginas ON DELETE CASCADE, -- null se for página nova; a pergunta dela está no plano
  titulo text NOT NULL,
  versao_de_partida int,
  texto text NOT NULL,
  citacoes jsonb NOT NULL DEFAULT '[]',
  situacao text NOT NULL DEFAULT 'espera' CHECK (situacao IN ('espera', 'aceita', 'recusada', 'vencida'))
);
CREATE INDEX IF NOT EXISTS cerebro_propostas_mudanca ON cerebro_propostas (mudanca_id);
-- Só recebe linhas novas. O número dá a ordem.
CREATE TABLE IF NOT EXISTS cerebro_registro (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cerebro_id uuid NOT NULL REFERENCES cerebros ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('criacao', 'fonte', 'pergunta', 'revisao', 'edicao', 'regras')),
  titulo text NOT NULL,
  linhas jsonb NOT NULL DEFAULT '[]',
  comentario text NOT NULL DEFAULT '',
  criada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cerebro_registro_cerebro ON cerebro_registro (cerebro_id, id);
`;
