# Referências para o port STM32F411 — 16/11/2026

## Resultado da inspeção

O [projeto EMCFFBV2](https://github.com/ebolzMagy/EMCFFBV2) declara distribuição de binários e FFB licenciado. Usamos REA para identificar arquivos e alvos do pacote. O port do Malth Pro usa suas fontes atuais e as especificações públicas de USB. Os instaladores e firmwares de terceiros não acompanham os artefatos do Malth Pro.

| Artefato | Evidência observada |
| --- | --- |
| `EMCFFBV2_b012.zip` | REA identificou 21 arquivos e a imagem `firmwareFiles/STM32/EMCFFBV2_F411CEU6_b012.hex`. Há outros builds STM32 identificados como F401, F407, Flipsky e ODrive, além de ESP32-S2/S3. O arquivo F411CEU6 é o que corresponde ao modelo comprado pelo nome. |
| `EMCFFBV2_F411CEU6_b012.hex` | Intel HEX com checksums válidos, 243.240 bytes definidos entre `0x08000000` e `0x0803FFFF` com lacunas. A tabela inicial aponta SP `0x20020000`, reset `0x08006055`, e o arquivo registra entrada linear `0x0800C000`. Dados consistentes com uma imagem Cortex-M na flash interna e 128 KiB de SRAM. Esses dados não estabelecem pinagem da placa, eletrônica do motor, protocolo de configuração ou comportamento em jogo. |
| `EMCUtilitySetup_v108.zip` | REA encontrou um único arquivo regular, `EMCUtilitySetup_v108/EMCUtilitySetup.exe`. Parser Inno Setup 1.9 listou o instalador Inno 6.1.0 como `EMCUtilityM3`, com `EMCUtility.exe`, `EMC.dll`, configurações e bibliotecas. Nenhum HEX, BIN ou ELF foi listado no pacote do instalador. O executável da EMC não foi iniciado. |

- `EMCFFBV2_b012.zip` SHA-256 `c85a98109038ec3ae3cc28a248f351248c7ae7fef1b6f767a82efd09ee046da4`. Inventário REA `ev_d7a6da053032a9c8c5644cd8e32542cb36d3095d46a6f00221ed09b6c823be1d`.
- HEX F411CEU6 SHA-256 `7a1b88ea92aa6d84ea1bc53a9115cd94db909ba87aec050ee753fcc871f22f40`.
- `EMCUtilitySetup_v108.zip` SHA-256 `68408e342ef31e0d887c26002d6ffada0e6fdbbff310aaca31effe156ee7f2fa`. Inventário REA `ev_905b0e975c34142fb6bffe3ed1e828f14b050846207beb3bf404d0159ea360ae`. Instalador interno SHA-256 `94f66c49238efc629673508fd8a4e0b52d2671c884454e89a0616b4af29a4962`.

## Resultado do Malth Pro

O [protótipo de bancada](../firmware/STM32/README.md) compilou para STM32F411CEU6 no Windows com PlatformIO, STM32duino 1.9.0 e ARM GCC 9.2.1. Flash ocupada no relatório de build: 27.680 bytes. RAM estática: 3.720 bytes. A tabela de vetores está em `0x08000000`. Os testes de compilação verificam normalização do ADC e a distinção 6ª/ré. O comparativo binário AVR/ARM confirmou diferenças de tamanho e alinhamento nos relatórios PID. Nenhuma placa foi gravada ou ensaiada nesta etapa.
