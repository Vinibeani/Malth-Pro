# Malth Pro 1.5.9 · Firmware Leonardo 0.2.6

## Identificação do Arduino no Windows

Na versão 0.2.5, o Windows abria a interface HID, mas o aplicativo ficava aguardando o volante. O log de 05/12/2026 registrou tentativas repetidas de `HELLO` expirando em 2,5 segundos. O mesmo dispositivo respondeu ao voltar para o 0.2.4.

O número de registradores subiu de 65 para 104. A resposta passou a ocupar 128 bytes com a quebra de linha, além do terminador de string. O buffer de 128 bytes reservava o último espaço para o terminador e eliminava a quebra de linha. Sem ela, o aplicativo não entregava a resposta ao leitor de mensagens.

O firmware 0.2.6 dimensiona o buffer pelo tamanho da própria mensagem e a envia completa pelo canal HID. O teste de sessão reproduziu a falha com a implementação anterior e confere todos os bytes, inclusive a quebra de linha no terceiro relatório HID. Um teste do aplicativo confirma a identificação com a resposta dividida nesses três relatórios.

## Atualização

Quem usa o aplicativo 1.5.8 pode gravar somente **Malth Pro-v0.2.6.hex**. O instalador **1.5.9** inclui o HEX revisado para instalações novas. A correção usa o mesmo formato de perfil e os mesmos 104 registradores. O firmware compilado ainda aguarda confirmação no volante físico.

## Mola e força do batente após voltar ao 0.2.4

A captura do aplicativo mostra **Perfil local · não aplicado**. O perfil local registrado continha curvas progressivas do acelerador e da embreagem e filtro da força constante em 100%. Esses parâmetros exigem os registradores introduzidos no 0.2.5. Quando encontra esses valores em uma sessão de 65 registradores, o aplicativo recusa o envio do perfil inteiro.

Na leitura direta do 0.2.4, o Arduino continuava com força mínima de 5%, força máxima de 50% e efeito fora do jogo desligado. Em uma série de 192 amostras, o encoder variou de −1.583 a +1.748 contagens, dentro da meia faixa de 2.000, com força calculada zero. A série confirma a leitura do encoder e o estado do efeito local. O torque no batente com o perfil novo continua por verificar.

**Força de mola** regula o efeito de mola vindo do jogo. Para testar antes de abrir um jogo, selecione **Mola** em **Efeito fora do jogo** e salve o perfil na placa. A força máxima é um teto do comando, e a intensidade do batente aumenta gradualmente a partir do limite de curso. O controle de força mínima define o piso dos comandos diferentes de zero.

Em emulação, os testes exercitaram mola, amortecimento e atrito fora do jogo nos dois sentidos, além do cálculo dos efeitos PID e da comutação PWM.
