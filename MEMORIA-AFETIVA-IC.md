# Memória Afetiva — Inteligência Coletiva

**Status:** Fundação de banco de dados aplicada; integração com a Edge Function `smart-api` pendente.

## Objetivo

Dar à IC continuidade entre conversas sem confundir memória individual com conhecimento coletivo. A memória deve preservar contexto útil, decisões, preferências autorizadas e aprendizados, sem atribuir sentimentos ou estados psicológicos ao usuário.

## Camadas

1. **Memória individual:** `ic_user_memories`, sempre vinculada a `ic_community_accounts.id`.
2. **Contexto e preferências:** `ic_user_workspaces`.
3. **Conversas e mensagens:** `ic_user_conversations` e `ic_user_messages`.
4. **Memória coletiva:** `ic_long_term_memory`, vinculada a ciclos de pensamento quando aplicável.
5. **Auditoria de memória:** `ic_memory_events`, sem guardar o texto bruto de conversas sensíveis.

## Consentimento e privacidade

- `memory_enabled` começa como `false`; não salvar memória pessoal até o usuário habilitar.
- `memory_mode='manual'` é o padrão. `automatic` só pode ser ativado por escolha explícita do usuário.
- Não extrair automaticamente conteúdo classificado como `sensitive` ou `restricted`.
- Memórias `pending` não podem entrar no contexto recuperado até serem confirmadas.
- Recuperar memórias privadas apenas da conta autenticada no servidor. Nunca aceitar `account_id` enviado pelo navegador como prova de identidade.
- Não promover conversa privada para memória coletiva sem sanitização, remoção de identificadores e validação.
- O usuário deve poder consultar, corrigir, arquivar e apagar suas memórias.

## Comandos planejados para a API

Todos os comandos devem ser implementados na Edge Function `smart-api`. O backend deve validar a sessão/token antes de resolver a conta. Os nomes abaixo são o contrato proposto; ainda não estão ativos na API.

| Ação | Finalidade |
|---|---|
| `memory_status` | Consultar se a memória está habilitada e qual modo está ativo |
| `memory_consent` | Habilitar/desabilitar memória e registrar consentimento |
| `memory_save` | Salvar uma memória individual explícita ou autorizada |
| `memory_recall` | Recuperar memórias privadas confirmadas e relevantes |
| `memory_update` | Corrigir conteúdo, categoria ou tags |
| `memory_archive` | Arquivar sem apagar definitivamente |
| `memory_forget` | Apagar uma memória individual |
| `memory_feedback` | Registrar correção, avaliação ou contestação |
| `context_build` | Montar contexto com memória privada permitida e conhecimento coletivo revisado |
| `collective_memory_search` | Buscar conhecimento coletivo validado |

### Regras de recuperação

- Memória individual: filtrar por conta autenticada, `status='active'`, `confirmation_status='confirmed'` e prazo de validade.
- Memória coletiva: filtrar por `status='active'` e `verification_status='reviewed'`. Itens `unverified` ou `contested` não devem ser apresentados como fatos estabelecidos.
- Ordenar por relevância, importância, confiança e uso recente; não usar apenas recência.
- Registrar eventos de salvamento, consulta, correção, arquivamento, exclusão e promoção.

### Regras de gravação

- Guardar apenas fatos úteis, preferências declaradas, objetivos, decisões e contexto que ajude conversas futuras.
- Não transformar inferências em fatos. Usar confiança e estado de confirmação.
- Uma correção explícita do usuário prevalece sobre a memória anterior; registrar a correção e arquivar/substituir a informação desatualizada.
- Memória coletiva deve conter aprendizados generalizáveis, não dados pessoais identificáveis.

## Estrutura de banco aplicada

Migração: `ic_affective_memory_foundation_v1`.

- `ic_user_workspaces`: `memory_enabled`, `memory_mode`, `memory_consent_at`, `memory_consent_version`.
- `ic_user_memories`: confiança, tags, origem, sensibilidade, confirmação, último uso e expiração.
- `ic_long_term_memory`: estado de verificação, contagem de evidências, revisão e último uso.
- `ic_memory_events`: trilha de auditoria com acesso restrito ao backend (`service_role`).
- Índices para recuperação por conta, status, importância e histórico.

## Próximos passos técnicos

1. Recuperar e revisar o código atual da Edge Function `smart-api` antes de alterá-la.
2. Implementar os comandos acima preservando todas as ações já existentes.
3. Resolver a identidade da conta no servidor a partir do token autenticado; não confiar no `session_id` isoladamente.
4. Adicionar recuperação textual inicial. Embeddings e busca vetorial ficam para uma etapa posterior, após escolher o provedor/modelo e a dimensão do vetor.
5. Testar isolamento entre contas, consentimento desligado, exclusão, correções, dados sensíveis e regressão dos comandos existentes.
6. Rodar auditoria de segurança novamente antes da implantação.

**Importante:** a migração do banco foi aplicada. Os comandos ainda não estão funcionais no assistente até que a Edge Function seja integrada e testada.
