export const ESQUEMA = `
CREATE TABLE IF NOT EXISTS usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  papel text NOT NULL DEFAULT 'aluno' CHECK (papel IN ('aluno', 'professor')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  ultimo_acesso timestamptz
);
CREATE TABLE IF NOT EXISTS codigos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES usuarios ON DELETE CASCADE,
  hash text NOT NULL,
  origem text NOT NULL CHECK (origem IN ('email', 'professor')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  expira_em timestamptz NOT NULL,
  tentativas int NOT NULL DEFAULT 0,
  encerrado boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS codigos_usuario ON codigos (usuario_id, criado_em);
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS hora_inicio timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS pedidos_na_hora int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dia_inicio timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS pedidos_no_dia int NOT NULL DEFAULT 0;
ALTER TABLE codigos ADD COLUMN IF NOT EXISTS navegador_hash text;
CREATE TABLE IF NOT EXISTS sessoes (
  token_hash text PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES usuarios ON DELETE CASCADE,
  expira_em timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS coberturas (
  usuario_id uuid PRIMARY KEY REFERENCES usuarios ON DELETE CASCADE,
  setor text NOT NULL,
  empresas text[] NOT NULL CHECK (cardinality(empresas) BETWEEN 3 AND 6),
  criada_em timestamptz NOT NULL DEFAULT now()
);
`;
