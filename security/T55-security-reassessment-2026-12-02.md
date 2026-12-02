# VYTRIA — Reavaliação de segurança após auditoria T55

Data: 2026-12-02  
Repositório: Jhezuis/inteligencia-coletiva-app  
Branch avaliada: security/t55-hardening-2026-12-02  
PR: #2 (draft; não mesclado)  
Produção: Worker T55 permanece fora desta branch; nenhuma publicação foi feita durante esta reavaliação.

## 1. Veredito executivo

**A VYTRIA ainda não pode ser classificada como totalmente segura ou pronta para produção financeira.**

Há controles positivos importantes: RLS ativo nas 52 tabelas públicas verificadas; tokens aleatórios com hash no banco nas rotas principais; expiração e validação server-side; bloqueio após tentativas incorretas de senha; validação de conta e sessão na API de IA; e ausência de CORS curinga nos endpoints corrigidos nesta branch.

Mas os riscos principais continuam presentes ou sem validação suficiente:
- token de autenticação e cópias de contas salvas continuam acessíveis via JavaScript em localStorage;
- não foi localizado rate limit distribuído na API ic-ai-api-preview;
- cabeçalhos CSP, frame protection e Permissions-Policy ainda não foram implementados/validados no Worker;
- testes de isolamento entre duas contas ainda não foram executados;
- correções CORS/Pluggy estão apenas na branch, não implantadas;
- compilação e testes runtime das funções alteradas ainda não foram comprovados.

**Classificação atual: segurança parcialmente reforçada em código de branch, com pendências altas. Não declarar “problemas resolvidos”.**

## 2. Estado verificado nesta reavaliação

### Supabase Security Advisor
Consulta atual ao projeto principal mnbwfmqgaejhfkghqsop retornou verificação de segurança concluída e 12 achados informativos rls_enabled_no_policy:
- colors
- ic_ai_conversation_messages
- ic_ai_institutional_knowledge
- ic_community_account_follows
- ic_community_post_comments
- ic_fin_import_batches
- ic_fin_income
- ic_fin_instruments
- ic_fin_portfolios
- ic_fin_transactions
- vytria_pluggy_connections
- vytria_pluggy_resources

O achado indica RLS habilitado sem policies explícitas. Isso normalmente nega acesso direto às roles sujeitas a RLS; não é, isoladamente, evidência de vazamento. É necessário confirmar grants, exposição pela Data API, views e caminhos via Edge Functions com service_role. Documentação: https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy

### API de IA — ic-ai-api-preview
- A função valida token de conta e sessão vinculada à conta antes de acessar dados privados nos fluxos inspecionados.
- A identidade da conta autenticada é usada como escopo das consultas observadas.
- Há limite de tamanho de pergunta de 20.000 caracteres.
- Não foi localizado rate limit por conta/IP ou quota distribuída no código revisado.
- A validação de origem CORS nesta branch não substitui autenticação: clientes não-browser podem omitir Origin.
- É necessária bateria de testes negativos A/B para provar isolamento.

### API financeira — smart-api e financeiro.html
- smart-api gera token com crypto.getRandomValues, armazena hash SHA-256 e define expiração de 30 dias.
- O backend valida o hash e a expiração.
- Há bloqueio de autenticação após cinco tentativas incorretas por 15 minutos nos fluxos examinados.
- O frontend ainda lê e grava ic_community_auth_token em localStorage/sessionStorage.
- A opção “lembrar conta” guarda tokens em vytria_saved_accounts no localStorage e permite restaurá-los por JavaScript. Isso amplia o impacto potencial de XSS ou comprometimento do dispositivo.
- A migração para cookie HttpOnly/Secure/SameSite ou sessão JWT verificada precisa ser coordenada entre login, renovação, logout, troca de conta, APIs e páginas; não fazer alteração parcial.

### RLS e funções privilegiadas
- A auditoria inicial registrou RLS ativo em 52/52 tabelas públicas.
- A função public.ic_ai_memory_decide foi previamente verificada com EXECUTE concedido somente a postgres/service_role; repetir a verificação após qualquer mudança de ACL.
- Funções Edge com verify_jwt=false precisam de autenticação própria rigorosa; o flag isolado não comprova acesso anônimo, mas exige inventário completo.
- Rotas que usam service_role devem validar a identidade no servidor e filtrar cada consulta/alteração pela conta autenticada.

