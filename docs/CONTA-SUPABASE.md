# Conta e recuperação do Nórven

1. Em um projeto Supabase dedicado, aplique a migração em supabase/migrations. Confira se o bucket norven-private é privado e se nenhuma outra política de Storage concede acesso amplo.
2. Ative o provedor Email e o cadastro no Auth. Em Email Templates, coloque o código {{ .Token }} nos modelos Magic Link e Confirm signup. Para enviar fora da equipe do projeto, configure SMTP próprio. Teste criação de conta e novo acesso separadamente.
3. Copie .env.example para .env.local e informe a URL HTTPS do projeto e a chave pública sb_publishable_. Nunca inclua uma chave secreta no aplicativo. Recompile os clientes. Sem ambas as variáveis o aplicativo continua local.
4. Teste com uma conta sem dados pessoais. Crie uma nota com anexo, confira a data em Configurações e recupere em instalação limpa do mesmo tipo. Teste que outra conta não consegue ler a linha nem o arquivo. Só então distribua o APK.

## Como funciona

O e-mail identifica a conta. O código de uso único comprova o acesso à caixa postal. O campo de compartilhamento do perfil é independente. Cada instalação é vinculada a uma única conta. Sair mantém os arquivos locais e exige novo login. O painel controla o acesso pela interface e não cifra o banco local.

A tabela norven_backups aponta para a última cópia confirmada em Storage. O limite por arquivo é de 45 MiB incluindo anexos. O backup completo é agendado 12 segundos após alterações pela interface e pode ser iniciado manualmente. Após recuperar dados em outro aparelho, evite editar nas duas instalações. Se houver conflito de versões, exporte localmente as alterações pendentes. Não existe mesclagem contínua entre aparelhos. Computadores usam .elo e celulares usam .elo-mobile. O acesso ao e-mail original é necessário para recuperar a conta.

Antes de desinstalar, faça backup manual, aguarde a data de confirmação e mantenha uma exportação externa. Uma cópia em andamento ou com erro não garante a recuperação das últimas alterações.

## Acesso offline a partir da 1.5.1

A primeira vinculação precisa de internet. Depois, a abertura usa o vínculo do aparelho, inclusive com a sessão remota expirada. Sair da conta bloqueia a próxima abertura. Revogar o acesso remoto interrompe o envio mas não apaga nem bloqueia as notas já disponíveis localmente. Proteja o aparelho com senha.

O estado local registra alterações pendentes e a revisão em trânsito. Na abertura, ao recuperar a conexão ou ao voltar para o app, a fila tenta enviar o backup pendente. Falhas temporárias têm novas tentativas de 5 segundos a 5 minutos enquanto o app executa. Se a resposta do servidor se perder, o app compara a revisão antes de enviar outra cópia. Não há serviço de envio com o aplicativo encerrado.

## Transferência incremental na versão 1.6.0

A partir desta versão, o backup de celular separa lotes das tabelas e arquivos de mídia. O computador divide cópias maiores que 512 KiB em blocos. Cada nova revisão reutiliza os blocos idênticos da revisão anterior e só publica o índice após enviar as partes novas. Na recuperação o cliente valida os tamanhos e resumos SHA-256 antes da importação. O limite da cópia completa continua em 45 MiB. O aplicativo ainda monta uma cópia local completa e a transferência economizada depende da alteração.

O cliente 1.6 lê os backups antigos. Para recuperar uma nova cópia em blocos, use 1.6 ou posterior. Antes de atualizar, guarde uma exportação local fora do aplicativo. Não edite a mesma biblioteca em duas instalações ao mesmo tempo. A proteção por revisão impede substituir uma cópia concorrente, sem conciliação automática. Uma falha depois de enviar os blocos e antes de confirmar a revisão pode deixar objetos sem referência no Storage.

Os rascunhos ficam somente no SQLite local. Notas protegidas usam uma senha por nota e não oferecem recuperação por e-mail. O histórico guarda as versões do conteúdo protegido também cifradas. O banco, os cadernos e os metadados comuns não são cifrados por este recurso.
