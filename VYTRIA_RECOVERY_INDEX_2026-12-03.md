# VYTRIA — índice de recuperação integral
Data: 03/12/2026

Este índice complementa (não substitui) os backups existentes. Nenhum Worker foi publicado ou alterado por este registro.

## Proteção do repositório
Repositório: https://github.com/Jhezuis/inteligencia-coletiva-app

As branches abaixo foram verificadas e devem ser preservadas individualmente. Não sobrescrever nem apagar nenhuma delas:

| Branch | financeiro.html (blob SHA) | worker.js (blob SHA) | Observação |
|---|---|---|---|
| main | 8621a72e9e9ceb9438786c181d3c91539712951f | cbcda999cf173254b06e1fc1370ccbe55f20c538 | ramo principal atual no momento da verificação |
| backup/T107-2026-12-03 | c420ecfc71d7b7e0da8591a80123f46bf6ae4ed6 | 0b70189faa0bcce81ae949bf6f5893ced068cd8b | backup T107 protegido |
| backup/preview-T107-verified-2026-12-03 | c420ecfc71d7b7e0da8591a80123f46bf6ae4ed6 | 0b70189faa0bcce81ae949bf6f5893ced068cd8b | checkpoint anterior |
| feature/carteira-evolucao-patrimonio | 7324a8c5b15b422cf6f9df22f5fe4738a4ebdef6 | dab2993c24df036039c6de7ef4cc7218d26d020c | código T109 com gráfico; não publicar sem validar a origem visual e configurações |
| feature/carteira-ledger | 5135d8f5bd75c04b88179438becf0ac4ae54a3ab | 7c8a865f6904473b88c5e6fd4489228b5136d006 | implementação ledger |
| feature/vytria-market-quotes | 19a4902bbdcd093d8caf514168b3c64fa90c1f5a | b2aeb3c1e03be16e585b051325747f4faf54cfcd | cotações |
| redesign-financeiro-ic | 5fb4ba3c158874b34cdb1d9520f90773aac70d54 | — | branch antiga; worker.js não encontrado |
| security/t55-hardening-2026-12-02 | 5135d8f5bd75c04b88179438becf0ac4ae54a3ab | 1aa92680fc2c2b93c4139e133e27a06b606155d4 | hardening |
| security-hardening-preview-20261202 | 5135d8f5bd75c04b88179438becf0ac4ae54a3ab | ed802dd91491b2a35314c060da675a8770009228 | hardening |
| backup/T55-2026-12-02 | 5135d8f5bd75c04b88179438becf0ac4ae54a3ab | b2aeb3c1e03be16e585b051325747f4faf54cfcd | backup T55 |

Os SHAs acima são identificadores dos arquivos (blobs), não necessariamente SHAs de commits.

## Cloudflare — histórico Preview preservado
Worker: inteligencia-coletiva-projeto-preview
URL de referência: https://inteligencia-coletiva-projeto-preview.inteligencia-coletiva.workers.dev/financeiro.html?utm_source=chatgpt.com#portfolio
Conta: 0592b6fd502394df8074a1b0becf3480

Versões T101 a T109 registradas na Cloudflare:
- T101: 6acb6775-4bf2-4c13-be04-3f424d835709
- T102: 5508a3ad-79b3-451e-9693-8a20c46e0a0
- T103: 7a35723d-1597-4b92-b6a9-7f19e7e8277b
- T104: 4d76ab0f-e212-4d47-ae37-5ac846e48d37
- T105: dc26d4c9-7bb0-49f8-9a4c-76ca518b3bd7
- T106: 52b523fc-ec13-48a0-b9ce-2600b46ffa11
- T107: 5d20902d-105a-43bf-98cc-823d2ef33756
- T108: f6a27990-07eb-4a09-8f08-d3498168b5c0
- T109: 378737a9-fd10-4aec-b9ff-581fe656eca3

No momento da conferência:
- Deployment ativo no Preview: 60d54ba3-150e-4475-a142-200064316290
- 100% do tráfego apontado para T107.
- T108 e T109 permanecem no histórico de versões, não ativos.
- T107/T108/T109 mostraram bindings vazios nos metadados consultados.
- Produção (Worker inteligencia-coletiva-projeto) não foi alterada.

## Limites deste backup — importante
Este índice preserva referências verificáveis para código e versões Cloudflare, mas não é um dump de banco de dados.
- Dados de usuários, tabelas, autenticação e histórico no Supabase precisam de backup próprio.
- Secrets e tokens não devem ser copiados para GitHub; devem ser exportados/guardados com segurança no gerenciador apropriado.
- Domínios, rotas, regras, variáveis, integrações externas e configurações de produção precisam de inventário separado.
- A versão visual mais recente desejada ainda precisa ser identificada e comparada; T107 é somente o ponto de recuperação ativo conhecido.

## Regras obrigatórias para recuperação
1. Nunca apagar ou sobrescrever T101, T107, branches backup ou versões anteriores.
2. Nunca publicar no Worker de produção sem autorização explícita.
3. Antes de publicar Preview, conferir código, assets, bindings, variáveis, secrets, compatibility date/flags e rotas.
4. Antes de alterar banco, fazer backup Supabase e validar restauração.
5. Não declarar recuperação integral concluída enquanto banco, autenticação, configurações e UI mais recente não forem verificados.
