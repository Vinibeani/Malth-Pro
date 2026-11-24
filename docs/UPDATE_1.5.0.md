# Malth Pro 1.5.0 · Firmware 0.2.1 — câmbio G27/G29

Novo modo de câmbio **G27/G29**: H de seis marchas em que a ré ocupa a mesma
posição física da 6ª e é selecionada por um botão. H-Shifter, sequencial, matriz,
pedais, volante e Force Feedback continuam iguais.

> **Estado:** compilado e testado em emulação AVR, testes Node e testes da
> interface Electron. **Ainda falta a validação no Arduino físico** (roteiro abaixo).

## Ligação

| Sinal | Pino Leonardo | Observação |
| --- | --- | --- |
| Botão da ré (G27/G29) | **D2** | Botão momentâneo NA entre D2 e GND |

- Sem resistor externo: o firmware liga o pull-up interno de D2 (`INPUT_PULLUP`).
- Solto = HIGH = 6ª marcha. Pressionado = LOW = ré, somente na posição da 6ª.
- D2 estava livre. Não é usado pelo encoder (D0/D1), pela BTS7960 (D8/D9/D10),
  pela matriz (D4, D5, D6, D7, D12, D14, D15, D16) nem pelos analógicos (A0–A5).
- Com o modo H ou sequencial, D2 é lido mas ignorado. Pode ficar desconectado.
- Para trocar o pino, altere juntos `REVERSE_BIT`, `REVERSE_PORT_IN` e
  `REVERSE_PORT_OUT` em `Controller.cpp` (D2 = PD1 do ATmega32U4).

```text
   1       3       5          D2 ──── botão NA ──── GND
   │       │       │
   ├───────┼───────┤          solto       → 6ª
   │       │       │          pressionado → ré (só na posição 6/R)
   2       4      6/R
```

## Como 6ª e ré são diferenciadas

1. O firmware calcula a posição pelos eixos X/Y com a calibração do G27/G29
   (seis posições, três colunas).
2. Se a posição é a 6ª **e** o botão está pressionado (com debounce), a marcha
   passa a ser ré. Em qualquer outra posição, o botão não muda nada.
3. A marcha é um único valor no firmware. Por isso a 6ª e a ré nunca são enviadas
   ao mesmo tempo.

| Situação | Resultado |
| --- | --- |
| A. Posição 6/R, botão solto | 6ª |
| B. Posição 6/R, botão pressionado | Ré |
| C. Outra marcha, botão pressionado | Mantém a marcha física |
| D. Neutro, botão pressionado | Neutro |
| E. Na 6ª e o botão é pressionado depois | Troca para ré sem mover a alavanca |
| F. Na ré e o botão é solto | Troca para 6ª |
| G. Alavanca sai da posição 6/R | Solta a 6ª ou a ré |

**Debounce:** contador de 3 leituras no ciclo de controle de 2 ms (o mesmo da
matriz). A troca leva cerca de 6 ms e nada bloqueia: não há `delay()`.

## Saídas HID

O descritor HID e os identificadores USB não mudaram.

| Marcha | Botão HID (índice no firmware) | No Windows |
| --- | --- | --- |
| 1ª a 5ª | 16 a 20 | Botões 17 a 21 |
| 6ª | 21 | **Botão 22** |
| Ré | 23 | **Botão 24** (o mesmo da ré do H-Shifter) |
| 7ª | 22 | Não usada no G27/G29 |

No jogo, associe a 6ª ao botão 22 e a ré ao botão 24.

## Aplicativo

- **Câmbio → Modo → G27/G29.**
- O mapa mostra três colunas. A 6ª e a ré dividem a mesma célula, e a 7ª e a
  ré própria do H somem.
- O mostrador indica **6** ou **R** com a marcha que o firmware informa.
  Abaixo, a linha *botão da ré: solto / pressionado / sem leitura* mostra a
  leitura real de D2. Nada é simulado na interface; sem telemetria, aparece
  *sem leitura*.
- **Calibrar:** engate cada uma das seis marchas e clique no número
  correspondente. A ré não tem captura própria, porque usa a posição da 6ª.
  O X superior fica fixo no fim do curso (1023).

## Calibração e persistência

- Cada modo tem a sua calibração. O H-Shifter e o sequencial continuam
  compartilhando a calibração H, como antes. O G27/G29 tem a sua.
- Ao trocar de modo, o aplicativo guarda a calibração do modo que sai no perfil
  (`shifterCalibrations.h` ou `.g27`) e carrega a do modo que entra. Nenhuma é
  apagada nem sobrescrita, e o arquivo exportado leva as duas.
- No Arduino continuam os mesmos registradores e a mesma EEPROM (esquema 1).
  Salvar grava o modo 2 e a calibração ativa. Sem mudança de esquema, nenhuma
  configuração antiga é apagada.
- O app só envia o modo G27/G29 a um firmware que anuncia `g27` no HELLO
  (0.2.1). Com firmware antigo, aparece: *O câmbio G27/G29 requer o firmware
  Malth Pro-v0.2.1.hex no Arduino.*

## Testes

### Automatizados

- **Firmware em instruções AVR (avr8js):**
  - matemática: 160 verificações, incluindo G27, modo 2 aceito e modos 3/−1 recusados;
  - PWM: 93;
  - efeitos: 103;
  - comutação: 76;
  - sessão com o `Controller.cpp` real: 64.
  - Todos com 0 falhas.
- **O teste de sessão cobre:**
  - as situações A–G;
  - pulso curto e trepidação do botão;
  - latência do debounce;
  - 6ª e ré nunca juntas;
  - H-Shifter e sequencial sem efeito do botão;
  - parada do FFB preservada;
  - HELLO com `g27`;
  - recusa do modo 3.
