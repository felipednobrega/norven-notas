# Nórven — Notas e tarefas

O Nórven abre com o tema **Preto**. Use o botão de sol ou lua na barra superior ou escolha **Configurações → Aparência → Claro**. A escolha fica salva no aparelho.

O nome anterior era Elo. O identificador do app, a pasta dos dados e os formatos de backup continuam compatíveis com instalações anteriores.

Projeto com alvos para Windows, macOS, Android e iOS. Não é um PWA. O instalador Windows inclui o runtime necessário. Android/iOS usam armazenamento SQLite nativo, e a captura automática do WhatsApp depende de serviço vinculado. Veja [plataformas e estado dos builds](docs/PLATFORMS.md).

Código na versão **1.2.2**: notas offline, cadernos, anexos, seleção de mensagens do WhatsApp, agenda, lembretes, perfil local e compartilhamento por e-mail. O uso não exige conta. A nova interface móvel foi testada em navegador com simulação do adaptador nativo. A validação em celulares físicos continua pendente.

## Instalar e usar

1. Compile o alvo desejado conforme as instruções abaixo e em [docs/PLATFORMS.md](docs/PLATFORMS.md). Os instaladores são gerados em `release/`, que fica fora do versionamento.
2. Crie notas de texto, listas de tarefas e cadernos. No celular, os cadernos iniciais não contêm notas de exemplo.
3. Clique em **Conectar WhatsApp** e escaneie o QR Code em **Aparelhos conectados** no celular.
4. Marque somente os grupos desejados. Conversas individuais não são importadas.
5. Importe o histórico disponível ou acompanhe novas mensagens enquanto o aplicativo estiver aberto e conectado.
6. Na caixa de entrada, selecione mensagens e clique em **Guardar**. Escolha o caderno e uma nota nova ou existente.

O Wi-Fi fornece a conexão; a leitura depende da vinculação por QR Code. O aplicativo não intercepta a rede. A conexão inicial depende de Chrome ou Edge instalado; as notas funcionam sem esses navegadores e sem internet.

## Arquivos e exportação

- Imagens, vídeos e áudios disponíveis no WhatsApp podem ser baixados (até 20 MB por arquivo). Ative a opção ao selecionar grupos.
- Arquivos locais podem ser anexados às notas (até 300 MB cada, 10 por envio).
- Notas e mídias já baixadas ficam disponíveis offline. Formatos de vídeo/áudio dependem dos codecs do Chromium.
- Cada nota pode ser exportada em Markdown ou PDF. PDFs incluem texto e imagens; áudios e vídeos aparecem identificados como anexos, sem reprodução embutida.
- Em **Arquivos e backup** no menu lateral ou **Configurações → Arquivos**, exporte um backup `.elo`, que contém uma cópia consistente do SQLite e os arquivos de mídia. A importação mescla os registros sem apagar os existentes. A sessão WhatsApp não entra no backup.
- Importe conversas `.txt` exportadas pelo WhatsApp (texto somente) e notas `.md`/`.txt`. O Markdown do Nórven mantém o título, as etiquetas e as tarefas marcadas. Conversas importadas de Markdown são notas de texto. Para restaurar arquivos e vínculos, use o backup do mesmo tipo de dispositivo.
- **Exportar PDF** gera um documento A4 com capa compacta, numeração, tarefas e mensagens organizadas por data. No navegador, o download é direto. Imagens locais compatíveis de até 20 MB recebem uma prévia. Os demais anexos são identificados pelo nome.
- Após o build, `node tests/documents-ui.mjs` testa o download de PDFs e Markdown e a restauração repetida em outro banco temporário. Usa Chrome sem interface gráfica e dados fictícios.
- A importação traz o histórico que o WhatsApp Web disponibilizar. Mensagens apagadas, mídias expiradas e partes de histórico não disponibilizadas não podem ser recuperadas.

## Dados e desempenho

