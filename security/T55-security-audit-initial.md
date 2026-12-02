# VYTRIA — Auditoria inicial de segurança da T55

Data: 2026-12-02  
Base imutável: `backup/T55-2026-12-02`  
Branch de trabalho: `security/t55-hardening-2026-12-02`  
Cloudflare Worker: `inteligencia-coletiva-projeto-preview`  
Versão Cloudflare conferida: T55 — `24bac287-9ed8-4476-80fa-d12d23346416`

## Escopo e integridade

- O conteúdo exportado do Worker Cloudflare foi comparado byte a byte com `backups/T55-2026-12-02/worker.js`: correspondência exata.
- O deployment consultado apontava a versão 55 para 100% do tráfego.
- Nenhum código de produção, configuração de produção ou dado do banco foi alterado durante esta auditoria.
- A branch atual foi criada a partir do backup T55, sem alterar `main`.

## Achados confirmados

### A1 — Tokens de conta persistidos no navegador
**Risco: alto impacto potencial; exploração depende de XSS ou comprometimento do dispositivo/navegador.**

O frontend financeiro recupera `ic_community_auth_token` de `localStorage` ou `sessionStorage`. Um script executado na origem por XSS pode ler e exfiltrar o token. O token é credencial de sessão da aplicação.

Evidência observada:
- `financeiro.html` lê o token de `localStorage`/ `sessionStorage`.
- `smart-api` emite tokens com 32 bytes aleatórios, persiste somente SHA-256 no banco e define expiração de 30 dias.
- `smart-api` valida hash e expiração no backend.

A emissão forte do token é positiva, mas não elimina o risco de roubo no navegador. Avaliar migração para cookie `HttpOnly; Secure; SameSite` ou autenticação Supabase Auth com validação de JWT no backend. Mudança exige migração compatível de login/sessões.

### A2 — 26 de 27 Edge Functions ativas estão com `verify_jwt=false`
**Risco: alto impacto potencial; não é prova isolada de acesso anônimo.**

O inventário retornou 27 funções ativas; 26 não exigem a validação JWT da plataforma. As rotas principais observadas implementam autenticação própria com token de conta no corpo da requisição e hash no banco. Isso transfere toda a segurança para cada handler e aumenta a superfície de erro. Também existem funções de backup ativas.

Ações:
- Mapear cada função ativa e seus consumidores.
- Confirmar autenticação independente em todas as funções, inclusive backups.
- Migrar rotas de usuário para JWT verificado ou middleware central de autenticação, mantendo exceções justificadas para webhooks/serviços.
- Desativar funções de backup somente depois de confirmar que não há dependências e com plano de reversão.

### A3 — Ausência de limitação de uso na API de IA de preview
**Risco: médio/alto para abuso de recursos e custos.**

A T55 chama `ic-ai-api-preview`. A função valida token de conta, limita o tamanho da pergunta e mantém allowlist de ações e origens — controles positivos. Não foi localizado rate limit por conta/IP na função. Um usuário autenticado comprometido pode gerar chamadas repetidas aos provedores de IA e aumentar custos/consumo.

Ações:
- Limites por conta e janela de tempo, com limites globais e respostas 429.
- Limite de tamanho do corpo HTTP, timeout e limites de concorrência.
- Quotas separadas por modo rápido/long e por provedor.
- Não confiar apenas em limites do frontend.

### A4 — Cabeçalhos de segurança incompletos no Worker
**Risco: médio; precisa de validação de compatibilidade.**

O Worker retorna `X-Content-Type-Options: nosniff` e `Referrer-Policy: strict-origin-when-cross-origin`, mas não inclui Content-Security-Policy, proteção contra framing (`frame-ancestors`/X-Frame-Options) nem Permissions-Policy no código observado.

Ações:
- Inventariar scripts, estilos, imagens e conexões externas.
- Criar CSP em modo Report-Only primeiro; analisar violações e depois aplicar política restritiva.
- Adicionar proteção contra framing e Permissions-Policy sem quebrar login, integrações ou páginas.

### A5 — RLS: todas as 52 tabelas públicas estão com RLS ativado
**Resultado: positivo, com ressalvas.**

O inventário confirmou RLS ativo em 52/52 tabelas do schema public. O advisor reportou 12 tabelas com RLS ativo e sem policies. Isso resulta em negação padrão de acesso direto para roles sujeitas a RLS; não classificar essas 12 ocorrências automaticamente como vazamento.

A maior parte das tabelas de aplicação tem policy explícita `deny_direct_client_access` para `anon` e `authenticated`. A aplicação usa service role nas Edge Functions, que ignora RLS; portanto, a autorização por conta precisa ser aplicada corretamente em cada handler.

### A6 — Função SECURITY DEFINER revisada
`public.ic_ai_memory_decide` está marcada SECURITY DEFINER e usa search_path `public`, mas o ACL consultado concede EXECUTE somente a `postgres` e `service_role`; `anon` e `authenticated` não têm EXECUTE. Não foi encontrada exposição direta a clientes nessa verificação. Revisar a função e fixar search_path seguro antes de qualquer ampliação de permissões.

