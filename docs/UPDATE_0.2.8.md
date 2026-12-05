# Firmware Leonardo 0.2.8 · Filtros de force feedback

O filtro da força constante e os filtros de amortecimento, atrito e inércia agora calculam o peso a partir de cada percentual escolhido. Zero aplica o sinal diretamente. Os percentuais intermediários preservam a ordem de suavização. A resolução inteira do Leonardo ainda pode produzir o mesmo comando de saída para diferenças muito pequenas.

O filtro agora arredonda o erro restante em direção a zero. Isso elimina o resíduo que podia manter a ponte habilitada com o volante parado e a força mínima acima de zero. O amortecimento e o atrito locais chegam a repouso sem comando ao motor. A mudança preserva a mola proporcional e a atuação do batente rígido no limite escolhido.

A inércia calcula a aceleração pela variação da velocidade do encoder antes do filtro de amortecimento. O ajuste de amortecimento deixa de interferir no cálculo da inércia. O filtro de inércia regula a suavização dessa aceleração.

O HEX separado funciona com os aplicativos 1.5.8 e 1.5.9 e mantém o formato do perfil. O instalador publicado com a versão 1.5.9 também inclui o firmware 0.2.8. Em simulação AVR, passaram 707 verificações, incluindo os 101 valores de filtro, simetria dos sinais, repouso com mínima de 5%, desligamento da ponte e independência da inércia. O HEX ocupa 28.466 bytes. A resposta tátil do 0.2.8 aguarda teste no volante.
