# Malth Pro 1.5.7 · Firmware Leonardo 0.2.5

## O que muda para quem dirige

- **Sentido do volante.** Em Configurações, marque **Inverter eixo do volante** se a direção aparece espelhada. O Leonardo transforma a posição enviada ao jogo e compensa o sentido do comando ao motor. A polaridade física independente do motor continua definida pela montagem.
- **Resposta dos pedais.** Na aba Principal, abra **Curvas e zonas dos pedais**. Selecione acelerador, freio ou embreagem e escolha Linear, Progressiva ou Curva S. O preset preenche dez pontos editáveis daquele pedal. O jogo recebe a conversão feita na placa.
- **Zonas mortas.** Os campos **Solto** e **Pressionado** recortam uma porcentagem de cada extremidade do curso capturado. O intervalo restante ocupa toda a entrada da curva. Funciona também com sensores cujo valor cai ao pressionar e com freio de mão linear. Por exemplo, com 10% no início e 5% no fim, a entrada da curva vai de zero a 100% entre 10% e 95% do curso físico.
- **Calibração.** Segure o pedal solto para capturar Mínimo e pressionado para capturar Máximo. O app usa a mediana de até cinco amostras dos últimos 350 ms. Exige pelo menos três amostras, aceita oscilação de até oito contagens e recusa extremos coincidentes. O editor mostra o curso, a oscilação e a opção de desfazer a última captura daquele pedal durante a edição. Bruto é a leitura do sensor, Calibrado é o valor após os extremos e zonas mortas, Prévia aplica a curva do perfil aberto e USB exibe o eixo quando o Windows o disponibiliza ao app.
- **Force Feedback.** Em Force Feedback, abra o ajuste fino para regular os ganhos da onda quadrada e triangular e a filtragem da força constante. Os ganhos atuam quando o jogo envia o tipo correspondente. Com filtro zero, o comando constante é aplicado diretamente. Comando nulo ou vencido encerra essa contribuição. A força máxima continua sob controle do perfil.
- **Botões e borboletas.** Em Câmbio, escolha a visualização da matriz e abra **Mapear botões**. Se a entrada física 1 passar a enviar o botão USB 5, a entrada que enviava 5 assume o número anterior. A troca preserva um destino único por entrada. Os 16 destinos da matriz ficam separados dos botões do câmbio. O sequencial, o H e a ré do G27/G29 continuam disponíveis.
- **Ponte H.** Os modos disponíveis são **2PWM + 1DIR** e **1PWM + 1DIR**, com D8 comum à habilitação e D9/D10 conforme o modo escolhido. A revisão conserva a ligação do Leonardo e do BTS7960.

## Diagnóstico integrado

Clique no ícone do volante e expanda **Diagnóstico ao vivo**. Enquanto aberto, o app lê o relatório HID de diagnóstico aproximadamente duas vezes por segundo. Exibe tempo ligado, ciclos atrasados, relatórios recebidos e rejeitados, efeitos criados e em execução, estado de pausa e habilitação, força calculada com sinal e estado de D8. A força exibida é o comando calculado. Medir corrente ou torque exige instrumentação física. **Exportar captura** salva em JSON as últimas 60 leituras disponíveis da sessão para comparar com o momento de uma falha.

## Atualização e compatibilidade

O pacote Windows inclui o HEX para gravação separada. Use o aplicativo 1.5.7 e o firmware 0.2.5 para os novos controles. O app reconhece a configuração antiga de 65 registradores e a nova de 104. Perfis antigos da placa passam a usar curvas lineares no acelerador e na embreagem, identidade nos botões, filtro constante zero e ganhos integrais nas duas ondas. O freio e as demais definições gravadas são recuperados do perfil válido anterior. Após editar, **Salvar** grava os novos valores na placa. Com o app fechado, o jogo continua usando o perfil gravado.

## Verificação e limites

As verificações automatizadas cobriram a captura estável, a prévia com sensor decrescente, o protocolo de perfil, as curvas no relatório de joystick, os ganhos de onda, a força constante nula, a matriz remapeada, os modos PWM, o sentido do eixo e a migração da EEPROM antiga para a nova. O teste de interface usou dados simulados, inclusive no painel de diagnóstico. O HEX ocupa 28.482 dos 28.672 bytes disponíveis no Leonardo. Os dados estáticos ocupam 2.032 bytes de SRAM. A folga de 528 bytes é compartilhada com a pilha em execução.

Esta entrega foi compilada para validação de bancada. A sensação do FFB, os sensores Hall, as borboletas, o tempo de controle sob carga real e a estabilidade em colisões continuam pendentes nesta versão.