### CORS e Pluggy — branch de segurança
- CORS curinga removido de vytria-finance-api, pluggy-connect-token e pluggy-register-item.
- pluggy-connect legado foi alterado para responder HTTP 410.
- Essas alterações ainda não foram implantadas nem testadas em runtime.
- Antes de qualquer deploy, pesquisar todos os callers de pluggy-connect no repositório e validar a allowlist de origens de produção, preview, mobile e desenvolvimento.

### Cloudflare Worker T55
- Auditoria anterior confirmou que o Worker exportado correspondia byte a byte ao backup T55 e que a versão T55 recebia 100% do tráfego no momento da consulta.
- A reavaliação de hoje não alterou nem implantou o Worker.
- CSP, frame-ancestors/X-Frame-Options e Permissions-Policy continuam pendentes.
- Implantar primeiro CSP Report-Only, observar relatórios e só depois considerar enforcement.

## 3. Controles positivos

1. Tokens aleatórios fortes nas rotas principais examinadas.
2. Hash SHA-256 do token armazenado no banco, em vez do token em claro no registro da conta.
3. Expiração e validação server-side.
4. Proteção contra tentativas repetidas de senha no smart-api.
5. Verificação de sessão vinculada à conta na API de IA.
6. RLS ativo em todas as tabelas públicas na auditoria inicial.
7. CORS curinga removido nos endpoints modificados nesta branch.
8. Backup T55 preservado e produção não modificada.

## 4. Riscos e ações obrigatórias antes de produção

| Prioridade | Risco | Ação necessária |
|---|---|---|
| Alta | Token no localStorage e lista de contas salvas | Desenhar e testar migração coordenada para sessão HttpOnly ou JWT seguro; remover cópias persistentes de token |
| Alta | Sem rate limit distribuído na IA | Implementar quota atômica por conta/IP, limites globais e 429; testar concorrência e bypass |
| Alta | Isolamento A/B não comprovado | Testar leitura/escrita cruzada, IDs adulterados, sessão trocada, token expirado/revogado |
| Alta | Edge Functions com verify_jwt=false | Inventariar todas as funções ativas e provar autenticação/autorização de cada handler |
| Média/Alta | CSP e cabeçalhos ausentes | Inventário de dependências, CSP Report-Only, proteção contra framing e Permissions-Policy |
| Média/Alta | Correções CORS/Pluggy sem runtime | Compilar, testar origens e todos os callers antes de deploy |
| Média | Superfície de funções backup | Confirmar dependências, remover apenas após plano de reversão e autorização |
| Média | Logs/erros podem revelar detalhes | Padronizar respostas públicas e garantir redaction de tokens, senhas e dados financeiros |

## 5. Plano de validação obrigatório

Executar somente em Preview/desenvolvimento com contas e dados fictícios:
1. Sem token, token inválido, expirado, revogado e malformado: negar.
2. Conta A tenta ler/alterar/excluir recursos da conta B: negar sem revelar existência.
3. Adulterar account_id, user_id, session_id e IDs de recurso: negar.
4. Reutilizar sessão de IA de A com token de B: negar.
5. Fazer logout/revogação e reutilizar token antigo: negar.
6. Disparar rajadas de IA por conta e IP: aplicar quota e retornar 429.
7. Enviar payloads grandes, JSON inválido e campos inesperados: rejeitar com 4xx controlado.
8. Testar CORS permitido e não permitido; confirmar que CORS não é tratado como autenticação.
9. Confirmar que o endpoint Pluggy legado não tem consumidores restantes antes de manter 410.
10. Verificar que mensagens, perfil e metadados não executam HTML/script.
11. Validar CSP Report-Only, frame protection e Permissions-Policy.
12. Confirmar ausência de tokens, senhas, CPF em claro e payload financeiro em logs/analytics.
13. Executar testes funcionais de login, logout, troca de conta, memória, IA, financeiro e Pluggy.

## 6. Regras de mudança

- Não executar deploy, merge ou alteração de produção sem autorização explícita.
- Não usar dados ou tokens reais em testes de segurança.
- Não aplicar migrations no banco principal como parte desta etapa documental.
- Não declarar a plataforma segura apenas com base em RLS, CORS ou análise estática.
- Guardar evidências dos testes com dados sensíveis redigidos.
- Fazer revisão humana antes de qualquer lançamento que trate dados financeiros reais.

## 7. Resultado

