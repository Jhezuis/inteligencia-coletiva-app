# Backup de segurança — VYTRIA Preview T107

Data do registro: 03/12/2026

## Ambiente preservado
- Worker Cloudflare: `inteligencia-coletiva-projeto-preview`
- URL de referência: https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev/financeiro.html#portfolio
- Versão Cloudflare preservada: **T107**
- Version ID: `5d20902d-105a-43bf-98cc-823d2ef33756`
- Deployment ativo registrado: `60d54ba3-150e-4475-a142-200064316290`
- Distribuição registrada no momento do backup: **100% para T107**
- Produção: **não alterada**

## Código-fonte arquivado
Branch de origem: `backup/T107-2026-12-03`

Arquivos verificados no GitHub:
- `financeiro.html` — blob SHA `c420ecfc71d7b7e0da8591a80123f46bf6ae4ed6`
- `worker.js` — blob SHA `0b70189faa0bcce81ae949bf6f5893ced068cd8b`

Commit SHA anotado nos metadados da versão Cloudflare T107:
`95d39ee351a7cefdf420a58d4b2b6d5c70d8f967`

## Regras de recuperação
1. Não sobrescrever esta branch de backup.
2. Não publicar no Worker de produção durante a recuperação do Preview.
3. Antes de qualquer nova publicação, comparar e preservar configurações, bindings, variáveis, segredos, assets e runtime do Worker.
4. Este backup representa a versão T107 atualmente registrada no Preview; não deve ser confundido com a versão visual mais recente desejada pelo usuário.
5. O histórico imutável de versões da Cloudflare também deve ser mantido.

## Observação
Este checkpoint preserva o código-fonte conhecido da T107 e registra a versão/deployment Cloudflare associados. Não afirma que a interface está na versão visual mais recente nem que a página foi testada por navegador neste registro.
