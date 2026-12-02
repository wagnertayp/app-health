# Publicação da OCTO na Heroku

A configuração foi preparada para um **aplicativo Heroku por conta**, com um único processo HTTP (`web`) para API e interface, Neon PostgreSQL e Google Cloud Storage privado. A publicação não é feita por este projeto; o destino ainda requer as configurações e credenciais abaixo.

## Antes da primeira publicação

### Evitar tentativas com uma variável faltando por vez

Ao publicar um aplicativo existente por Git/GitHub, os valores de `app.json` não devem ser considerados já cadastrados. Antes da release, abra **Settings → Config Vars** na Heroku e confira o conjunto completo abaixo:

- Valores fixos: `NODE_ENV=production`, `AUTH_DRIVER=local`, `SERVE_WEB=true`, `OBJECT_STORAGE_DRIVER=gcs`.
- Destinos: `DATABASE_URL`, `APP_BASE_URL`, `GCS_BUCKET` e `GCS_SERVICE_ACCOUNT_JSON`.
- Criptografia: `AGENT_CREDENTIALS_ENCRYPTION_KEY`, uma chave aleatória de 32 bytes gerada uma única vez com `openssl rand -base64 32`. Copie o resultado diretamente para a configuração protegida da Heroku, nunca para uma mensagem ou para o Git. Se importar credenciais existentes, preserve a chave original.
- Primeiro administrador: `ADMIN_EMAILS`, `ADMIN_EMAIL` e `ADMIN_PASSWORD`.
- Recursos opcionais: as credenciais OpenAI, Evolution e LiveKit listadas abaixo.

O preflight lista os problemas de configuração detectáveis localmente em uma única mensagem, sem imprimir os valores. Depois que estiverem corretos, ainda serão verificadas as conexões reais com GCS/Neon e a condição do banco; falhas externas podem aparecer nessa etapa.

1. Crie o aplicativo na Heroku e associe este repositório Git (diretório raiz do monorepo). A branch enviada precisa incluir `pnpm-lock.yaml`, `Procfile`, `app.json`, as migrações versionadas e todos os pacotes `lib/`, `artifacts/` e `scripts/`.
2. Use **Node 24** e o buildpack oficial `heroku/nodejs`. A versão do pnpm está fixada em `package.json`; mantenha `packageManager` e `pnpm-lock.yaml` alinhados.
3. Crie um banco **Neon vazio** e adicione a string pooled em `DATABASE_URL`. Mantenha TLS ativo. Opcionalmente, configure `MIGRATION_DATABASE_URL` com a conexão direta do **mesmo banco** para migrações; a URL pooled fica para o tráfego normal da aplicação. Se não informar a URL direta, a migração usará a principal. O preflight confirma que as duas URLs apontam ao mesmo banco e reforça `sslmode=verify-full`.
4. Crie um bucket **privado** no Google Cloud Storage, habilite faturamento se o Google exigir e crie uma conta de serviço restrita ao bucket. O fluxo precisa ler metadados/conteúdo, criar objetos e atualizar seus metadados de acesso. Configure no painel Heroku `GCS_BUCKET` e `GCS_SERVICE_ACCOUNT_JSON` (JSON integral da conta, nunca no Git); o prefixo privado padrão é `private`, alterável por `GCS_PRIVATE_PREFIX`.
5. Configure CORS do bucket para a origem exata da aplicação e de cada domínio usado pela equipe. Ajuste e mescle `scripts/src/heroku-gcs-cors.example.json` na política CORS atual do bucket; **não substitua sem revisar uma política existente**. Permita `GET`, `HEAD` e `PUT`, os cabeçalhos `Content-Type`, `Content-Length`, `ETag` e `x-goog-generation`, e um cache de preflight adequado. Não inclua origens curinga. Uploads do navegador falham se o CORS não corresponder ao domínio.
6. Defina as variáveis privadas na configuração Heroku (não em `app.json`, Git, mensagem ou código):

   | Variável | Uso |
   | --- | --- |
   | `APP_BASE_URL` | Origem HTTPS final, sem caminho; por exemplo, o domínio `herokuapp.com` ou domínio próprio. |
   | `AGENT_CREDENTIALS_ENCRYPTION_KEY` | Chave secreta de 32 bytes, como saída de `openssl rand -base64 32`. Gere uma vez e preserve; se importar credenciais criptografadas do banco atual, use a chave original. |
   | `ADMIN_EMAILS` | E-mail(s) do primeiro administrador, separados por vírgula. |
   | `ADMIN_EMAIL` | E-mail para criar o administrador inicial; deve aparecer em `ADMIN_EMAILS`. |
   | `ADMIN_PASSWORD` | Senha inicial forte de pelo menos 12 caracteres. Usada somente se nenhum administrador autorizado já existir. |
   | `OPENAI_API_KEY` | Credencial OpenAI própria para os agentes e a voz no destino. As credenciais de integração da Replit não são levadas para a Heroku. |
   | `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` | Conexão Evolution. |
   | `EVOLUTION_PUBLIC_BASE_URL` | A mesma origem HTTPS configurada em `APP_BASE_URL`, para o webhook. |
   | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Projeto LiveKit e credenciais no servidor. |

   `DATABASE_URL`, `AGENT_CREDENTIALS_ENCRYPTION_KEY`, `ADMIN_PASSWORD`, a chave JSON do GCS e as chaves de provedores são segredos. Nunca os coloque no código-fonte ou em `app.json`. `DEPLOYMENT_TARGET=heroku` é definido diretamente nos processos `release` e `web` do `Procfile`; os valores iniciais de `AUTH_DRIVER=local`, `SERVE_WEB=true` e `OBJECT_STORAGE_DRIVER=gcs` vêm do manifesto e devem permanecer ativos no painel.

