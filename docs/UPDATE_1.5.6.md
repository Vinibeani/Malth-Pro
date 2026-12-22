# Ré do G27/G29 nos jogos

O aplicativo 1.5.6 inclui o firmware 0.2.4 para o Leonardo. Quem já usa o aplicativo 1.5.5 pode mantê-lo e atualizar somente o firmware. É a placa que identifica a marcha e envia o botão USB, inclusive com o aplicativo fechado.

No modo G27/G29, pressione a alavanca no neutro e leve-a ao encaixe da sexta. A placa envia o botão 24 enquanto a ré estiver engatada. Pode soltar a pressão no encaixe. Ao sair dele, a ré é liberada. Para engatar a sexta, entre no mesmo encaixe com a alavanca solta. Nesse caso a placa envia o botão 22. No ETS2, pela numeração relatada, esses botões correspondem a 23 e 21, respectivamente.

O firmware confirma o contato de D2 e aguarda cerca de 64 ms antes de publicar uma sexta normal. Isso dá tempo para o switch estabilizar num engate rápido. Um contato confirmado no neutro tolera uma interrupção de cerca de 120 ms no trajeto. Depois da escolha, pressionar ou soltar o switch dentro do encaixe mantém a marcha engatada. Para trocar entre sexta e ré, passe pelo neutro.

O teste de sessão executou o controlador no emulador AVR e verificou os bits do joystick a cada amostra durante o engate e o desengate. A compilação para Leonardo e a integridade do HEX foram verificadas. A confirmação no trambulador com o firmware 0.2.4 e no ETS2 está pendente. A gravação do HEX é uma etapa separada da instalação do aplicativo.
