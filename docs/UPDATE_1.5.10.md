# Malth Pro 1.5.10 e Leonardo 0.2.9

## Resposta da pista

O jogo pode misturar a direção e a textura em uma força constante que muda rapidamente. O Leonardo agora usa o comando atual em cada ciclo, sem suavização ou memória do comando anterior. Não há vibração artificial quando o jogo manda zero. A resposta depende dos efeitos enviados, do perfil e da montagem.

A tela mantém um ganho para cada efeito principal. As escalas de constante, mola e seno deixam de multiplicar esses ganhos. As ondas quadrada e triangular usam o nível enviado pelo jogo, com ganho local de 100%. O botão Ajuste fino saiu. Os filtros de amortecimento, atrito e inércia continuam independentes. O ganho de cada efeito e o ganho geral enviados pelo jogo continuam valendo. A força máxima limita a saída PWM mesmo no batente.

Os seis ganhos dos perfis novos começam em 100%. Quem já tem um perfil mantém os ganhos principais, inclusive zero, os limites, os batentes, o efeito fora do jogo e as calibrações. O preset de intensidade ainda ajusta os ganhos principais e os dois batentes. A seleção do preset não troca a força mínima nem a máxima.

## Atualização e conferência

Com o jogo fechado e a alimentação de potência desligada, instale o aplicativo e grave o HEX sem bootloader. Deixe o volante reto ao reiniciar. A instalação do aplicativo sozinha não grava o firmware.

O firmware lê os perfis antigos da EEPROM e neutraliza em memória os seis campos removidos. O programa preserva o protocolo 2 e os 104 registradores. A conexão usa CHECK para comparar o CRC-16 do perfil local com a configuração ativa, sem trocar o centro nem aplicar um perfil automaticamente. Se o rodapé indicar **Perfil diferente na placa**, a placa continua com seus valores. **Salvar** aplica o perfil escolhido, confere o CRC antes de pedir a gravação e aguarda a confirmação do Arduino. **Salvo só no computador** indica que a gravação na placa não foi confirmada.

## Validação

O teste de sessão AVR cobre variações pequenas, troca de sinal, comando zero, ganhos de 0%, 50% e 100%, leitura de perfis anteriores e limites do motor. A comparação com o EMC Utility M3 é funcional. Os arquivos de referência não permitem estabelecer equivalência de torque ou identificar sua implementação interna completa.

### Reprodução de sinais no simulador

Com os mesmos comandos de força constante de uma captura no ETS2, reproduzimos 513 amostras em cada compilação AVR. Os intervalos foram arredondados para ciclos de 2 ms. O cálculo usa as 492 últimas diferenças absolutas no PWM comandado, com ganho de 50%, força mínima de 5% e máxima de 50%. O volante permaneceu no centro virtual.

| Firmware | Filtro da constante | Variação média entre amostras |
| --- | --- | --- |
| 0.2.8 | 100% | 0,76 ponto percentual |
| 0.2.8 | 0% | 2,62 pontos percentuais |
| 0.2.9 | Removido | 2,62 pontos percentuais |

A captura é uma amostragem parcial do tráfego. O resultado mostra a diferença entre os filtros nessa sequência. Não mede torque nem compara o motor com o EMC.
