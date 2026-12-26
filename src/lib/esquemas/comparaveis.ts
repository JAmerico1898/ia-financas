// Tabelas do módulo. Só comandos que podem ser repetidos sem apagar nada.
export const COMPARAVEIS = `
CREATE TABLE IF NOT EXISTS comparaveis_releases (
  usuario_id uuid NOT NULL REFERENCES usuarios ON DELETE CASCADE,
  empresa text NOT NULL,
  leitura int NOT NULL DEFAULT 0, -- 0 enquanto nenhum release foi lido; muda a cada leitura
  arquivo text NOT NULL DEFAULT '',
  endereco text NOT NULL DEFAULT '',
  paginas int NOT NULL DEFAULT 0,
  pedido text NOT NULL DEFAULT '',
  lido_em timestamptz,
  lendo_ate timestamptz, -- trava contra ler o mesmo release duas vezes; vence se o servidor cair
  PRIMARY KEY (usuario_id, empresa)
);
-- O texto das páginas em que o app achou algum número (número da página e texto): vira a fonte em raw/ quando o aluno guarda na wiki.
ALTER TABLE comparaveis_releases ADD COLUMN IF NOT EXISTS textos jsonb NOT NULL DEFAULT '{}';
-- lido, pagina_lida e trecho são o que o Claude achou; valor, pagina e criterio são o que vale.
CREATE TABLE IF NOT EXISTS comparaveis_numeros (
  usuario_id uuid NOT NULL,
  empresa text NOT NULL,
  indicador text NOT NULL,
  situacao text NOT NULL CHECK (situacao IN ('pendente', 'confirmado', 'corrigido', 'descartado', 'ausente')),
  lido text NOT NULL,
  pagina_lida int, -- null: o app não achou o número no texto enviado
  trecho text NOT NULL,
  valor float8,
  pagina int,
  criterio text NOT NULL,
  conferido_em timestamptz,
  PRIMARY KEY (usuario_id, empresa, indicador),
  FOREIGN KEY (usuario_id, empresa) REFERENCES comparaveis_releases ON DELETE CASCADE,
  CHECK (situacao NOT IN ('confirmado', 'corrigido') OR (valor IS NOT NULL AND pagina IS NOT NULL))
);
-- Existe só enquanto o último Excel baixado, com tudo confirmado, continua atual.
CREATE TABLE IF NOT EXISTS comparaveis_exportacoes (
  usuario_id uuid PRIMARY KEY REFERENCES usuarios ON DELETE CASCADE,
  setor text NOT NULL,
  empresas text[] NOT NULL,
  exportado_em timestamptz NOT NULL DEFAULT now()
);
`;
