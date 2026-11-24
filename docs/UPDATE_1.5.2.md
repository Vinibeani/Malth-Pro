# Malth Pro 1.5.2 / firmware 0.2.3 — câmbio opcional e Sobre

Atualização de 21/11/2026.

## Câmbio opcional

Na aba **Câmbio**, desmarque **Habilitar câmbio** e clique em **Salvar**. Use essa opção com câmbio USB separado, borboletas ou enquanto A4/A5 estiverem sem sensores. O firmware mantém os eixos X/Y em 512, deixa o indicador em N e libera os botões HID 17–26. A matriz continua disponível no modo Botões. Encoder, pedais e FFB continuam sendo processados.

O perfil guarda a opção, o modo selecionado e as calibrações. Ao reativar e salvar, o modo e a calibração voltam a ser usados. Perfis antigos mantêm o câmbio habilitado. A placa grava o estado desabilitado na EEPROM junto com os outros ajustes, para funcionar com o aplicativo fechado.

O modo desabilitado usa -1 no registrador SHIFTER_MODE, mantendo os 65 registradores e o esquema da EEPROM. A placa anuncia a capacidade `sOff` no HELLO. O aplicativo recusa aplicar o desligamento em firmware sem essa capacidade e informa a necessidade do HEX 0.2.3. O usuário deve atualizar o firmware para bloquear as marchas nos jogos. Uma versão anterior do firmware recusa o modo -1 salvo e pode carregar os valores padrão se houver downgrade.

## Sobre

O ícone do volante abre **Sobre / Malth Pro**, com autor **Marcos Vinícius Oliveira**, versão do aplicativo e firmware que o Arduino informou no HELLO. Sem conexão confirmada, o campo do firmware mostra **Aguardando conexão**. A janela conserva o estado de conexão, a permissão local do FFB e o histórico da última falha. O parágrafo fixo que orientava usar firmware 0.2.0 foi removido.

## Verificações

Passaram 40 testes Node e 562 verificações em instruções AVR, incluindo desligar um câmbio engatado, neutralizar X/Y oscilantes nos três modos, reativar e manter o batente funcionando. O teste de interface simulada cobriu o botão, persistência após recarga, matriz independente e versão do firmware ao conectar/desconectar. Também passaram g27-ui, layout-smoke e standalone-ui. A interface foi conferida em 1080 × 620 e zoom 120%.

O HEX foi compilado no Windows, validado e ocupa 28.624 bytes, restando 48 bytes da região de aplicação de 28.672 bytes. A compilação e os testes simulados não medem o pico de uso da pilha nem comprovam operação física. A atualização aguarda instalação e gravação pelo usuário, com teste inicial sem alimentação de potência do motor.

Arquivos de entrega: `Malth Pro v1.5.2.exe`, `Malth Pro-v0.2.3.hex` e `MalthPro-CodigoFonte-1.5.2-GitHub.zip`. O instalador foi gerado sem assinatura digital.
