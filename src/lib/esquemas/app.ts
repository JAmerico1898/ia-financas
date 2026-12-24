// Tabelas do módulo. Só comandos que podem ser repetidos sem apagar nada.
export const APP = `
-- Um app por aluno. "revisao" muda a cada gravação: quem está com a tela velha não apaga o que mudou.
CREATE TABLE IF NOT EXISTS apps (
  usuario_id uuid PRIMARY KEY REFERENCES usuarios ON DELETE CASCADE,
  revisao int NOT NULL DEFAULT 0,
  ideia text NOT NULL DEFAULT '',
  dados text NOT NULL DEFAULT '', -- cópia da tabela da cobertura, se o aluno quis levá-la
  perguntas jsonb NOT NULL DEFAULT '[]',
  pronta boolean NOT NULL DEFAULT false, -- a ideia não precisa de mais perguntas
  recusa jsonb,
  spec text NOT NULL DEFAULT '', -- seções 1 a 5; a 6 são os critérios
  criterios jsonb NOT NULL DEFAULT '[]',
  criterios_aprovados boolean NOT NULL DEFAULT false,
  plano text NOT NULL DEFAULT '',
  plano_aprovado boolean NOT NULL DEFAULT false,
  html text NOT NULL DEFAULT '',
  versao int NOT NULL DEFAULT 0, -- 0 enquanto o app não foi construído
  conclusao text NOT NULL DEFAULT '',
  aprovado boolean NOT NULL DEFAULT false,
  caminho text CHECK (caminho IN ('A', 'B')),
  tela int NOT NULL DEFAULT 1,
  repositorio text NOT NULL DEFAULT '',
  site text NOT NULL DEFAULT '',
  publicado_em timestamptz,
  gerando_ate timestamptz -- trava contra pagar duas vezes; vence se o servidor cair
);
`;
