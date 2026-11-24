# Correções da revisão de FFB — 19/11/2026

Fontes: **1.5.0-ffb-r1**, mantendo protocolo 2 e identificação base do firmware 0.2.1. O sufixo r1 identifica esta revisão; o número exibido pelo HELLO sozinho não distingue o HEX anterior. Nenhum instalador novo foi gerado. Nenhuma instalação ou gravação foi feita.

## Correções

1. Snapshot de efeito, última atividade PID e relógio juntos em seção atômica curta. O cálculo continua fora da seção crítica.
2. Validação das faixas de magnitudes, condições, envelopes, periodicidade, tipos, operações e durações antes de modificar efeitos ou renovar o relógio de atividade. Os sentinelas de duração infinita são preservados. Dados malformados são rejeitados e contabilizados.
3. Publicação da cópia lastInput protegida no AVR, impedindo GET_REPORT de observar uma cópia parcial. Nenhuma espera USB foi inserida na seção crítica.
4. Indicador do aplicativo descreve permissão LOCAL, sem afirmar que o jogo habilitou os atuadores; centro inválido e bloqueio local têm textos próprios. Não é medição de torque.

## Verificação

- 38 testes Node aprovados.
- 506 verificações em instruções AVR aprovadas: 112 efeitos/parser, 65 sessão com Controller real, 160 controle, 93 PWM, 76 comutação.
- Teste Electron standalone-ui com transporte simulado aprovado: conexão/reconexão preservam perfil, Salvar aplica, indicador distingue permissão/centro/bloqueio. Não acessa hardware.
- Compilação real para Leonardo/Arduino AVR 1.8.8 concluída: 28560 bytes de flash, 112 livres; 1870 bytes estáticos de SRAM, 690 restantes para pilha/dados dinâmicos. Não é medição de pico da pilha.
- A exclusão de interrupções da publicação de lastInput foi inspecionada e compilada; o teste de sessão substitui o transporte USB e não reproduz GET_REPORT físico concorrente.

## Artefatos e pendências

- HEX novo: `firmware/releases/Malth Pro-v0.2.1-ffb-r1.hex`.
- HEX anterior 0.2.1 preservado, assim como instalador 1.5.0. Esses arquivos não receberam as correções.
- ZIP atual contém as fontes revisadas, documentação e o HEX r1. ZIP anterior preservado em dist/backups/ffb-review-2026-11-19.
- A aplicação instalada e a versão efetivamente gravada não foram consultadas. Última gravação diretamente acompanhada continua 0.1.12.
- Permanecem pendentes ensaio físico, compatibilidade em jogos e consumo máximo da pilha. Pouca folga de flash: futuras alterações precisam de nova compilação.
- Preservada a política conhecida de reduzir efeitos ativos entre 1,5 e 2 s sem novos relatórios PID. Não foi adicionada leitura de corrente.

Relatório original: [[REVISAO_FFB_2026-11-19]]. Achados daquele relatório descrevem a base antes das correções e não são uma nova auditoria desta revisão.