A auditoria foi útil e já há endurecimento preparado em branch, mas **a segurança ainda não está concluída**. A maior prioridade técnica é remover tokens persistentes do armazenamento acessível por JavaScript, implementar rate limit distribuído e comprovar isolamento entre contas em Preview. Só depois de compilar, testar e revisar o conjunto deve-se considerar uma implantação controlada.


## 8. Achados adicionais — revisão aprofundada de 2026-12-02

### 8.1 smart-api — ações da comunidade sem autenticação suficiente

A revisão estática da versão da branch identificou que `community_follow` e `community_report` validam apenas um `session_id` fornecido pelo cliente. Esses caminhos não chamam `authenticateCommunityToken` antes de inserir/excluir follows ou inserir denúncias.

Impacto potencial:
- um cliente pode forjar ou trocar o identificador de sessão;
- denúncias podem ser criadas sem comprovar uma conta autenticada;
- o contador de denúncias é recalculado e a publicação pode ser ocultada ao atingir três denúncias;
- a limitação de publicação de 30 segundos usa session_id e pode ser contornada com sessões diferentes, mesmo que a criação de post exija token.

Classificação: **alta prioridade — abuso de integridade/disponibilidade da comunidade**. Não foi executado teste de exploração contra produção. Corrigir exigindo identidade autenticada para follow/report, vinculando o registro a account_id no servidor e aplicando rate limit atômico; manter uma identidade anônima apenas se houver requisito explícito, com controles próprios e sem permitir ocultação automática baseada apenas em denúncias não verificadas.

### 8.2 Supabase — permissões e RLS conferidos para tabelas com alertas

Consulta SQL de leitura confirmou:
- As 12 tabelas listadas pelo Advisor têm RLS ativo.
- Para as tabelas financeiras `ic_fin_import_batches`, `ic_fin_income`, `ic_fin_instruments`, `ic_fin_portfolios`, `ic_fin_transactions`, `vytria_pluggy_connections` e `vytria_pluggy_resources`, as roles `anon` e `authenticated` não têm privilégios diretos SELECT/INSERT/UPDATE na consulta realizada.
- `ic_ai_conversation_messages` e `ic_ai_institutional_knowledge` também não concedem esses privilégios diretos a anon/authenticated.
- `colors` e `ic_community_account_follows` têm grants para anon/authenticated, mas sem policies explícitas; RLS permanece ativo, portanto as operações diretas são bloqueadas pelas policies ausentes.
- `theses` tem leitura pública e policy de INSERT para authenticated com `WITH CHECK (true)`. Isso permite que qualquer usuário autenticado insira linhas sem vínculo de propriedade. Confirmar se a tabela é funcional/legada e restringir ou revogar o INSERT se não houver necessidade de escrita pública.

Nenhuma view/materialized view foi encontrada em `public` ou `storage` na consulta realizada. Isso não substitui auditoria de todas as rotas Edge Function e objetos em outros schemas.

### 8.3 Funções SECURITY DEFINER

A consulta atual encontrou `public.ic_ai_memory_decide` e `public.rls_auto_enable` como SECURITY DEFINER. Ambas exibiram ACL de EXECUTE limitada a `postgres` e `service_role`, sem concessão a anon/authenticated. `ic_ai_memory_decide` mantém `search_path=public`; qualquer futura alteração deve revisar qualificação de objetos e permissões novamente.

### 8.4 Autenticação e brute force

O código revisado de `smart-api` mantém hash PBKDF2 para senha, token aleatório e bloqueio após cinco tentativas incorretas por conta. Porém, o contador de falhas é atualizado com leitura seguida de PATCH, não por operação atômica. Requisições concorrentes podem disputar o contador. Também não foi identificado rate limit distribuído por IP para login/registro. Requer teste de concorrência e proteção adicional por IP/identificador, sem depender apenas do bloqueio por conta.

### 8.5 Status atualizado

- O Advisor continua com 12 achados informativos `rls_enabled_no_policy`; as consultas de grants reduziram a preocupação de acesso direto nas tabelas financeiras citadas.
- Não foi comprovado vazamento de dados financeiros por acesso direto ao PostgREST nas tabelas examinadas.
- O risco de abuso da comunidade e a policy permissiva de INSERT em `theses` precisam ser tratados.
- Não houve alteração no banco, deploy, merge ou teste ofensivo em produção nesta etapa.
- A classificação geral permanece: **não aprovada para produção com dados financeiros reais**.


## 9. Correções preparadas na branch isolada (2026-12-02)

Foi atualizado `supabase/functions/smart-api/index.ts` na branch `security/t55-hardening-2026-12-02`:

