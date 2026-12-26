# Oficina de IA para Finanças

Aplicativo do curso de IA para Finanças.

## Rodar no computador, sem serviços externos

`BANCO_LOCAL=1` usa um banco na memória e grava os códigos de acesso em `.dados/emails.log`, em vez de enviar e-mail.

## Testes

- `npm test`: regras
- `npm run tipos`: tipos
- `npm run e2e`: percurso no Chrome, em três servidores: dossiê e proteção, acesso provisório e o resto. Cada arquivo usa alunos próprios

Os testes usam um Claude simulado (`testes/claude-simulado.ts`), sem custo. `testes/simultaneo.test.ts` sobe um Postgres temporário no computador.

## Gasto com o Claude

Toda chamada passa por `chamar`, em `src/lib/claude.ts`: reserva o custo máximo provável no saldo do aluno, chama e troca a reserva pelo custo real. Se a resposta cai no meio, o custo é estimado pelo que chegou. Reserva sem desfecho volta ao saldo em 10 minutos. Os preços estão em `src/lib/gasto.ts`.

## Segundo cérebro

A trilha 1. Cada aluno tem um cérebro, com tabelas próprias (`cerebro_*`). Quem propõe é o Claude; a wiki só muda com uma ação do aluno.

- `cerebro.ts` e `cerebro-modelos.ts`: os cinco modelos, o progresso e o registro.
- `fontes.ts` e `fontes-web.ts`: guardar texto, PDF e página da web. A ferramenta da API lê a página, e o app corta em 100 mil letras e avisa "texto cortado".
- `estrutura.ts`: regras e lista de páginas, que o aluno aprova.
- `escrita.ts` e `cerebro-texto.ts`: escrever, mudar, editar e aceitar páginas, com citação por bloco da fonte.
- `nova-fonte.ts`, `comparar.ts` e `revisar.ts`: plano, propostas, "antes dizia, agora diz" e revisão.
- `levar.ts`: a pasta em ZIP, com `CLAUDE.md` e três skills, e a wiki em Word.

Custo medido com o Claude real: seção 13 da spec.

## Cobertura de setor

É um dos modelos do segundo cérebro. `src/lib/guardar-na-wiki.ts` faz o que o app monta sem chamar o Claude:

- ao criar o cérebro, guarda a tabela da CVM como fonte (`cvm-2025`) e escreve a página "Números". Trocar as empresas em `/cobertura` guarda uma fonte nova e refaz a página;
- "Guardar na wiki", em Comparáveis e em Contrato, abre uma mudança com a proposta pronta. O aluno decide na tela de mudanças.

Setor e empresas ficam em `coberturas`, e bastam para o dossiê: ele funciona sem cérebro. Os endereços da wiki da versão 1 levam a `/cerebro`, menos `/wiki/dossie-<código>`.

## Exemplo da aula

É um cérebro sem dono, só para leitura, em `/cerebro/exemplo`. O professor sempre o vê; os alunos, só com `EXEMPLO_LIBERADO=1` (na Vercel desde 26/12/2026). `scripts/exemplo.ts` o monta a partir da wiki do professor, sem o Claude, e o conteúdo fica em `../exemplo/`, fora do repositório:

- `node --env-file=../prototipo/.env scripts/exemplo.ts fontes` guarda pela API as fontes que faltam, com teto de US$ 2,00 somando todas as vezes;
- `npm run exemplo -- montar` escreve `exemplo.json` e lista as citações pendentes. PDF em `../exemplo/pdfs/` vale mais que o texto da API;
- `npm run exemplo -- gravar` grava no banco de `DATABASE_URL`, no lugar do exemplo anterior.

Para ver no computador, com o banco na memória: `BANCO_LOCAL=1 EXEMPLO_LOCAL=../exemplo/exemplo.json`.

## Texto e fontes

