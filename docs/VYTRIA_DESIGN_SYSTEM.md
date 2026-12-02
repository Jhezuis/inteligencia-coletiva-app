# VYTRIA — Direção visual e sistema de design

Data: 2026-12-02  
Status: diretriz inicial para evolução visual; preservar a identidade já reconhecida no produto.

## 1. Princípios

- Confiança: aparência de produto financeiro responsável, sem imitar banco ou prometer garantias.
- Clareza: hierarquia visual forte, linguagem direta e poucas ações por tela.
- Modernidade: interfaces limpas, tipografia legível, profundidade sutil e microinterações discretas.
- Consistência: os mesmos componentes e padrões em páginas públicas e autenticadas.
- Acessibilidade: contraste, foco visível, navegação por teclado e alvos de toque adequados.
- Performance: evitar animações pesadas, vídeos automáticos e bibliotecas desnecessárias.

## 2. Direção de arte

Usar a identidade VYTRIA já presente no produto como ponto de partida. Antes de substituir cores, logotipo, tipografia ou ícones, inventariar os estilos existentes e reaproveitar os elementos reconhecíveis. Não introduzir uma segunda marca ou linguagem visual incompatível.

A direção recomendada é tecnológica, elegante e acolhedora: fundos sóbrios, superfícies bem separadas, acentos de cor usados com moderação, gráficos simples e ícones consistentes. Evitar excesso de gradientes, brilho, glassmorphism, sombras fortes e elementos decorativos que prejudiquem a leitura.

## 3. Tokens visuais a documentar na implementação

Criar tokens centralizados para:
- cores de fundo, superfície, texto principal/secundário, borda e foco;
- cores semânticas de sucesso, alerta, erro e informação;
- famílias e pesos tipográficos;
- escala de espaçamento;
- raios de borda;
- elevação/sombras;
- largura máxima de conteúdo;
- breakpoints responsivos;
- duração e curva de animações.

Os valores finais devem ser extraídos da identidade atual e validados em contraste; não espalhar valores hexadecimais e medidas arbitrárias por páginas.

## 4. Tipografia e conteúdo

- Usar uma família tipográfica de alta legibilidade, com fallback do sistema.
- Títulos curtos e descritivos; corpo confortável para leitura em celular.
- Números financeiros com alinhamento tabular e formatação pt-BR.
- Não usar texto cinza de baixo contraste em informações essenciais.
- Evitar jargão técnico na interface; explicar termos financeiros e de integração.

## 5. Componentes essenciais

- Cabeçalho público e navegação autenticada.
- Botões primário, secundário, discreto e destrutivo.
- Campos de formulário, senha com alternância acessível e mensagens de validação.
- Cards de recurso e cards de resumo financeiro.
- Tabelas responsivas com alternativa para telas estreitas.
- Gráficos com legenda, unidades e período explícitos.
- Badges de estado: Disponível, Em teste, Em breve, Conectado, Desconectado.
- Modais de confirmação para ações sensíveis.
- Toasts/alertas que não sejam a única forma de comunicar erro.
- Skeletons, estados vazios, erro e retry.
- Diálogos de consentimento para integrações e memória da IA.

## 6. Padrões de interação

- Botões mostram estado de carregamento e ficam protegidos contra envio duplicado.
- Ações destrutivas identificam claramente o que será removido.
- Modais mantêm foco, permitem Escape quando apropriado e devolvem foco ao acionador.
- Campos têm label persistente; placeholder não substitui label.
- Erros são específicos e úteis, sem revelar detalhes internos, tokens ou existência de contas.
- Navegação e abas indicam claramente a seção ativa.
- Animações respeitam prefers-reduced-motion.

## 7. Responsividade

- Projetar primeiro para 360–390 px de largura.
- Menu móvel simples, sem ocultar ações essenciais.
- Cards financeiros empilham em telas estreitas.
- Tabelas podem rolar horizontalmente com indicação ou converter linhas em cartões.
- Gráficos preservam legenda e unidade; não depender apenas de cor para distinguir séries.
- Evitar conteúdo que cause rolagem horizontal da página inteira.

## 8. Acessibilidade e qualidade

- Contraste mínimo WCAG AA para texto e componentes.
- Foco de teclado visível e ordem de tabulação lógica.
- Elementos interativos com nomes acessíveis.
- Estados não comunicados apenas por cor.
- Alvos de toque confortáveis.
- HTML semântico e títulos hierárquicos.
- Testar zoom, leitor de tela e movimento reduzido.

## 9. Segurança visual

- Não inserir tokens, IDs privados ou dados bancários em atributos HTML, URLs ou analytics.
- Não renderizar mensagens de usuário/IA com innerHTML sem sanitização robusta; preferir textContent.
- Não apresentar saldos fictícios como reais.
- Ocultar conteúdo privado até o backend confirmar autenticação e autorização.
- Não usar iframes ou scripts de terceiros sem necessidade, inventário e política de segurança.
- Evitar links externos que recebam dados sensíveis por query string.

## 10. Referências para criação e revisão

Usar referências de qualidade para hierarquia, clareza e responsividade, sem copiar marca ou conteúdo:
- Stripe — clareza de produto financeiro e documentação.
- Linear — consistência, densidade e navegação de produto.
- Ramp — organização de dashboards financeiros.
- Mercury — linguagem visual financeira e apresentação de recursos.
- Vercel — documentação, estados e consistência de componentes.

A referência serve para aprender padrões, não para copiar layout, identidade ou texto.

## 11. Processo de implementação

1. Capturar telas atuais e inventariar CSS, fontes, ícones e componentes.
2. Definir tokens a partir da marca existente.
3. Criar protótipos das páginas públicas e do painel.
4. Validar hierarquia, responsividade e acessibilidade.
5. Implementar componentes reutilizáveis.
6. Comparar visual antes/depois em desktop e celular.
7. Executar regressão funcional e testes de segurança.
8. Só então propor publicação.

## 12. Critérios de aceite

- Todas as telas usam os mesmos tokens e componentes.
- Não há quebra visual em celular.
- Contraste e foco atendem aos critérios definidos.
- Estados de carregamento, vazio, erro e sucesso existem.
- A melhoria visual não remove autenticação, autorização, consentimentos ou confirmações.
- Dados fictícios e reais são visualmente distinguíveis.
