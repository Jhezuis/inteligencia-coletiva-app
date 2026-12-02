# VYTRIA — Plano de testes de segurança da T55

Base: branch `security/t55-hardening-2026-12-02`  
Execução: somente em ambiente de Preview/desenvolvimento, com contas e dados fictícios.

## Pré-condições
- Não usar contas reais, tokens reais ou dados financeiros reais.
- Criar duas contas de teste independentes (A e B).
- Guardar tokens apenas no ambiente de teste e invalidá-los ao terminar.
- Não fazer deploy para tráfego de produção.
- Registrar request ID, status HTTP e resultado esperado; nunca registrar tokens, senhas, CPF ou payload financeiro integral.

## Testes de autenticação e autorização
1. Chamar cada função de usuário sem token: deve retornar 401/403 e não ler nem alterar dados.
2. Enviar token inválido, expirado, revogado e malformado: deve negar.
3. Conta A tentar ler histórico, memória, perfil, carteira, conexões e mensagens da conta B: deve retornar vazio/403/404 sem revelar se o recurso existe.
4. Conta A tentar alterar ou excluir recurso da conta B: deve negar sem modificar nada.
5. Enviar `account_id`, `user_id`, `session_id` e IDs de recurso adulterados no corpo: o backend deve derivar a identidade do token validado e conferir propriedade de cada recurso.
6. Tentar reutilizar sessão de IA de A com token de B e vice-versa: deve negar.
7. Fazer logout/revogação e repetir a requisição com o token antigo: deve negar.

## Testes de abuso e estabilidade
8. Fazer chamadas repetidas à IA por conta e por IP: aplicar quota e responder 429 com janela de retry.
9. Enviar corpo JSON muito grande, pergunta acima do limite, campos inesperados e JSON inválido: rejeitar com 400/413 sem erro interno.
10. Simular timeout/erro do provedor de IA e indisponibilidade do banco: responder de forma controlada, sem expor stack trace, SQL, chaves ou conteúdo sensível.
11. Verificar limites de concorrência, chamadas duplicadas e idempotência de operações financeiras.
12. Confirmar que backups de Edge Functions não oferecem rotas mais permissivas que as funções atuais.

## Testes de navegador e conteúdo
13. Verificar que mensagens do usuário e respostas da IA são renderizadas como texto, nunca como HTML executável.
14. Testar strings de XSS em nome, bio, comentários, mensagens, nomes de arquivo e metadados.
15. Validar CSP em Report-Only antes de aplicar bloqueios; registrar scripts, estilos e conexões externas necessárias.
16. Confirmar proteção contra framing, política de referrer e permissões de navegador.
17. Verificar que tokens não aparecem em URL, logs, mensagens de erro, analytics ou console.

## Testes de dados e banco
18. Confirmar RLS ativo em todas as tabelas expostas.
19. Confirmar que as 12 tabelas sem policy permanecem inacessíveis diretamente por `anon` e `authenticated`.
20. Confirmar que views e funções SECURITY DEFINER não expõem dados nem podem ser executadas por roles públicas.
21. Validar que operações via service_role filtram sempre pelo ID da conta autenticada e nunca por IDs confiados do cliente.

## Critério de aprovação
- Todos os testes de isolamento entre A e B passam.
- Nenhuma chamada sem autenticação consegue consultar ou alterar dados privados.
- Nenhum token ou segredo é retornado em respostas/logs.
- Limites de uso e payload funcionam.
- Não há regressão funcional nas rotas financeiras, IA, login, memória ou integrações.
- Aprovação final em Preview antes de qualquer autorização de produção.

## Validação das correções CORS/Pluggy

21. Para cada endpoint alterado, enviar preflight de cada origem permitida e confirmar resposta CORS somente para a origem permitida.
22. Enviar requisição com origem não permitida e confirmar 403 sem `Access-Control-Allow-Origin`.
23. Confirmar que requisições sem Origin ainda exigem token válido e não recebem permissões CORS para navegador.
24. Confirmar que `pluggy-connect` retorna 410 e que a página T55 continua usando somente `pluggy-connect-token`.
25. Confirmar que `pluggy-connect-token` sem token, com token inválido e com token expirado retorna 401; com token válido emite Connect Token associado ao ID da conta autenticada.
26. Confirmar que `pluggy-register-item` rejeita item cujo `clientUserId` não corresponde à conta autenticada.