- `community_follow` e `community_report` agora exigem token VYTRIA válido; a identidade usada no banco é o `account.id` obtido no servidor, não o `session_id` enviado pelo cliente.
- A listagem marca follows apenas quando há token válido e consulta pela identidade da conta.
- Novas publicações gravam o ID da conta no campo legado `session_id`, e o cooldown de 30 segundos passa a consultar essa identidade. A exclusão preserva compatibilidade com publicações antigas pelo nome do autor, mas prioriza o vínculo por ID da conta.
- Denúncias passam a ter limite básico de 5 por conta em 24 horas e deixam de ocultar automaticamente uma publicação ao atingir 3 denúncias. O contador é atualizado para moderação; a decisão de ocultar deve ser humana/moderada.
- A verificação de limite em janela de 24 horas ainda é uma consulta seguida de gravação, não atômica; deve ser substituída por RPC/controle distribuído no banco antes de produção.

Foi criada, mas NÃO aplicada, a migration `supabase/migrations/20261202120000_security_hardening.sql`:
- revoga INSERT de `anon` em `public.theses`;
- substitui a policy de INSERT para exigir `created_by = auth.uid()`;
- adiciona índices únicos para impedir follows/denúncias duplicados em concorrência.

Validações realizadas:
- consulta somente leitura encontrou zero grupos duplicados nas chaves `(post_id, session_id)` de follows e `(post_id, reporter_session_id)` de denúncias no momento da auditoria;
- verificações estáticas confirmaram presença de autenticação nas duas ações, uso do ID da conta, remoção do auto-hide e cooldown de publicação vinculado à conta.

Limitações ainda abertas:
- não foi executado build/compilação Deno nem teste de integração/runtime;
- não foi testado o fluxo de comunidade em navegador com duas contas reais;
- migration não foi executada em banco de desenvolvimento ou produção;
- limite de denúncias ainda precisa de implementação atômica;
- login/registro continuam sem rate limit distribuído por IP e o contador de tentativas de senha ainda é vulnerável a concorrência;
- política de `theses` precisa ser validada contra o fluxo real de criação antes de aplicar a migration;
- nenhum deploy, merge ou alteração de produção foi realizado.

**Status:** melhoria parcial preparada na branch; não representa aprovação para operações financeiras reais nem liberação de produção.


### Complemento — limites atômicos e tentativas de senha

A implementação foi aprofundada na mesma branch:

- O contador de senhas incorretas deixou de fazer leitura seguida de PATCH na Edge Function. Agora chama a RPC `vytria_increment_community_failed_attempts`, que incrementa o contador e aplica o bloqueio de 15 minutos em uma única operação SQL.
- O cooldown de publicação (1 a cada 30 segundos por conta) e o limite de denúncias (5 por 24 horas por conta) agora chamam a RPC `vytria_consume_rate_limit`.
- A migration cria a tabela privada `ic_security_rate_limits`, habilita RLS, revoga acesso de `anon`/`authenticated` e concede execução das RPCs somente a `service_role`.
- As RPCs usam `SECURITY DEFINER` com `search_path` fixo e parâmetros validados.

Atenção: esses limites são por conta. Ainda não há limitação distribuída por IP para tentativas de login/registro ou chamadas de IA. Isso exige uma fonte confiável de IP e política específica por endpoint; não usar cabeçalhos de IP enviados livremente pelo cliente como identidade confiável.

A migration permanece apenas no repositório/branch e NÃO foi executada. É obrigatório testar a migration em banco de desenvolvimento e validar as permissões das RPCs antes de qualquer publicação.


### Complemento — proteção da API de IA

A função `supabase/functions/ic-ai-api-preview/index.ts` agora consome limites atômicos por conta antes de encaminhar uma pergunta ao provedor:
- até 30 solicitações por minuto;
- até 300 solicitações por hora;
- respostas HTTP 429 com `Retry-After` quando o limite é excedido.

O limite é aplicado após validar token, sessão e tamanho da pergunta, e antes de chamar o provedor de IA. A política é por conta, não por IP. Operações de inicialização de sessão e recuperação de histórico retornam antes desse limite; precisam de proteção específica contra abuso de volume caso sejam expostas publicamente.

A inicialização de sessões de IA também recebeu limite de 10 tentativas por conta a cada 10 minutos. A recuperação de histórico e ações de memória ainda devem receber limites dedicados; o controle de volume por IP permanece pendente.
