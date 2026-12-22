# Malth Pro 1.5.1 / firmware 0.2.2 — 19/11/2026

Entrega de teste das correções de FFB da revisão r1. O aplicativo agora exibe 1.5.1; o firmware informa 0.2.2 no HELLO. Protocolo 2 e pinagem mantidos.

## Incluído

Snapshot coerente de efeitos/tempo, validação dos valores PID antes de alterar efeitos, publicação atômica da leitura HID no AVR e indicador de permissão local de FFB. Detalhes e limitações em AJUSTES_FFB_2026-11-19.md.

## Arquivos

- Instalador Windows x64: `Malth Pro v1.5.1.exe`, sem assinatura digital, inclui o HEX 0.2.2.
- Firmware Leonardo: `Malth Pro-v0.2.2.hex`.
- Fontes: `MalthPro-CodigoFonte-1.5.1-GitHub.zip`.
- Versões anteriores preservadas; nenhum instalador ou firmware foi executado no equipamento nesta entrega.

## Verificações

Após atualizar as versões, passaram 38 testes Node e 65 verificações de sessão AVR. O conjunto funcional da revisão r1 já passou em 506 verificações AVR e interface simulada; as correções não foram modificadas nesta entrega. HEX recompilado e validado: 28560 bytes, 112 livres antes do bootloader. SRAM estática: 1870 bytes, 690 restantes para pilha e dados dinâmicos; não representa pico medido. Ensaios físicos e compatibilidade com jogos continuam pendentes.

## Conferência do instalador

Instalador gerado e extraído sem execução: metadados 1.5.1, package.json 1.5.1 no ASAR, módulos do aplicativo e UI idênticos aos fontes atuais, HEX 0.2.2 incluído idêntico ao arquivo entregue. Sem assinatura digital. A extração 7-Zip detecta dados após o arquivo embutido, algo esperado no contêiner executável; a extração dos quatro arquivos conferidos terminou sem erros.

## Para testar

1. Instale o aplicativo 1.5.1 pelo executável.
2. Para gravar o firmware, mantenha a alimentação de potência do motor desligada e apenas o USB conectado. Feche o aplicativo durante a gravação.
3. Use o HEX 0.2.2 no Leonardo. O script upload-leonardo.ps1 agora aponta para esse arquivo; confira a porta antes de usá-lo.
4. Primeiro confira conexão, versão 0.2.2, leituras de encoder/pedais/câmbio e botão de ré, ainda sem potência no motor.
5. A liberação local exibida no aplicativo não significa que o jogo enviou Enable; Pause/Disable continuam respeitados.

Não houve teste energizado nesta entrega. Mantida a política já documentada de reduzir efeitos ativos após 1,5 a 2 s sem novos relatórios PID.
