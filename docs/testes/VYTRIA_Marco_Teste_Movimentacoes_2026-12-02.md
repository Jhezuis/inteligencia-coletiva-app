# VYTRIA — Marco de teste: Movimentações
Data: 02/12/2026

## Estado validado
- Tela: Movimentações / Nova movimentação.
- Seleção de ativo: BBAS3.
- Operação: Compra.
- Quantidade de teste: 75.
- Preço unitário preenchido pela cotação: R$ 16,75.
- Taxas: R$ 0,00.
- Valor total exibido: R$ 1.256,25.
- Conferência matemática: 75 × R$ 16,75 + R$ 0,00 = R$ 1.256,25.
- O campo de valor total foi solicitado ao lado esquerdo do botão “Registrar operação”.
- Requisito funcional: valor total recalculado em tempo real, sem botão de atualizar, sem salvar e sem recarregar a página, sempre que quantidade, preço unitário ou taxas mudarem.

## Situação do teste
- Cálculo exibido na tela: conferido como correto.
- Indicadores Saídas, Entradas e Operações: ainda em zero.
- Histórico: vazio.
- Nenhuma movimentação foi registrada nesta etapa; o teste parou antes de clicar em “Registrar operação”.

## Próxima validação
1. Registrar uma compra de teste em ambiente Preview.
2. Confirmar que a operação aparece no histórico.
3. Confirmar atualização dos indicadores e da carteira.
4. Verificar consistência dos valores após recarregar a página.

## Restrições do ambiente
- Esta é uma etapa de teste no Preview, com dados de teste.
- Não executar movimentações com dinheiro real.
- Pluggy está descartado para o projeto; não reintroduzir a integração sem nova decisão explícita.