7. Publique **primeiro com um Neon realmente vazio** se ainda não tiver feito a transferência dos registros. A etapa `release` interrompe a publicação em vez de sobrescrever um banco que contenha tabelas sem o histórico de migrações da OCTO. Ela aplica o esquema em transações, valida o administrador inicial e preserva uma conta existente. O primeiro administrador criado deverá trocar a senha no primeiro login.

## Preservar os dados atuais

Conectar um Neon não transfere automaticamente clientes, projetos, usuários, reuniões ou arquivos já existentes. A configuração inicial não lê nem altera o banco da preview. **Não aponte o primeiro deploy para um banco já povoado:** se ele tiver tabelas sem `octo_schema_migrations`, a etapa `release` o bloqueará deliberadamente. Planeje e valide a importação em um banco de preparação antes de apontar o domínio de produção. Para credenciais de provedores transferidas, preserve `AGENT_CREDENTIALS_ENCRYPTION_KEY`; sem a chave correspondente, reconecte esses provedores.

Os diretórios de dyno da Heroku não são armazenamento permanente. A aplicação falha no preflight se configurada para gravar anexos no disco local. O Google Cloud Storage armazena os bytes dos arquivos; o Neon guarda apenas os registros e referências. Não execute uma cópia destrutiva sobre produção sem exportação verificável, restauração testada e autorização.

## Build e esquema nas próximas versões

- O build Heroku (`heroku-postbuild`) roda typecheck e compila a SPA e API como um pacote.
- O `Procfile` inicia o pacote pela porta `PORT` atribuída pela Heroku e encerra conexões ao desligar.
- A etapa `release` executa preflight, migrações e inicialização do admin. Ela não grava arquivos duráveis e uma falha bloqueia a nova versão.
- Para alterar o esquema, edite Drizzle e rode `pnpm run db:generate`. Revise e versiona **os dois arquivos novos** em `lib/db/migrations/` (SQL e snapshot). Nunca edite uma migração que já foi aplicada. O release seguinte aplica as migrações por ordem e confere checksums.
- Não rode `db:push` durante build, inicialização ou deploy.

## Verificações locais sem credenciais de produção

```sh
pnpm run test:heroku
node scripts/src/heroku-build.mjs
pnpm run smoke:heroku
```

O primeiro comando usa chaves temporárias de teste e não conecta à Neon, à Heroku ou ao bucket. O segundo repete os comandos reais do buildpack, sem acessar o banco. O terceiro inicia o bundle de produção isolado, sem credenciais reais nem rotinas de fundo, e valida API, rota SPA e ativos. Antes de colocar o domínio real no ar, valide também no painel Heroku o resultado da release, o login inicial, leitura/gravação autenticada de um arquivo de teste e a entrega do webhook Evolution.

`BACKGROUND_JOBS_ENABLED=true` inicia a rotina do escritório e a limpeza de demos no processo web. O manifesto começa com um dyno web; se for aumentar o número de workers, mantenha em mente os serviços externos e os limites/conexões Neon.