- **Testes de mutação:** cada mudança abaixo é detectada.
  - Remover a regra da ré (4 falhas).
  - Remover o debounce (1 falha).
  - Aceitar a ré fora da posição da 6ª (1 falha).
- **Node:** 38 testes, 0 falhas. Incluem calibração G27, protocolo aceitando o
  modo 2 e recusando o 3, e bloqueio do modo 2 com firmware sem `g27`.
- **Interface Electron:**
  - `g27-ui`, novo: seis capturas, 7/R ocultos, X superior 1023, calibração H
    intacta após trocar de modo e após reabrir o app, e 6ª/R dirigidos pela
    telemetria;
  - regressões `layout-smoke`, `ui-smoke`, `shifter-ui`, `shortcuts-ui`,
    `autoconnect-ui` e `standalone-ui`.
  - Todos aprovados.
- **HEX:** `Malth Pro-v0.2.1.hex`, Intel HEX válido, 28.182 bytes de 28.672.
  SHA-256 `7763f0328b8c60d21ca9a171c3d4569e2b69414149de5de809b318f2ec3718c7`.

### Pendentes no Arduino físico

1. Gravar o 0.2.1 com a potência do motor desligada. Confirmar volante, pedais,
   matriz e FFB como antes.
2. Ligar o botão em D2/GND. No modo G27/G29, o mostrador deve indicar
   *solto/pressionado* ao apertar.
3. Calibrar as seis marchas. Conferir 1–5 e a 6ª no mostrador e em
   `joy.cpl` (botões 17–22).
4. Na posição da 6ª, apertar o botão (ré, botão 24), soltar (6ª) e apertar
   antes de engatar. Em `joy.cpl`, os botões 22 e 24 nunca devem acender juntos.
5. Apertar o botão em neutro e nas marchas 1–5. Nada pode mudar.
6. Voltar para H-Shifter: a calibração antiga deve estar lá e funcionar.
7. Testar a ré em um jogo.

## Limitações

- O pino é fixo no firmware (D2). Mudar exige recompilar.
- Se a placa tiver o modo G27/G29 salvo e você gravar de volta o firmware 0.2.0,
  o 0.2.0 recusa o modo 2 e carrega os padrões. Reabra o app e salve outro modo.
- A calibração do outro modo fica no perfil do computador, não no Arduino. A
  placa guarda só o modo e a calibração ativos.
- O instalador gerado nesta versão não tem assinatura digital.

## Arquivos alterados

- **Firmware:**
  - `firmware/Leonardo/MalthProLeonardo/Controller.cpp`
  - `firmware/Leonardo/MalthProLeonardo/Config.h`
  - `firmware/Leonardo/MalthProLeonardo/ControlMath.h`
  - `firmware/Leonardo/MalthProLeonardo/MalthProLeonardo.ino`
- **Aplicativo:**
  - `malth-control/app.js`
  - `malth-control/shifter-math.js`
  - `malth-control/index.html`
  - `malth-control/style.css`
  - `desktop/device-link.cjs`
  - `desktop/device-protocol.cjs`
  - `desktop/package.json`
- **Testes:**
  - `firmware/tests/control-math.cpp`
  - `firmware/tests/controller-session.cpp`
  - `firmware/tests/check-hex.cjs`
  - `desktop/tests/shifter-math.test.cjs`
  - `desktop/tests/hid-port.test.cjs`
  - `desktop/tests/g27-ui.cjs` (novo)
  - `desktop/tests/flash-hid-on-reset.cjs`
- **Scripts:**
  - `firmware/build-firmware.ps1`
  - `firmware/upload-leonardo.ps1`
  - `firmware/package-source.ps1`
- **Firmware compilado:** `firmware/releases/Malth Pro-v0.2.1.hex` (novo; o
  0.2.0 foi mantido).


## Revisão independente no Windows — 18/11/2026

O ZIP recebido foi comparado com as fontes da revisão 1.4.1 e as notas do Obsidian. As cópias do ZIP recebido e do ZIP do cofre diferiam apenas nos documentos PROJECT_STATUS e HISTORICO_COMPLETO. As fontes novas foram incorporadas à base da sincronização, preservando as notas de estado mais recentes do cofre e o protótipo STM32 separado.

Reexecutados sem falhas no Windows 38 testes Node e 496 verificações em instruções AVR (160 controle, 93 PWM, 103 efeitos, 76 comutação, 64 sessão). Em Electron com conexão simulada passaram g27-ui, standalone-ui, shifter-ui e layout-smoke. Foram conferidas as seis capturas, persistência das calibrações H/G27 ao alternar e reabrir, telemetria de 6ª e ré, ausência de corte/reaplicação do perfil na conexão autônoma e geometria da janela. O parser numérico novo foi exercitado pelo teste real de sessão, incluindo limites, sinais e rejeição de valores inválidos. Nenhuma falha bloqueante foi encontrada no fluxo revisado.

O HEX recebido passou na validação Intel HEX e ocupa 28.182 bytes, restando 490 bytes da região de aplicação de 28.672 bytes. O hash confere com o registrado acima. Não foi recompilado nem gravado nesta revisão. Os testes de mutação e os demais testes Electron descritos anteriormente são resultados da revisão recebida, sem nova execução nesta conferência. O teste do contato físico da ré, a orientação e faixa reais dos potenciômetros e a integração do câmbio nos jogos ainda precisam ser realizados.

O README do firmware ainda indicava o aplicativo 1.4.0 e o HEX 0.2.0 no início. Essas referências de uso foram corrigidas para 1.5.0 e 0.2.1, preservando o histórico de quando o FFB autônomo foi introduzido.
