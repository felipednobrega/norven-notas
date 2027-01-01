# Nórven · mapa de manutenção

Este documento descreve a árvore de trabalho local. Antes de atribuir um comportamento ao aplicativo instalado, confira a versão exibida pelo aparelho. Compilar uma prévia com Vite não instala o aplicativo.

## Plano para o próximo redesenho

1. **Dados e recuperação.** Manter os testes de migração, isolamento, edição concorrente e recuperação. Antes de distribuir, validar em Android físico e Windows com uma conta de teste. Não apagar os dados da versão instalada para fazer o teste.
2. **Separação da interface.** Manter SQL e comunicação de rede fora dos cartões, editor e menu. O editor e os controles comuns já têm módulos próprios.
3. **Redesenho futuro.** Registrar as telas atuais em 320, 390, 768 e 1280 px, claro e escuro. Começar por cores, espaços e botões. Depois migrar o menu, biblioteca e editor, um componente de cada vez. Preservar foco, atalhos, toque, teclado virtual, áreas seguras e rolagem.
4. **Entrega sob solicitação.** Repetir testes, conferir assinatura e instalação sobre a versão anterior. Só alterar versão, instalar ou publicar quando autorizado.

## Onde mexer

| Responsabilidade | Arquivo principal | Cuidados |
| --- | --- | --- |
| Entrada, navegação e consultas | `src/main.jsx` | O estado da sessão é do Gate. Não duplicar a seleção de conta. |
| Menu lateral e configurações | `src/Sidebar.jsx`, `src/sidebar.css`, `src/Settings.jsx`, `src/settings.css` | Perfil no topo e rolagem independente da biblioteca. |
| Cabeçalho, saudação, captura rápida, cartões | `src/Library.jsx`, `src/library.css` | Today, QuickNote e NoteCard são pontos de troca independentes. |
| Tema, densidade e controles | `src/Appearance.jsx`, `src/theme.css`, `src/styles.css` | O modo e a paleta são independentes. O carregamento inicial usa `public/appearance.js` e, no Electron, `desktop/preload.cjs` e `desktop/main.cjs`. |
| Modal, teclado, mídia e mensagens | `src/UiPrimitives.jsx` | Manter rótulos acessíveis e o tratamento de foco. |
| Editor, fila de gravação, anexos | `src/Editor.jsx` | Concluir o salvamento antes de trocar de nota. Não substituir um rascunho em edição. |
| Voz, histórico, proteção | `src/Voice.jsx`, `src/NoteTools.jsx`, `src/locked.js` | Não colocar conteúdo decifrado no histórico ou nos registros de diagnóstico. |
| Arquivos, PDF e compartilhamento | `src/documents.js`, `src/notePdf.js`, `src/mobile/export.js` | O formato de exportação manual depende da plataforma. |
| Perfil e agenda | `src/profile/`, `src/reminders/` | A foto do perfil é um campo da conta. E-mail de compartilhamento não troca o proprietário. |
| Entrada e conexão legada | `src/Inbox.jsx`, `src/LegacyConnection.jsx` | Não usar o serviço legado de mensagens para sincronizar notas. |
| Login, vínculo e retorno OAuth | `src/cloud/Login.jsx`, `Account.jsx`, `session.js` | Segredo OAuth somente no Supabase. A identidade é o UUID autenticado. |
| Comunicação local | `src/localApi.js` | A interface chama api, post ou patch. A sincronização usa requestLocal para evitar um envio em loop. |
| Persistência | `server/index.js`, `server/database.js`, `src/mobile/storage.js`, `src/web/database.js` | Windows usa SQLite via Electron. Android usa o adaptador Capacitor. O adaptador web auxilia testes. |
| Contrato e importação | `server/organize.js`, `server/portable.js` | portableColumns fixa os campos e a ordem de inserção. Nunca montar SQL com nomes vindos do arquivo. |
| Sincronização | `src/cloud/syncEngine.js`, `shared.js`, `backup.js`, `parts.js` | Respectivamente coordenação, comparação, fila e armazenamento, verificação dos blocos. |

