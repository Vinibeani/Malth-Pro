# Firmware Leonardo 0.2.7 · Batente rígido

O batente rígido passa a pedir a intensidade selecionada na primeira contagem do encoder que alcança o limite do lado correspondente. Um curso de 800° tem extremos de ±400°, um de 900° tem extremos de ±450° e um de 1080° tem extremos de ±540°. Se o limite cair entre duas contagens, vale a primeira do lado de fora. Ao voltar para dentro do curso, o firmware retira a contribuição do batente.

Com **Batente rígido** e **Força máxima** em 100%, o Leonardo pede 100% de PWM no sentido de retorno. Com o rígido em 100% e a máxima em 50%, a saída fica em 50% no limite. O ajuste **Batente suave** continua progressivo além do limite. Com os dois ativos, vale a maior contribuição restauradora, respeitando a máxima do perfil. A força mínima continua compensando a faixa baixa do motor. O torque disponível depende da fonte, da ponte H, do motor e da transmissão.

O HEX separado funciona com o aplicativo 1.5.8 ou 1.5.9 e usa o perfil já gravado. O instalador 1.5.9 inclui o HEX anterior, 0.2.6. Na geração desta revisão, a placa do projeto ainda estava no 0.2.6.

O teste automatizado percorreu os dois lados do limite para cursos de 799°, 800°, 900° e 1080°. No controlador emulado, o teste verificou a habilitação da saída, o canal PWM, a polaridade e o comando com tetos de 0%, 30%, 50% e 100%. Passaram 227 verificações de cálculo, 191 de sessão, 112 de efeitos, 93 de PWM e 76 de comutação. O HEX ocupa 28.508 bytes. A avaliação de torque com o novo firmware no conjunto físico continua pendente.
