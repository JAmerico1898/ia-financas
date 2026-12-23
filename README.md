# Oficina de IA para Finanças

Aplicativo do curso de IA para Finanças.

## Rodar no computador, sem serviços externos

`BANCO_LOCAL=1` usa um banco na memória e grava os códigos de acesso em `.dados/emails.log`, em vez de enviar e-mail.

## Testes

- `npm test`: regras
- `npm run tipos`: tipos
- `npm run e2e`: percurso no Chrome

## Dados da CVM

`npm run cvm` baixa as demonstrações de 2025 e grava `src/dados/empresas.json`. Se algo não conferir, mantém o arquivo anterior. Rode `npm test` antes de publicar.

## Variáveis de ambiente

`DATABASE_URL`, `PROFESSOR_EMAIL`, `GMAIL_USUARIO`, `GMAIL_SENHA_DE_APP`. Nunca vão para o repositório. `npm run banco` cria as tabelas e o professor no banco de `.env.producao`. Esse arquivo não pode se chamar `.env.local`: o Next.js o leria, e os testes atingiriam o banco real.