## Dados e ciclo de sincronização

- Cada UUID possui seu próprio banco e diretório de mídia. O espaço antigo sem proprietário permanece separado até vínculo explícito. Comparar endereços digitados não autoriza acesso.
- Cadernos contêm notas. Pastas formam relações entre cadernos. Fixações, versões, anexos e lembretes apontam para notas. Mensagens e notas se relacionam por note_messages. A lixeira usa deleted. Um item ausente em uma cópia não equivale a uma exclusão.
- O marcador local fica em norven_device no Windows e na chave norven_cloud de settings no celular. revision identifica a cópia confirmada, inFlight identifica um envio e dirty sinaliza trabalho local. base guarda os dados de comparação. Não colocar tokens de sessão em backups.
- A fila consulta norven_backups por proprietário e tipo mobile, nome histórico da cópia JSON compartilhada. O arquivo desktop anterior é legado. O Storage privado mantém os blocos. Uma atualização com revisão anterior incorreta deve falhar e ser tentada novamente após nova leitura.
- Atualizar força a leitura remota. A comparação automática local ocorre no início e em intervalos de até dois minutos durante as verificações em primeiro plano. A consulta de revisão ocorre a cada 15 segundos com o app visível. Sem conexão, o dispositivo guarda o trabalho local. O sistema operacional pode suspender tarefas em segundo plano.
- Com uma base comum, shared.js combina campos independentes e informa divergências à fila. ConflictReview.jsx exibe os pares sem persistir outra cópia dos textos. Ao aplicar, uma nova leitura valida os resumos e a geração local. Conteúdo e tipo permanecem juntos. A agenda é comparada por compromisso, sem considerar o horário da última notificação. A hierarquia é revisada por caderno e a combinação que geraria um ciclo exige escolher uma estrutura completa. O histórico exibe até dez versões.
- Rascunhos rápidos, preferências visuais e estado de sessão são locais. A comparação de conteúdo não revalida todos os bytes de mídia já presentes em disco. A cópia serializada tem limite de 45 MiB e cada anexo de 21 MiB para intercâmbio. Não apagar um arquivo pendente para liberar o envio.

## Como reproduzir e validar

1. Executar `node --test tests/*.test.js`. Os testes de motor usam duas bibliotecas independentes. Os testes móveis usam SQLite em memória e simulam a ponte nativa.
2. Com a configuração local do Supabase, executar `npm run build` e `node tests/cloud-ui.mjs`. O teste intercepta as chamadas externas com contas fictícias. Validar o botão, os avisos offline e o isolamento.
3. Em dispositivos reais, criar uma nota descartável no celular. Atualizar primeiro nele e depois no notebook. Conferir as contagens de ativas, arquivadas e lixeira. Repetir no sentido inverso. Desconectar os dois, editar texto em um e marcar favorito no outro. Reconectar em ordem inversa e conferir texto, histórico e favorito.
4. Se houver diferença, registrar apenas plataforma, versão, horário, contagens e estado da última confirmação. Não registrar texto, foto, tokens ou chaves. Verificar UUID, filtros e lixeira antes de restaurar. Exportar ambas as cópias antes de qualquer ação destrutiva.

## Organização e captura · 1.6.8

- Organize.jsx e Sidebar.jsx guardam as preferências em local_layout e local_positions no SQLite de cada espaço. As tabelas ficam fora das cópias portáteis. Para testar, altere a ordem, recarregue o app e troque de conta.
- batchOperation em server/organize.js produz a operação parametrizada nos dois adaptadores. Eles verificam todos os IDs dentro da transação antes de atualizar.
- Scan.jsx faz a digitalização e a revisão do texto. vite.config.js empacota worker, modelo de português e WebAssembly do Tesseract. Preview.jsx carrega PDF.js por demanda. Teste a versão sem conta com node tests/medium-ui.mjs.
- QuickNoteWidget.java envia um intent explícito à atividade do Android. A captura abre somente depois do fluxo de acesso. O widget não exibe conteúdo do banco.
