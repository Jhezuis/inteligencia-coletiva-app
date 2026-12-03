# Backup técnico VYTRIA — T124

Conferência realizada em 03/12/2026.

## Worker Cloudflare TESTE
- Nome: `inteligencia-coletiva-projeto-preview`
- Versão ativa: **124** (100% do tráfego)
- ID da versão: `79a29a31-5e33-4555-8997-c2e4758efd20`
- ID da implantação: `1e80f88e-5757-4721-925a-cb2ad9279754`
- O código baixado diretamente do Worker foi comparado byte a byte com `worker.js` desta branch: **idêntico**.

## Supabase
- Projeto: `vvwsumbndjzteeneqngc`
- Edge Function `ic-fin-asset-search-preview`: versão **19**, status **ACTIVE**.
- SHA-256 do código ativo: `2ed0e86a28b468f47097fca7114d1c513c7784f93313092438573031fecd83ae`.
- Os quatro códigos ativos foram recuperados e sincronizados: `ic-fin-asset-search-preview` (v19), `ic-market-quotes-ingest-t62` (v2), `ic-ai-api-preview` (v2) e `smart-api-lab` (v2). Cada função está em `supabase/functions/<slug>/index.ts`.
- A lista de funções ativas e o histórico de migrações estão em `migration-history.json`.
- Inventário do banco em `database-inventory.json`: 26 tabelas, todas com RLS habilitado; 105 constraints; 2 políticas; 2 funções SQL; 45 índices; sem triggers ou views encontrados no schema public.

## Limitações restantes
Este repositório agora contém o código ativo das quatro Edge Functions e um inventário técnico do banco. Nomes de variáveis de ambiente encontrados nos códigos: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VYTRIA_QUOTES_INGEST_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY` e `OPENAI_API_KEY`. Foi gerado também `schema-snapshot.sql` a partir dos catálogos do PostgreSQL. Ele inclui tabelas, colunas, constraints, RLS, políticas, índices, funções, views e triggers do schema public. É um snapshot de reconstrução que ainda precisa ser testado em um projeto isolado; não substitui um `pg_dump` oficial. Não contém registros de usuários ou dados financeiros. As nove migrações aplicadas estão registradas, mas seus arquivos SQL originais ainda não estão nesta branch.

Segredos e credenciais nunca são copiados para o GitHub. Ao reconstruir o ambiente, os valores secretos devem ser configurados novamente no painel seguro. Não executar restauração ou alteração no ambiente de produção como parte deste backup.

## Próximo passo para tornar o backup restaurável
Gerar um dump SQL real do esquema remoto com o Supabase CLI (por exemplo, `supabase db dump --remote --schema public -f supabase/backups/T124/schema.sql`), revisar o resultado e armazená-lo nesta pasta. Depois, recuperar/organizar as migrações SQL correspondentes e testar a restauração em ambiente isolado. A documentação oficial descreve `supabase db dump` e o download das Edge Functions.
