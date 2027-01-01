# Conta e recuperação do Nórven

1. Em um projeto Supabase dedicado, aplique a migração em supabase/migrations. Confira se o bucket norven-private é privado e se nenhuma outra política de Storage concede acesso amplo.
2. Ative o provedor Email e o cadastro no Auth. Em URL Configuration → Redirect URLs, adicione exatamente `com.elo.notas://auth/callback`. Mantenha links com `{{ .ConfirmationURL }}` nos modelos Confirm signup e Reset password. Para enviar fora da equipe do projeto, configure SMTP próprio. Teste criação de conta e novo acesso separadamente.
3. Copie .env.example para .env.local e informe a URL HTTPS do projeto e a chave pública sb_publishable_. Nunca inclua uma chave secreta no aplicativo. Recompile os clientes. Sem ambas as variáveis o aplicativo continua local.
4. Teste com uma conta sem dados pessoais. Crie uma nota com anexo, confira a data em Configurações e recupere em instalação limpa do outro sistema. Teste que outra conta não consegue ler a linha nem o arquivo. Só então distribua o APK.

## Desenvolvimento local

O botão Atualizar e os intervalos da cópia local estão descritos em [Arquitetura](ARQUITETURA.md). A ativação do Google no Supabase é independente da distribuição dos instaladores. Nunca gravar credenciais privadas neste arquivo.

## Como funciona

O e-mail identifica a conta. A partir da versão 1.6.2, entre com a senha do Nórven. Quem entrava com o link deve usar “Criar ou redefinir senha” uma vez. Abra a mensagem mais recente no aparelho que iniciou a solicitação, autorize abrir o Nórven e escolha uma senha de pelo menos oito caracteres. O verificador PKCE fica nesse aparelho. Se o Gmail separar a mensagem, procure em Atualizações e Spam. Um pedido de novo link substitui o anterior. O campo de compartilhamento do perfil é independente. A partir da versão 1.6.4, cada conta tem um espaço próprio no aparelho. Sair mantém os arquivos locais e exige novo login. O painel controla o acesso pela interface e não cifra o banco local.

Desde a versão 1.6.5 o identificador da conta do Supabase define a biblioteca. Computador e celular usam a mesma revisão JSON em norven_backups, no caminho mobile que já existia. O arquivo .elo do computador continua disponível para exportação local. A cópia desktop antiga permanece separada e pode ser importada em um computador sem biblioteca compartilhada.

Na versão publicada 1.6.5, o app consulta a revisão ao entrar, quando recupera a conexão, ao voltar ao primeiro plano e a cada 30 segundos enquanto estiver visível. Também há o botão “Sincronizar agora”. Depois de uma mudança local, aguarda 1,8 segundo e busca alterações remotas antes de enviar. A confirmação condicional da revisão impede a substituição de um envio concorrente. Se houver disputa, o aplicativo tenta novamente após consultar a revisão nova.

O perfil combina mudanças por campo. A partir da 1.6.8, com uma base comum, alterações concorrentes no mesmo campo do perfil ou da nota aguardam revisão em Conta e backup. Enquanto houver conflitos, as novas edições ficam locais. Ao aplicar, o aparelho confere as versões novamente. Conteúdos divergentes de uma nota permanecem no histórico local. Mantenha o relógio automático nos aparelhos. O limite é de 45 MiB para a cópia serializada, incluindo a mídia em base64, com até 21 MiB por anexo para recuperação móvel. Atualize todos os aparelhos antes de editar em mais de um.

Antes de desinstalar, faça backup manual, aguarde a data de confirmação e mantenha uma exportação externa. Uma cópia em andamento ou com erro não garante a recuperação das últimas alterações.

## Troca de conta a partir da versão 1.6.4

Em Conta e backup, selecione **Sair ou trocar de conta**. Entre com o outro endereço e senha. O primeiro acesso de cada conta exige internet. O último espaço pode ser reaberto offline se o usuário manteve a conexão e não saiu.