Dados em `%APPDATA%/Elo`: SQLite com WAL, índices e busca FTS5; anexos no disco; sessão em pasta separada. Inbox é uma área de revisão persistida localmente. **Guardar** organiza as mensagens escolhidas em notas. Lixeira é reversível. Nenhum serviço de IA ou nuvem recebe as notas.

A interface carrega até 60 notas ou 50 mensagens por página. Mensagens são importadas em lotes de 100, com IDs únicos para evitar duplicação. Ao fechar a janela, o editor aguarda o salvamento e o serviço encerra a sessão.

A integração utiliza `whatsapp-web.js`, independente e não oficial. Alterações do WhatsApp podem exigir atualização; não há garantia de compatibilidade permanente.

## Desenvolvimento

Requer Node 24+ e pnpm. `pnpm install`, `pnpm dev`, `pnpm test`, `pnpm build`. `pnpm desktop` abre a versão desktop após build e instalação do Electron. `pnpm dist:win` gera o instalador, com Node embarcado. O pacote é local e não possui certificado comercial de assinatura digital.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm build
pnpm desktop
```

Para Android: `pnpm exec cap sync android` e, na pasta `android`, `./gradlew assembleDebug` (Windows: `gradlew.bat assembleDebug`). O script PowerShell [scripts/android-build.ps1](scripts/android-build.ps1) também prepara ferramentas locais e compila; a preparação requer autorização para baixar ferramentas e aceitar os termos oficiais do SDK.

O workflow [Aplicativos nativos](.github/workflows/native-builds.yml) pode ser iniciado manualmente na aba Actions para gerar artefatos Android, macOS e simulador iOS. O artefato do simulador não instala em iPhone real. APKs de teste gerados em máquinas diferentes podem ter assinaturas diferentes.

O repositório contém código, projetos nativos e documentação. Banco de dados, anexos pessoais, sessão do WhatsApp, SDKs, dependências, certificados e instaladores locais são ignorados pelo Git.

Testes cobrem persistência/reabertura, busca com acentos, importação Android/iOS, deduplicação, seleção manual, paginação com horários iguais, isolamento de grupos, anexos, backup/restauração e origem de requisições. A conexão de ponta a ponta com uma conta real exige o QR Code do proprietário e não foi realizada automaticamente.


## Android, iPhone e Mac

Consulte [docs/PLATFORMS.md](docs/PLATFORMS.md) para gerar os aplicativos, requisitos de assinatura e limitações de validação nesta máquina. Para sincronização segura entre serviço e celulares, veja [docs/SYNC.md](docs/SYNC.md).

## Agenda e lembretes

A agenda inclui calendário mensal, compromissos, lembretes recorrentes, passos, notas vinculadas e ações de concluir e adiar. Consulte [docs/REMINDERS.md](docs/REMINDERS.md) para os avisos por plataforma.

## Versão web

[Abrir o Nórven](https://norven-notas.vercel.app/). Esta versão estática grava notas em SQLite via WebAssembly e guarda o banco e os anexos no IndexedDB do navegador. Ela não envia as notas à Vercel. Quem usa o mesmo perfil do navegador tem acesso aos mesmos dados. Limpar os dados do site ou encerrar a navegação privada pode apagar as notas. Use **Arquivos e backup** para exportar e restaurar um arquivo `.elo-mobile` em outro navegador. Não há sincronização automática entre dispositivos.

Importe conversas em `.txt`. O vínculo direto do WhatsApp por QR Code continua no aplicativo para computador. Os avisos da agenda na web aparecem dentro da página enquanto ela está visível.

Para atualizar a publicação, execute `pnpm build:web`. Copie apenas o conteúdo de `dist-web` e o arquivo `vercel.web.json` renomeado para `vercel.json` para a pasta de publicação vinculada ao projeto `norven-notas`. Execute `vercel deploy --prod` nessa pasta. Teste o endereço público com `node tests/web-ui.mjs https://norven-notas.vercel.app/`. O teste usa perfis temporários do Chrome, verifica a persistência, exporta PDF e Markdown e restaura um backup com anexo.

## Planejamento

[Melhorias pesquisadas, prioridades e pendências](docs/CRONOGRAMA.md)
