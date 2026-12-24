// Tabelas do módulo. Só comandos que podem ser repetidos sem apagar nada.
export const SKILL = `
-- Uma skill ativa por aluno. Apagar a linha apaga o resto.
CREATE TABLE IF NOT EXISTS skills (
  usuario_id uuid PRIMARY KEY REFERENCES usuarios ON DELETE CASCADE,
  tarefa text NOT NULL,
  entra text NOT NULL,
  sai text NOT NULL,
  confere text NOT NULL,
  prompt text, -- o pedido que transforma o trabalho em skill, como o aluno o deixou
  versao int, -- a versão em uso do SKILL.md; null enquanto ele não foi escrito
  conclusao text NOT NULL DEFAULT '',
  aprovada boolean NOT NULL DEFAULT false,
  fazendo text, -- a chamada em andamento
  gerando_ate timestamptz -- trava contra pagar duas vezes; vence se o servidor cair
);
-- O passo 2: o primeiro resultado e um a mais por correção.
CREATE TABLE IF NOT EXISTS skill_resultados (
  usuario_id uuid NOT NULL REFERENCES skills ON DELETE CASCADE,
  numero int NOT NULL,
  caso text NOT NULL,
  correcao text, -- null quando a tarefa foi feita do zero
  texto text NOT NULL,
  fontes jsonb NOT NULL,
  PRIMARY KEY (usuario_id, numero)
);
CREATE TABLE IF NOT EXISTS skill_versoes (
  usuario_id uuid NOT NULL REFERENCES skills ON DELETE CASCADE,
  numero int NOT NULL,
  origem text NOT NULL CHECK (origem IN ('escrever', 'mudar', 'editar')),
  texto text NOT NULL,
  criada_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, numero)
);
-- Cada teste vale para uma versão do SKILL.md. "com" ou "sem" fica null se só um lado foi feito.
CREATE TABLE IF NOT EXISTS skill_testes (
  usuario_id uuid NOT NULL,
  numero int NOT NULL,
  versao int NOT NULL,
  caso text NOT NULL,
  com jsonb,
  sem jsonb,
  itens jsonb NOT NULL,
  marcas jsonb NOT NULL, -- uma por item: 'passou', 'falhou' ou null
  comparacao text CHECK (comparacao IN ('melhor', 'igual', 'pior')),
  PRIMARY KEY (usuario_id, numero),
  FOREIGN KEY (usuario_id, versao) REFERENCES skill_versoes (usuario_id, numero) ON DELETE CASCADE
);
`;
