# VYTRIA — Estrutura do site e objetivos

Data: 2026-12-02  
Status: documento de produto e arquitetura de informação; não autoriza mudanças de produção.

## 1. Objetivo do produto

A VYTRIA deve apresentar-se como uma plataforma digital que reúne inteligência artificial, organização financeira e ferramentas para transformar ideias em projetos. A interface precisa converter visitantes em usuários cadastrados sem prometer resultados financeiros, rentabilidade ou aprovação de crédito.

### Objetivos prioritários
1. Explicar em poucos segundos o que é a VYTRIA e para quem serve.
2. Levar visitantes interessados a criar uma conta ou entrar.
3. Ajudar usuários cadastrados a concluir a configuração inicial.
4. Facilitar o acesso às áreas habilitadas: assistente de IA, financeiro, perfil e demais módulos realmente disponíveis.
5. Transmitir confiança com informações claras sobre privacidade, segurança, integrações e limitações.

## 2. Públicos e necessidades

- Visitante: entender a proposta, os benefícios, os limites e como começar.
- Usuário cadastrado: acessar suas ferramentas e dados próprios com segurança.
- Usuário financeiro: consultar e organizar dados financeiros que ele próprio cadastrou ou autorizou integrar.
- Usuário de IA: pedir ajuda, desenvolver ideias e continuar conversas sem perder contexto.
- Administrador autorizado: administrar somente recursos e dados permitidos pelo seu papel, com trilha de auditoria.

## 3. Mapa do site

### Área pública
- / — Página inicial: proposta de valor, principais recursos, como funciona, perguntas frequentes e chamadas para cadastro.
- /recursos — Visão geral dos módulos e estado de disponibilidade.
- /como-funciona — Explicação do fluxo, cadastro, consentimentos e integrações.
- /seguranca-e-privacidade — Como os dados são protegidos, o que é coletado, integrações, direitos e canais de contato.
- /termos — Termos de uso.
- /privacidade — Política de privacidade.
- /entrar e /criar-conta — Autenticação, recuperação e avisos de segurança.

### Área autenticada
- /app — Painel inicial com atalhos e estado das configurações.
- /assistente — Assistente VYTRIA, histórico e gestão de memória/consentimento.
- /financeiro — Visão financeira, carteira, transações, rendimentos e relatórios; mostrar somente dados disponíveis e autorizados.
- /conexoes — Integrações bancárias, estado de conexão, consentimento, sincronização e desconexão.
- /comunidade — Recursos comunitários, se estiverem habilitados.
- /perfil — Dados da conta, idioma, sessões, preferências e segurança.
- /ajuda — Suporte e orientações.

**Regra:** esta é a arquitetura-alvo. Não criar links para páginas inexistentes nem apresentar como ativo um recurso que ainda esteja em teste ou indisponível.

## 4. Jornada de conversão

1. Visitante chega à página inicial.
2. Entende a proposta e identifica um recurso relevante.
3. Clica em “Criar conta” ou “Entrar”.
4. Recebe explicação objetiva sobre os dados necessários e os termos.
5. Conclui cadastro e validação.
6. Chega ao painel com próximos passos claros.
7. Só conecta serviços financeiros depois de consentimento específico e explicação do escopo.
8. Retorna ao painel para usar os recursos autorizados.

### Chamadas para ação
- Primária: Criar minha conta.
- Secundária: Conhecer a plataforma.
- Para usuários existentes: Entrar na VYTRIA.
- Para integrações: Conectar com autorização — nunca sugerir conexão sem consentimento.

Evitar urgência artificial, contadores falsos, depoimentos inventados, garantias de renda ou mensagens que induzam o usuário a compartilhar credenciais bancárias.

## 5. Conteúdo da página inicial

1. Hero: frase simples que explique o valor da VYTRIA; uma chamada primária e uma secundária.
2. Problema e proposta: mostrar como a plataforma ajuda a organizar ideias e informações em um só ambiente.
3. Recursos: IA, organização financeira e integrações, com etiquetas “Disponível”, “Em teste” ou “Em breve” baseadas no estado real.
4. Como funciona: cadastro → configuração → consentimento → uso.
5. Confiança: explicar autenticação, proteção de dados e limites das integrações sem alegar certificações não obtidas.
6. FAQ: custos, dados, bancos suportados, cancelamento, suporte e limitações.
7. CTA final: criar conta ou entrar.
8. Rodapé: termos, privacidade, segurança, contato e identificação legal aplicável.

## 6. Requisitos de experiência

- Mobile-first, acessível e rápido em conexões móveis.
- Navegação consistente e estados claros de carregamento, vazio, erro e sucesso.
- Formulários com rótulos, validação acessível e mensagens sem revelar se uma conta existe.
- Não exibir telas privadas antes da autenticação; redirecionar para login e preservar o destino solicitado.
- Após logout, limpar dados sensíveis em memória e armazenamento conforme o desenho de sessão.
- Não confundir dados de demonstração com dados reais; identificar explicitamente o ambiente Sandbox/Preview.
- Não simular conexão bancária, saldo, rendimento ou operação real em modo de demonstração.

## 7. Requisitos funcionais e de confiança

- Autorização sempre verificada no backend; ocultar botão no frontend não é controle de acesso.
- Identidade da conta derivada de credencial validada, nunca confiada a partir de account_id enviado pelo navegador.
- Consentimento granular para integrações e memória da IA.
- Histórico e dados financeiros isolados por conta.
- Ações financeiras sensíveis exigem confirmação explícita e idempotência.
- Exibir origem e data de atualização dos dados financeiros.
- Nunca solicitar senha bancária diretamente à VYTRIA; usar o fluxo seguro do provedor autorizado.
- Informar claramente quando uma informação é demonstrativa, estimada ou indisponível.

## 8. Métricas de produto

Medir, sem coletar conteúdo sensível desnecessário:
- visitas à página inicial;
- cliques em cadastro;
- conclusão de cadastro;
- conclusão de configuração inicial;
- ativação de recursos;
- retorno e retenção;
- erros de autenticação e integração;
- abandono de formulários.

Não registrar tokens, senhas, CPF em claro, payloads financeiros ou conteúdo privado de conversas em analytics.

## 9. Critérios de aceite

- Cada chamada para ação leva a uma rota existente e funcional.
- O usuário não autenticado não consegue visualizar nem consultar dados privados.
- O usuário autenticado vê somente os próprios dados.
- Recursos em teste são identificados como teste.
- A experiência funciona em telas pequenas e com teclado/leitor de tela.
- Termos, privacidade, consentimentos e suporte estão acessíveis.
- Nenhuma mudança visual remove validações ou controles de segurança existentes.
- Testes funcionais e de isolamento passam antes de qualquer publicação.