O banco antigo permanece no mesmo local para o usuário já vinculado. Quando há dados antigos sem dono, entrar com uma conta existente permite selecionar a opção de incluir os dados antigos e confirmar o endereço. A opção vem desmarcada. Para testar outra conta, mantenha a opção desmarcada. Uma conta nova começa separada. Depois de vincular, use exportação e importação para transferências intencionais.

Cada usuário tem banco SQLite, pasta de mídia e estado de envio separados por identificador do Supabase. O Windows usa a pasta accounts dentro do diretório de dados para os novos espaços. A troca aguarda o envio em curso. Pendências offline continuam no banco de origem e voltam a ser processadas quando essa conta é aberta.

O cadastro direto depende de Confirm email desativado no painel do projeto. Essa escolha permite criar uma conta sem confirmar a titularidade do endereço. Para distribuição pública, configure SMTP próprio e ative a confirmação. Os pedidos de redefinição de senha continuam sujeitos às restrições de entrega do serviço de e-mail.

## Acesso offline a partir da 1.5.1

A primeira vinculação precisa de internet. Com “Manter conectado” desmarcado, a sessão permanece em memória e reabrir o aplicativo exige login online. Com a opção marcada, a abertura usa o vínculo do aparelho, inclusive com a sessão remota expirada. Sair da conta bloqueia a próxima abertura. Revogar o acesso remoto interrompe o envio mas não apaga nem bloqueia as notas já disponíveis localmente. Proteja o aparelho com senha.

O estado local registra alterações pendentes e a revisão em trânsito. Na abertura, ao recuperar a conexão ou ao voltar para o app, a fila tenta enviar o backup pendente. Falhas temporárias têm novas tentativas de 5 segundos a 5 minutos enquanto o app executa. Se a resposta do servidor se perder, o app compara a revisão antes de enviar outra cópia. Não há serviço de envio com o aplicativo encerrado.

## Entrar com Google

O botão fica desativado enquanto o provedor estiver indisponível no projeto. A senha do Gmail é exclusiva do Google. Contas com o mesmo e-mail confirmado usam o vínculo automático de identidades do Supabase. Confira a titularidade dos cadastros antigos e ative a confirmação de e-mail antes de disponibilizar login social em produção. O Nórven nunca combina usuários com identificadores diferentes por comparação de endereço.

1. No Google Cloud, configure a tela de consentimento e crie um cliente OAuth do tipo Aplicativo da Web. Cadastre o endereço de retorno exibido em Supabase → Authentication → Providers → Google, no formato `https://<projeto>.supabase.co/auth/v1/callback`.
2. Informe o Client ID e o Client Secret exclusivamente no painel do Supabase, ative Google e salve. Se o consentimento estiver em teste, inclua as contas autorizadas no Google Cloud.
3. Confira o retorno ao Nórven em Redirect URLs conforme o passo 2 no início deste documento. Reabra a tela de login com internet. A opção aparece quando o projeto confirma que o provedor está ativo.
4. Teste em instalação separada com dados fictícios. Em Conta e backup, use “Criar ou alterar senha” para definir uma senha própria depois de entrar com Google.

Consulte a [configuração do Google no Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).

## Transferência incremental na versão 1.6.0

A partir desta versão, o backup de celular separa lotes das tabelas e arquivos de mídia. O computador divide cópias maiores que 512 KiB em blocos. Cada nova revisão reutiliza os blocos idênticos da revisão anterior e só publica o índice após enviar as partes novas. Na recuperação o cliente valida os tamanhos e resumos SHA-256 antes da importação. O limite da cópia completa continua em 45 MiB. O aplicativo ainda monta uma cópia local completa e a transferência economizada depende da alteração.

O cliente 1.6 lê os backups antigos. Para recuperar uma nova cópia em blocos, use 1.6 ou posterior. Antes de atualizar, guarde uma exportação local fora do aplicativo. Uma falha depois de enviar os blocos e antes de confirmar a revisão pode deixar objetos sem referência no Storage.

Os rascunhos ficam somente no SQLite local. Notas protegidas usam uma senha por nota e não oferecem recuperação por e-mail. O histórico guarda as versões do conteúdo protegido também cifradas. O banco, os cadernos e os metadados comuns não são cifrados por este recurso.
