import { COMPARAVEIS } from "./esquemas/comparaveis.ts";
import { CONTRATO } from "./esquemas/contrato.ts";
import { CHAT } from "./esquemas/chat.ts";
import { SKILL } from "./esquemas/skill.ts";
import { APP } from "./esquemas/app.ts";
import { CEREBRO } from "./esquemas/cerebro.ts";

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
-- comprometido = custo das chamadas encerradas + reservas em aberto
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS limite numeric(10, 6) NOT NULL DEFAULT 10 CHECK (limite >= 0),
  ADD COLUMN IF NOT EXISTS comprometido numeric(10, 6) NOT NULL DEFAULT 0;
-- O gasto fica quando o aluno é removido, mas sem ligação com ele.
CREATE TABLE IF NOT EXISTS chamadas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid REFERENCES usuarios ON DELETE SET NULL,
  trilha text NOT NULL CHECK (trilha IN ('cobertura', 'skill', 'app')),
  etapa text NOT NULL,
  estado text NOT NULL DEFAULT 'reservada' CHECK (estado IN ('reservada', 'concluida', 'falhou', 'interrompida', 'perdida')),
  reserva numeric(10, 6) NOT NULL,
  custo numeric(10, 6) NOT NULL DEFAULT 0,
  entrada int NOT NULL DEFAULT 0,
  escrita int NOT NULL DEFAULT 0,
  leitura int NOT NULL DEFAULT 0,
  saida int NOT NULL DEFAULT 0,
  raciocinio int NOT NULL DEFAULT 0,
  buscas int NOT NULL DEFAULT 0,
  criada_em timestamptz NOT NULL DEFAULT now(),
  encerrada_em timestamptz
);
CREATE INDEX IF NOT EXISTS chamadas_usuario ON chamadas (usuario_id);
-- O setor faz parte da chave: trocar de setor não apaga as páginas do anterior.
CREATE TABLE IF NOT EXISTS paginas (
  usuario_id uuid NOT NULL REFERENCES usuarios ON DELETE CASCADE,
  setor text NOT NULL,
  chave text NOT NULL,
  prompt text,
  versao int, -- a versão em uso; null enquanto a página não tem texto
  conclusao text NOT NULL DEFAULT '',
  estado text NOT NULL DEFAULT 'revisao' CHECK (estado IN ('revisao', 'aprovada')),
  gerando_ate timestamptz, -- trava contra gerar a mesma página duas vezes; vence se o servidor cair
  PRIMARY KEY (usuario_id, setor, chave)
);
CREATE TABLE IF NOT EXISTS versoes (
  usuario_id uuid NOT NULL,
  setor text NOT NULL,
  chave text NOT NULL,
  numero int NOT NULL,
  origem text NOT NULL CHECK (origem IN ('gerar', 'revisar', 'pesquisar', 'editar')),
  texto text NOT NULL,
  fontes jsonb NOT NULL,
  criada_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, setor, chave, numero),
  FOREIGN KEY (usuario_id, setor, chave) REFERENCES paginas ON DELETE CASCADE
);
${COMPARAVEIS}${CONTRATO}${CHAT}${SKILL}${APP}${CEREBRO}`;
