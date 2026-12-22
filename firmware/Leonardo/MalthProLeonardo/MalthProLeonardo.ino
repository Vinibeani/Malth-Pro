// Malth Pro Leonardo, versao em Version.h (FFB autonomo + cambio G27/G29). Revisao FFB r1: ver docs/AJUSTES_FFB_2026-11-19.md; HEX anterior preservado.
// ATmega32U4, 16 MHz. Pinagem Leonardo/BTS7960 do projeto Malth Pro.
#include "Controller.h"

void setup() { malthBegin(); }
void loop() { malthLoop(); }