- `src/lib/paginas.ts`: as perguntas das páginas de cobertura, o prompt do dossiê e as regras que vão sempre junto.
- `src/lib/texto.ts`: numera as fontes citadas pelo Claude e destaca frase com número e sem fonte. Em tabela, a coluna "Fonte" com citação cobre a linha inteira.
- `src/lib/links.ts`: ao salvar, marca a fonte nova cujo endereço não existe mais. Não roda com `BANCO_LOCAL=1`.
- `src/lib/wiki.ts`: gerar, revisar, editar e voltar versão do dossiê.

A geração responde aos poucos por `/wiki/[chave]/gerar` e é salva mesmo que o aluno feche a página. Os dossiês ficam ligados ao setor: trocar de setor não os apaga.

## Dossiê e Word

- `src/lib/dossie.ts`: junta as páginas aceitas do cérebro de cobertura para o dossiê, marca "(não revisado)" a seção com fonte, trecho ou número que não está nelas e monta o que vai para o Word. O dossiê é gerado e versionado à parte do cérebro, com chave `dossie-<código>`.
- `src/lib/word.ts`: converte o Markdown em Word, com os mesmos avisos "sem fonte" da tela e as fontes no fim.

Os comentários que o aluno escreveu na tela de mudanças entram no dossiê sem passar pelo Claude; sem comentários, a seção não aparece. Baixar não gasta saldo.

## Navegação

São três trilhas independentes. `src/lib/trilhas.ts` guarda a ordem das telas de cada uma; dela saem os cards do início, a barra do cabeçalho (só com os passos da trilha aberta) e os botões "Anterior" e "Próxima" (`continuidade.tsx`). Tela nova entra ali. Números, Comparáveis, Contrato e Dossiê só aparecem na barra em cobertura de setor; em "Contratos e regulação", só Contrato.

## Os outros módulos

Cada um tem as suas tabelas em `src/lib/esquemas/`, a sua tela em `src/app/` e uma função de progresso, reunidas em `src/lib/progresso.ts` para a tela inicial e o painel do professor.

- **Comparáveis** (`comparaveis*.ts`): lê o release em PDF, confere cada número no texto e monta o Excel só com fórmulas. Os indicadores de cada setor estão em `comparaveis-indicadores.ts`.
- **Contrato** (`contrato*.ts`): monta o quadro de obrigações. Linha sem número de cláusula não entra, e o aluno confere cinco sorteadas.
- **Perguntar** (`chat.ts`): responde só com as páginas do segundo cérebro (versão 2), usando o Haiku. Resposta sem página citada é descartada.
- **Minha Skill** (`skill*.ts`): escreve o `SKILL.md`, testa em outro caso, com e sem a skill, e entrega o ZIP.
- **Meu App** (`app*.ts`): do spec ao `index.html`. `app-isolado.ts` abre o app do aluno sem rede nem acesso à sessão; `app-publicar.ts` confere o GitHub e a Vercel.

O PDF é lido no navegador (`pdf.ts`); só o texto das páginas vai ao servidor.

## Dados da CVM

`npm run cvm` baixa as demonstrações de 2025 e grava `src/dados/empresas.json`. Se algo não conferir, mantém o arquivo anterior. Rode `npm test` antes de publicar.

## Cópias do banco

Feitas à mão, em momentos-chave, em um repositório privado à parte, com as instruções de restauração.

## Acesso provisório, sem e-mail

Com `CHAVE_PROVISORIA` definida, o professor entra com o e-mail dele e essa chave, de 16 caracteres ou mais, e nenhum código é enviado. A chave não abre contas de alunos; para eles, use "Gerar código" no painel. Para voltar ao código por e-mail, apague a variável, publique de novo e apague as sessões do professor na tabela `sessoes`: as já abertas valeriam por até 60 dias.

## Variáveis de ambiente

`DATABASE_URL`, `PROFESSOR_EMAIL`, `GMAIL_USUARIO`, `GMAIL_SENHA_DE_APP`, `ANTHROPIC_API_KEY`. Nunca vão para o repositório. `npm run banco` cria as tabelas e o professor no banco de `.env.producao`. Esse arquivo não pode se chamar `.env.local`: o Next.js o leria, e os testes atingiriam o banco real.
