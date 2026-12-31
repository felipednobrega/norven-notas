# Cronograma de melhorias do Nórven

Este arquivo guarda a lista de melhorias pesquisadas e o andamento de cada etapa. Ao consultar o que falta, comece por validações pendentes e itens parciais, depois pelas prioridades média e baixa. As etapas futuras ainda não têm data de entrega.

## Estado local após 1.6.5 · sem publicação

- [x] Na 1.6.5, biblioteca e perfil compartilhados por UUID. Recuperação da foto e de notas do celular confirmada no notebook. O limite de 45 MiB permanece.
- [x] Em desenvolvimento, ação Atualizar no cabeçalho, comparação do conteúdo por campo, contagens e verificação de alterações sem aviso da interface.
- [x] Módulos separados para o editor, os controles, API local e sincronização. Ver [mapa do código e plano de testes](ARQUITETURA.md).
- [ ] Testar o novo fluxo no Android físico e no Windows após autorização de atualização. Testar Google com o mesmo UUID do login por senha. O provedor está habilitado em teste.
- [ ] Reduzir a leitura de anexos nos envios. Oferecer escolha de versões conflitantes e sinalizar pendências no drawer. A reformulação visual fica para outra etapa.

## Etapa 1 · Versão de teste 1.6.0

| Prioridade | Trabalho | Situação e limites |
|---|---|---|
| Essencial | Rascunhos rápidos | Implementado. Um por caderno no SQLite do aparelho. Reabertura e troca de caderno preservam o texto. Não entram nos backups. |
| Essencial | Histórico | Implementado. Até dez versões anteriores do título, tipo e conteúdo por nota. Restaurar no editor. Não recupera anexos ou etiquetas. |
| Alta | Menu de ações cortado | Corrigido. Abre para cima ou para baixo e tem rolagem interna em telas baixas. |
| Alta | Fixar | Implementado. O menu de três pontos fixa ou desafixa a nota. A prioridade vale inclusive na paginação e na ordem alfabética. |
| Alta | Desfazer exclusão | Implementado no aviso após mover para a lixeira. A restauração pela lixeira continua disponível. |
| Alta | Pastas e subpastas | Implementado com cadernos aninhados. Use “Dentro de” ao criar ou alterar um caderno. A tela do pai exibe apenas as próprias notas. |
| Alta | Notas protegidas | Implementado com senha por nova nota de texto, em Mais opções de criação. Somente o texto é cifrado. Salvar e bloquear é manual. Não há recuperação de senha. Biometria, anexos protegidos e conversão de notas existentes ficam para depois. |
| Alta | Gravação de áudio | Implementada no editor. Parar e anexar salva o áudio. Teste com fonte simulada. Pendente verificar permissões e gravação em aparelhos físicos. |
| Alta | Editor dividido | Implementado em janelas de pelo menos 760 × 580 px. Exibe as notas carregadas na visualização e salva antes de trocar. |
| Alta | Transferência incremental | Implementada para backup por blocos. Na 1.6.0, celular e computador ainda tinham cópias separadas. Consulte o estado local acima. |

## Etapa 2 · Próximos passos de confiabilidade

- [x] 1.6.1 · Acesso real por e-mail e recuperação no Supabase. Uma nota fictícia editada foi restaurada com histórico e fixação em outro SQLite vazio, com adaptador móvel simulado. Dados de teste removidos depois da validação.
- [ ] Validar atualização sem desinstalar, permissões, microfone e restauração em um celular físico.
- [ ] Sincronizar cada nota entre celular e computador, detectar conflitos por nota e oferecer recuperação de versões concorrentes. Evitar reler todos os arquivos para cada backup.
- [ ] Indicador de sincronização e data da última confirmação no menu lateral. Hoje a confirmação fica em Conta e backup.
- [ ] Estudar desbloqueio biométrico e proteção para outros tipos de nota.

## Etapa 3 · Prioridade média

- [ ] Compactar ou recolher a saudação no celular horizontal. Mostrar próximo compromisso e total de tarefas como opções.
- [ ] Aumentar as áreas de toque de grade, lista, filtros e tarefas.
- [ ] Evitar cortes de nomes no tablet. Recolher a barra lateral, reordenar cadernos e reduzir rolagem no celular.
- [ ] Personalizar seções do menu. Oferecer acesso a fixadas e recentes.
- [ ] Seleção múltipla e organização manual dos cartões.
- [ ] Miniaturas de mídias e PDFs e indicação de lembrete no cartão.
- [ ] Digitalizar documentos, reconhecer texto de imagens e oferecer modelos de notas.
- [ ] Links entre notas e widget para captura na tela inicial.

## Etapa 4 · Prioridade baixa

- [x] 1.6.1 · Alturas adaptáveis e densidades Compacta, Normal e Expandida em Configurações. Preferência salva por aparelho. Em simulação com toque, grade e lista passaram nas três densidades e em seis tamanhos de tela, sem estouro horizontal.

## Critérios de revisão

Manter cores frias e neutras, modos preto e claro, navegação por toque e teclado e funcionamento offline. Ao atualizar este documento, preservar os itens ainda não entregues e distinguir o que foi testado por simulação do que foi validado em aparelho físico.

## Validação da versão 1.6.0

- 81 testes automatizados passaram. Os testes de interface também cobriram rascunhos, menus em seis tamanhos, fixação, restauração, áudio simulado, histórico, editor dividido e notas com senha.
- A simulação Android de migração da revisão 3 para a 4 conservou 33 notas, aceitou uma nova nota e passou na verificação de integridade.
- APK com o mesmo certificado de teste da versão 1.5.2 e código de versão 15. Instalador Windows x64 sem assinatura digital. O servidor incluído no pacote Windows foi aberto com dados temporários e o SQLite retornou integridade OK.
- O teste de transferência incremental usou armazenamento simulado. Depois de alterar uma nota com um anexo de teste de um milhão de caracteres, o segundo envio usou menos de 5 mil bytes de conteúdo, incluindo o índice. O teste recuperou a cópia em outra sessão.
