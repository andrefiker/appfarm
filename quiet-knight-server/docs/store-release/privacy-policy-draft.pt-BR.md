# Política de privacidade — Quiet Knight Forest

**RASCUNHO PARA REVISÃO. Não publicar este texto com campos pendentes.**

Versão candidata: 1.6.24. Data da revisão: 5 de dezembro de 2026.

## Pendências do responsável antes da publicação

- Confirmar o nome do responsável pela operação e o endereço de contato público.
- Confirmar os provedores, regiões de processamento, retenção de logs e política de expiração de backups. O código do aplicativo, sozinho, não comprova essas configurações.
- Validar e implantar o fluxo de exclusão com dados sintéticos; verificar a página externa em produção.
- Definir a faixa etária pretendida e responder aos questionários da loja de acordo com o público real.
- Publicar a versão aprovada em uma página HTTPS pública e incluir o acesso no aplicativo. Este arquivo Markdown não substitui a URL pública exigida pela loja.

---

## 1. Quem opera o aplicativo

Quiet Knight Forest é um aplicativo de xadrez operado por **[NOME DO RESPONSÁVEL A CONFIRMAR]**. Para dúvidas sobre dados pessoais, correção de informações ou outras solicitações, entre em contato pelo endereço **[EMAIL PÚBLICO A CONFIRMAR]**.

Esta política descreve a versão identificada acima. Novos recursos de compra, publicidade ou análise de uso exigem uma revisão desta política antes de serem disponibilizados.

## 2. Jogo local e arquivos no dispositivo

É possível jogar contra o computador e usar recursos locais de estudo sem criar uma conta. O motor de xadrez utilizado nessas funções é executado no dispositivo. Posições, partidas locais, preferências e arquivos de estudo podem permanecer no armazenamento do aplicativo ou navegador.

Quando você exporta uma partida, posição ou outro arquivo, escolhe o destino. Esses arquivos exportados podem continuar existindo fora do aplicativo mesmo depois de excluir uma conta ou desinstalar o aplicativo. Recursos online, incluindo partidas com outras pessoas e recuperação de conta, precisam de conexão com a internet.

## 3. Conta opcional e partidas online

Ao criar uma conta, usamos o nome de usuário escolhido (Knight ID), um identificador de jogador e registros de criação e atualização. Senhas, códigos de recuperação e tokens de sessão são armazenados em forma derivada por funções criptográficas; não são exibidos a outros jogadores.

Para fornecer partidas e histórico online, o serviço processa informações como nomes de jogadores, lances, posições, resultado, pontuação e horários das partidas. Algumas dessas informações são visíveis ao adversário e a pessoas que tenham acesso ao respectivo jogo. Links de convite permitem acesso a uma posição de jogador e devem ser compartilhados somente com as pessoas desejadas.

As informações de conta são usadas para autenticação, recuperação, continuidade entre dispositivos e apresentação do histórico. Não descrevemos a conta como obrigatória para jogar localmente.

## 4. Notificações e segurança operacional

Se você ativar notificações, o serviço poderá armazenar o endereço de entrega da assinatura, chaves de entrega e informações que relacionam a assinatura à partida e, quando aplicável, à conta. A disponibilidade também depende do dispositivo, navegador e serviço de notificações.

O serviço usa identificadores derivados do endereço de rede para limitar tentativas abusivas. No código auditado, essas chaves de limitação expiram após uma hora. Os sistemas de hospedagem podem produzir registros operacionais próprios: **[CONFIRMAR CONTEÚDO, PROVEDORES E PRAZOS DOS LOGS]**.

## 5. Serviços que processam os dados

As funções online são atendidas pela infraestrutura do Quiet Knight, incluindo armazenamento PostgreSQL e Redis. **[CONFIRMAR QUAIS EMPRESAS OPERAM A HOSPEDAGEM, BANCO E ENTREGA DE NOTIFICAÇÕES, SUAS REGIÕES E O PAPEL DE CADA UMA]**.

O aplicativo auditado não contém SDK de publicidade nem SDK de analytics. Isso não significa que nenhuma informação saia do dispositivo: conta, multiplayer e notificações utilizam o serviço online descrito acima. A versão candidata não implementa compras dentro do aplicativo.

## 6. Retenção e exclusão

Os dados locais ficam no dispositivo até que você os remova ou use os controles aplicáveis. Dados da conta e histórico online são mantidos para prestar os serviços da conta, observada a exclusão descrita nesta seção. As sessões de autenticação expiram após 30 dias e podem ser revogadas antes disso.

**Texto condicionado à aprovação e implantação do fluxo candidato:** você poderá solicitar a exclusão pelo painel da conta no aplicativo ou pela página pública **[URL DE EXCLUSÃO A VALIDAR]**. O processo confirma sua identidade e explica o efeito da exclusão antes da solicitação.

Uma solicitação aceita desativa o acesso à conta e revoga suas sessões. O serviço continua o processamento até remover os dados da conta, credenciais, partidas pessoais contra o computador e assinaturas de notificação associadas. Registros de partidas compartilhadas podem permanecer para o adversário, sem o identificador e nome do usuário excluído. Partidas online ativas que envolvam a conta são encerradas, e os dados e acessos associados ao jogador excluído são removidos. A tela distingue uma solicitação aceita de uma exclusão concluída; não apresenta uma conta apenas desativada como excluída.

O comprovante técnico de uma solicitação concluída poderá ser mantido por até 30 dias, sem senha ou código de recuperação, para permitir a consulta do resultado; depois é removido. **[CONFIRMAR PRAZO OPERACIONAL DE CONCLUSÃO E PROCEDIMENTO PARA FALHAS PROLONGADAS]**.

Cópias que você ou outros jogadores tenham exportado, notificações já entregues e dados locais em outros dispositivos podem continuar existindo fora do alcance do serviço. **[CONFIRMAR PRAZOS DE BACKUP E O PROCEDIMENTO QUE IMPEDE O RETORNO DE CONTAS EXCLUÍDAS APÓS UMA RESTAURAÇÃO]**.

## 7. Seus pedidos e alterações da política

Você pode enviar dúvidas e solicitações sobre seus dados ao contato indicado na seção 1. Podemos precisar verificar sua identidade para proteger sua conta. Não envie sua senha nem seu código de recuperação por email.

Se o tratamento de dados mudar, atualizaremos esta política e a data de revisão. Alterações que exijam uma nova escolha do usuário serão apresentadas no contexto correspondente.

---

## Evidência usada na preparação

- Código: `identity.js`, `schema.sql`, `server.js`, `push-notifications.js`, `frontend/src/account-api.ts`, `frontend/src/knight-id.tsx`, `frontend/src/offline.ts` e implementação candidata de exclusão.
- Política oficial da loja: https://support.google.com/googleplay/android-developer/answer/10144311
- Declaração Data safety: https://support.google.com/googleplay/android-developer/answer/10787469

As pendências acima são bloqueios reais de publicação. Este texto não certifica que a operação em produção já corresponda à implementação candidata.
