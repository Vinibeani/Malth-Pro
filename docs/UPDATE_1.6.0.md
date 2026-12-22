# Malth Pro 1.6.0 e Leonardo 0.3.0

O aplicativo e o firmware mudam juntos nesta versão. O aplicativo 1.6.0 ainda conversa com o firmware 0.2.9, mas as melhorias de força, a proteção do centro e o medidor de limite só existem no 0.3.0.

## Force Feedback

| Opção | Antes | Agora |
| --- | --- | --- |
| Força de inércia | Uma contagem do encoder pedia 100% da força | A aceleração vem de uma velocidade suavizada (~32 ms). A mesma contagem pede 8% (4000 CPR) ou 19% (1600 CPR) |
| Força de atrito | Ligava e desligava a cada contagem em giro lento | Cresce até 1/16 de volta por segundo e fica constante acima disso |
| Força mínima | Saltava de 0 direto para o mínimo | Sobe em rampa no primeiro quarto do valor escolhido |
| Batentes | Empurravam com a mesma força na volta e o volante quicava | Força cheia contra quem empurra ou segura; alivia conforme o volante volta |
| Força constante | Direta | Sem mudança |

Os percentuais do perfil continuam os mesmos, mas **a sensação de inércia, atrito e força mínima muda**. Reveja esses três ajustes depois de gravar.

A aba Force Feedback mostra a **força pedida agora** e o tempo **no limite**. No limite, o jogo pede mais do que a força máxima permite e os detalhes se perdem. Em curva normal, deixe perto de zero, reduzindo o ganho no jogo. Picos em zebras e no batente são normais. O medidor mostra o comando enviado ao motor, não o torque.

### Ponto de partida

1. Força mínima em 0%. Suba de 1 em 1 até o volante responder a forças leves. Os guias citam de 3% a 12%. Se tremer parado, abaixe.
2. Ajuste o ganho no jogo olhando **No limite**.
3. Amortecimento, atrito e inércia só atuam se o jogo enviar esses efeitos. Se oscilar, reduza o ganho do efeito.

### Referências

- [USB PID 1.0](https://www.usb.org/sites/default/files/documents/pid1_01.pdf): métrica de cada condição (posição, velocidade, aceleração).
- [Janabi-Sharifi, Hayward e Chen, 2000](https://cim.mcgill.ca/~haptic/pub/FS-VH-CSC-TCST-00.pdf) e [Colgate e Brown, 1994](https://cim.mcgill.ca/~hayward/Teach/papers/Part-II/Colgate-Brown-94.pdf): ruído ao derivar a posição do encoder.
- [Richard, Stanford](http://bdml.stanford.edu/oldweb/touch/publications/richard_thesis.pdf): atrito perto da velocidade zero.
- [Weir e Colgate](https://web.stanford.edu/class/cs277/resources/papers/Weir2008.pdf): estabilidade de paredes virtuais.
- [OpenFFBoard](https://github.com/Ultrawipf/OpenFFBoard/wiki/Configurator-guide) e [Arduino-FFB-wheel](https://github.com/ranenbg/Arduino-FFB-wheel): filtros e atrito linear abaixo de um limiar.
- [BoxThisLap](https://boxthislap.org/ffb-setting-suggestions/) e [Sim Racing Manual](https://simracingmanual.com/ffb/tuning/): rampa da força mínima, faixa de valores e saturação.

Parte dos artigos foi consultada só pelo resumo dos resultados de busca. As constantes (32 ms, 1/16 de volta por segundo, meia volta por segundo no batente) foram escolhidas para este encoder e testadas em emulador. Falta confirmar no volante.

## Reinício da placa em uso

- Se o Leonardo reiniciar sem perder a energia, a força fica desligada. O aplicativo pede para deixar o volante reto e clicar em **Centralizar**. Antes, a posição do momento virava o centro e a força voltava sozinha.
- Sem o aplicativo, desligue o USB e a fonte por alguns segundos e ligue com o volante reto. Religar rápido demais pode contar como reinício.
- **Sobre → Diagnóstico ao vivo** mostra quantos reinícios houve e se o último foi programa travado (watchdog) ou outra causa (queda de tensão, botão de reset). O aviso também aparece uma vez se a placa for gravada pelo botão de reset.
- O diagnóstico mostra a folga de memória da pilha. No emulador, sem USB nem jogo, sobraram 204 bytes.

## Aplicativo

- Sem versão web: a interface fica dentro do programa e não há mais página avulsa na pasta de instalação.
- Excluir perfil pede confirmação.
- Textos corrompidos corrigidos nas mensagens de conexão.
- Avisos no topo, sem cobrir botões. Painel de curvas mais largo e legível. Mapa de botões em quatro colunas. Mais contraste nos textos secundários.
- Electron 44.13.3.

## Roteiro de bancada

Nenhum item abaixo foi feito ainda.

1. Potência desligada: gravar o HEX 0.3.0, abrir o aplicativo e conferir a versão em Sobre.
2. Apertar o botão de reset com o aplicativo aberto: deve aparecer o pedido para centralizar.
3. Potência ligada, força máxima em 25%: batente dos dois lados, soltar o volante e ver se ele para sem quicar.
4. No jogo: girar devagar e procurar trancos; conferir **No limite** em curva normal.
5. Repetir a colisão que reiniciava a placa e anotar a causa mostrada no diagnóstico.

Elétrica, que o programa não resolve: capacitor cerâmico de 100 nF nos terminais do motor, terra em estrela, ferrite ou isolador no USB. Se a causa do reinício for "queda de tensão", comece por aqui.

Para voltar atrás, grave `Malth Pro-v0.2.9.hex`, que acompanha o ZIP das fontes.