## Controles positivos observados

- Tokens de conta gerados com `crypto.getRandomValues` (32 bytes) e armazenados como hash SHA-256.
- Expiração e validação server-side dos tokens nas funções principais verificadas.
- `smart-api` aplica bloqueio após tentativas de senha incorretas.
- `ic-ai-api-preview` valida a conta antes de processar a solicitação, valida o vínculo da sessão com a conta e restringe ações aceitas.
- O Worker não contém a chave service_role no código estático analisado.
- A T55 e o backup conferem exatamente.

## Próximas tarefas na branch de segurança

1. Completar inventário de todas as 27 Edge Functions, incluindo backups e funções não chamadas pela T55.
2. Auditar cada handler que usa service_role para confirmar que a conta é derivada exclusivamente de credencial validada e que toda consulta/alteração é escopada pelo ID autenticado.
3. Criar testes negativos entre duas contas (A não lê/altera dados de B), sem usar dados reais.
4. Implementar rate limit e limites de payload na API de IA.
5. Preparar migração de sessão para cookie HttpOnly ou JWT Supabase, com plano de transição.
6. Preparar CSP Report-Only e cabeçalhos adicionais no Worker.
7. Executar testes em Cloudflare Preview e Supabase de desenvolvimento; não publicar em produção sem autorização explícita.

## Limitações desta auditoria inicial

- Análise estática e consultas de metadados; ainda não foram executados testes de invasão controlados.
- Não foi demonstrada exploração de dados entre contas.
- O status `verify_jwt=false` é um indicador de atenção, não prova automática de endpoint aberto quando existe autenticação própria.
- Nenhuma correção foi aplicada nesta etapa.


## Complemento após inspeção das funções de backup

- Foram inspecionadas as 15 Edge Functions de backup ativas. Todas as 15 verificadas exigem `auth_token`, calculam hash SHA-256, verificam expiração e fazem escopo por conta nas consultas analisadas.
- Isso reduz o risco de acesso anônimo direto, mas manter cópias de funções ativas amplia a superfície de ataque e dificulta saber qual versão está em uso. Recomenda-se manter apenas as funções necessárias, após confirmar dependências e preparar reversão.
- A função chamada pela página `/assistente.html` na T55 é `ic-ai-api-preview` (versão 12), não `ic-ai-api`. Ela valida o token de conta, exige sessão vinculada à conta, restringe a allowlist de ações e aplica allowlist de origens. Não foi encontrado rate limit por conta/IP.
- O chat de `/assistente.html` usa `textContent` para inserir o conteúdo das mensagens; portanto, essa renderização específica não demonstrou injeção HTML. A revisão de XSS deve continuar nas demais telas e campos.
- O endpoint financeiro principal chamado pela T55 é `smart-api`; ele usa token aleatório de 32 bytes, hash SHA-256, expiração de 30 dias e bloqueio após cinco tentativas de senha por 15 minutos.

## Correções preparadas na branch de segurança — 2026-12-02

As seguintes alterações foram feitas somente nos snapshots de código desta branch; não houve deploy no Supabase nem alteração do Worker T55 em produção:

- `vytria-finance-api`: removido CORS curinga; respostas passam a refletir somente origens explicitamente permitidas e a rejeitar origens não autorizadas.
- `pluggy-connect-token` e `pluggy-register-item`: removido CORS curinga; mantida validação de origem e autenticação por token VYTRIA, com cabeçalhos CORS dinâmicos.
- `pluggy-connect`: endpoint legado não autenticado desativado com HTTP 410. O fluxo usado pelo Worker T55 é `pluggy-connect-token`, que valida a sessão da conta.
- Não foram alteradas credenciais, tabelas, policies, segredos ou dados.

### Itens ainda pendentes — não declarar resolvidos

1. Rate limit distribuído para `ic-ai-api-preview` e APIs financeiras: requer desenho de quota atômica no banco/serviço, limites por conta e IP e testes de concorrência. Limite em memória de uma instância não seria proteção suficiente.
2. Token no armazenamento do navegador: migrar para sessão segura HttpOnly exige mudança coordenada de login, renovação, logout e chamadas do frontend; não fazer troca parcial que bloqueie usuários.
3. CSP, frame protection e Permissions-Policy no Worker: precisa inventário de dependências e validação em Report-Only para não quebrar scripts/integrações.
4. Testes reais A/B de isolamento: ainda não executados; exigem contas fictícias e ambiente de Preview.
5. Compilação/testes automatizados das funções alteradas e revisão funcional antes de deploy.

**Status:** correções preparadas em branch isolada; ainda não validadas em runtime e não implantadas. Nenhuma correção deve ser considerada ativa na aplicação até passar por testes e deploy autorizado.
