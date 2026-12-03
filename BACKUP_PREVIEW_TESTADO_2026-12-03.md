# BACKUP VYTRIA — PREVIEW TESTADO — 2026-12-03

## Identificação
- Worker: inteligencia-coletiva-projeto-preview
- URL: https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev/financeiro.html
- Versão ativa no momento da conferência: T107
- Version ID: 5d20902d-105a-43bf-98cc-823d2ef33756
- Deployment ID ativo: 60d54ba3-150e-4475-a142-200064316290
- Tráfego: 100%
- Registro Cloudflare: rollback de emergência para T107 após falha da T109.
- Conferido em: 2026-12-03

## Arquivos preservados nesta branch
Esta branch foi criada a partir de backup/T107-2026-12-03, mantendo os arquivos de código daquele checkpoint:

| Arquivo | Blob SHA |
|---|---|
| financeiro.html | c420ecfc71d7b7e0da8591a80123f46bf6ae4ed6 |
| worker.js | 0b70189faa0bcce81ae949bf6f5893ced068cd8b |

## Teste visual relatado pelo usuário
- Movimentações: tela abriu e mostrou os quatro registros BBAS3, os totais e os controles de edição/exclusão.
- Ajuda IA: tela abriu, mostrou a saudação, campo de mensagem e botão Enviar.
- Estes relatos confirmam carregamento visual, não comprovam persistência, edição, exclusão, resposta da IA ou funcionamento integral.

## Limites deste backup
- Este checkpoint preserva os dois arquivos acima e os identificadores da versão ativa.
- Não é um backup completo do banco de dados Supabase, dados dos usuários, arquivos/objetos de Storage, segredos, variáveis privadas ou todas as configurações da Cloudflare.
- Não contém segredos ou credenciais.
- Não altera o Worker de produção.
- O backup T101 e a branch backup/T107-2026-12-03 permanecem intocados.

## Recuperação
Para recuperar o código deste checkpoint, use a branch:
backup/preview-testado-2026-12-03

Antes de publicar qualquer restauração, confira as configurações e bindings do Worker e valide o Preview. Não publique automaticamente em produção.
