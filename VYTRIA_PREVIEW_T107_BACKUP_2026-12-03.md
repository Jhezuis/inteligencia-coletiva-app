# VYTRIA — backup do Preview testado (T107)

Data do registro: 2026-12-03

## Versão recuperável

- Worker: `inteligencia-coletiva-projeto-preview`
- Ambiente: Preview (não produção)
- URL de referência: https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev/financeiro.html
- Versão ativa confirmada no Cloudflare: **T107**
- Version ID: `5d20902d-105a-43bf-98cc-823d2ef33756`
- Deployment ID ativo: `60d54ba3-150e-4475-a142-200064316290`
- Tráfego: 100%
- Observação do deployment: rollback de emergência para T107 após falha da T109.

## Conteúdo incluído neste backup

Este branch foi criado a partir de `backup/T107-2026-12-03`, que contém os arquivos-fonte da versão T107:

- `financeiro.html`
- `worker.js`

SHA dos arquivos conferidos na origem T107:
- `financeiro.html`: `c420ecfc71d7b7e0da8591a80123f46bf6ae4ed6`
- `worker.js`: `0b70189faa0bcce81ae949bf6f5893ced068cd8b`

## Como recuperar o código

Use este branch como ponto de partida para restaurar os arquivos da versão T107. Não faça deploy automático ao restaurar: primeiro confira as configurações e os vínculos do Worker no Cloudflare.

## Limites deste backup

Este é um backup do código-fonte versionado no GitHub. Ele **não** inclui:
- dados do banco Supabase ou dados de usuários;
- valores de secrets/variáveis sensíveis;
- exportação completa das configurações, rotas, domínios ou bindings do Cloudflare;
- garantia de que serviços externos e banco estejam restauráveis apenas com estes arquivos.

Não coloque tokens, senhas, chaves privadas ou secrets neste repositório.

## Segurança

Este branch é um ponto de recuperação separado. Não altera o Worker de produção e não modifica o branch protegido `backup/T107-2026-12-03`.
