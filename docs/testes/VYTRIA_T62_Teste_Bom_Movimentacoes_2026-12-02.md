# VYTRIA — T62 | Teste de Movimentações
Data do registro: 02/12/2026
Classificação: TESTE BOM — validação parcial aprovada

## Alteração identificada
T62 — aprimoramento do formulário Nova movimentação:
- Exibição do valor total da operação à esquerda do botão “Registrar operação”.
- Preenchimento automático do preço unitário pela cotação do ativo, quando disponível.
- Cálculo do total a partir da quantidade, preço unitário e taxas.
- O total deve reagir imediatamente às alterações dos campos, sem botão de atualizar e sem recarregar a página.

## Evidência observada
- Ativo: BBAS3
- Operação: Compra
- Quantidade: 75
- Preço unitário: R$ 16,75
- Taxas: R$ 0,00
- Valor total exibido: R$ 1.256,25
- Conferência: 75 × R$ 16,75 + R$ 0,00 = R$ 1.256,25.

## Resultado
Aprovado como teste bom para apresentação do total e correção matemática do valor exibido.

A reatividade em tempo real ainda precisa de uma verificação prática: alterar a quantidade e confirmar que o total muda imediatamente, sem atualizar a página.

## Estado da movimentação
- Saídas: R$ 0,00
- Entradas: R$ 0,00
- Operações: 0
- Histórico: vazio
- Nenhuma operação foi registrada; o teste não movimentou saldo nem alterou a carteira.

## Próxima etapa
Validar a atualização instantânea alterando a quantidade; depois, registrar uma operação fictícia no Preview e conferir histórico, indicadores e carteira.

## Restrições
- Ambiente Preview e dados de teste; não executar operações com dinheiro real.
- Pluggy permanece descartado.
