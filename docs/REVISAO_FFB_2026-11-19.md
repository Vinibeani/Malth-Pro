# Revisão Malth Pro — 19/11/2026

Base: app 1.5.0 / firmware AVR 0.2.1. Revisão estática direta, um computador/volante. Sem execução de testes, compilação, instalação ou comandos ao hardware. Não representa cobertura integral nem reprodução física.

Habilidades: catálogo disponível triado; modern-cpp lida em C:/Users/Vinicius/.codex/skills/modern-cpp/SKILL.md, c-review lida em C:/Users/Vinicius/.codex/skills/c-review/SKILL.md. modern-cpp aplicada respeitando compilador e recursos AVR: não recomendar C++20/23 indiscriminadamente. c-review especifica workflow indisponível e exclui parte do escopo embarcado; seu pipeline não foi executado. Auditoria direta de fontes com Graphify e Obsidian. Nenhum resultado de agentes, sanitizers ou cobertura automática foi produzido.

## Achados

1. **P2 — Snapshot de tempo inconsistente no cálculo de FFB.** Controller.cpp:219–224 e 527; EffectMath.h:70–80. now é capturado antes de entrar em calculateForce; interrupções podem atualizar lastOutputMillis/startTime antes das cópias atômicas. Caso: now=100, atualização ISR em 101, lastOutput=101: silêncio unsigned vira 4294967295 ms e staleEffectScale zera a força ativa nesse ciclo. Um efeito recém-iniciado também pode aparecer antigo em effectElapsed. Não implica falha contínua: depende do intercalamento e tende a durar um ciclo. Correção: snapshot coerente de efeito/tempo, com relógio lido após os dados e tratamento temporal que preserve wrap normal; não desabilitar interrupções durante todo o cálculo. Validar com intercalamento controlado de atualização, não apenas teste sequencial da fórmula.

2. **P2 — Limites de parâmetros PID não são validados antes da aritmética.** PIDReportHandler.cpp:256–308 valida tamanho e índice, mas SetRampForce:219 copia int16 sem impor -10000..10000. EffectMath.h:112 calcula 2*amplitude*elapsed em int32. Pacote malformado com start=-32768, end=32767, duração=65000 e elapsed=60000 produz amplitude=32767 e produto 3932040000, maior que INT32_MAX. Duração e magnitude desse exemplo estão fora do descritor, mas a implementação aceita ambos. Correção: rejeitar valores fora das faixas anunciadas antes de modificar o estado, incluindo envelopes/condições; validar temporizações e tratar os sentinelas de duração. Não é demonstração de problema causado por jogos normais nem corrupção de memória; o estouro pode alterar direção/magnitude antes do clamp final. Falta teste de domínio malformado ponta a ponta.

3. **P2 — GET_REPORT pode receber mistura de duas leituras.** DynamicHID.cpp:115–116 copia lastInput no laço principal; GetReport:162–163 transmite o mesmo buffer na interrupção USB. Depois da primeira publicação lastInputLength continua válido enquanto a próxima memcpy modifica o buffer. Um GET_REPORT durante a cópia pode receber eixos/botões de instantes distintos, inclusive bytes de uma coordenada de 16 bits diferentes. Caminho é o controle GET_REPORT; não confundir com o pacote normal do endpoint IN. Correção: publicar a pequena cópia em seção atômica, ou buffer alternado com publicação atômica cuidadosamente protegida. Testar intercalamento de GET_REPORT. Sem evidência de escrita fora de limites nesse caminho.

4. **P2 — Interface apresenta liberação local como FFB habilitado.** Controller.cpp:465 publica armed=!inhibited, mas motorAllowed:108 exige também centro, USB, ausência de transação/gravação, Enable do jogo, ausência de Pause e temporização. app.js:953–957 usa apenas armed para escrever Force Feedback habilitado. Caso: jogo envia Disable ou Pause, motor está bloqueado mas indicador continua habilitado; mesmo problema com centered=false. Correção: distinguir permissão local, estado PID e possibilidade efetiva de saída; não apresentar isso como medição de torque. Telemetria precisa expor a condição adequada. Teste de UI deve cobrir Disable/Pause e centro inválido.

## Limitações já conhecidas e preservadas

- EffectMath.h:59–66 reduz efeitos ativos após 1500 ms e zera aos 2000 ms sem relatórios PID. Isso também afeta efeito legítimo longo que não exige atualização. É política documentada, não achado novo. Tráfego de outro efeito/DeviceGain renova o relógio global; não detecta travamento de processo com certeza.
- Proteções lógicas de PWM, pausa, USB e watchdog não medem corrente nem comprovam segurança elétrica ou causa das falhas em colisões relatadas.
- Última gravação diretamente acompanhada: 0.1.12; revisão 0.2.1 não equivale a versão instalada.
- HEX 0.2.1: histórico registra 28182 bytes e 490 livres; não recompilado nesta análise. SRAM/pilha em carga real não medidas; não afirmar estouro de pilha sem evidência.

## Pontos positivos verificados nas fontes

Configuração em staging com validação antes de COMMIT; EEPROM com dois slots/CRC/marcador final; tamanhos e índices PID verificados antes do dispatch; cópia atômica dos efeitos e encoder; corte por USB/pausa/atraso; assentamento PWM com habilitação baixa; filas limitadas e snapshots dos perfis no app; contexto isolado e acesso Node desabilitado na janela.

## Alcance

Lidos caminhos centrais de Controller, Config, ControlMath, EffectMath, MotorOutput, PIDReportHandler/Type, DynamicHID/HidControlChannel, DeviceLink, MotorSession, HidPort, main/preload, protocolo e trechos de persistência/estado da interface; testes de efeitos consultados. STM32 inspecionado como protótipo de entradas/CDC, não port FFB pronto. Não revisadas integralmente ferramentas de build/upload, bibliotecas de terceiros inteiras, binário instalado, todos os testes ou todos os caminhos da UI. Nenhum defeito de heap ou escrita fora de limites foi confirmado nos caminhos inspecionados; isso não certifica ausência no repositório.

Prioridade: corrigir snapshots concorrentes e validação PID, depois indicador. Reproduzir em simulação antes de qualquer teste energizado. Código não alterado.
