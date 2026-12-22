# Malth Pro 1.5.5

Em **Câmbio → H-Shifter** ou **G27/G29**, clique em **Calibrar**. Mova a alavanca totalmente para a esquerda e capture **X mín**. Mova para a direita e capture **X máx**. Capture **Y máx** com a alavanca à frente e **Y mín** com a alavanca para trás. O quadro **Faixa** mostra os valores do sensor. Clique em **Concluir** para salvar no perfil e aplicar as zonas ao Arduino conectado.

Cada eixo pode ser calibrado separadamente. Os extremos devem ter pelo menos quatro contagens de diferença. Os nomes mín/máx seguem a posição física no mapa, mesmo quando o sensor retorna valores decrescentes. O mapa usa o curso capturado e os ajustes finos das linhas trabalham nesse trecho. Calibrar o eixo ajusta as zonas padrão ainda em uso e conserva as linhas personalizadas ou aprendidas ao registrar as marchas. Para adequar a posição das marchas ao seu trambulador, engate e registre cada uma no mesmo painel. A ré do G27/G29 continua usando a posição da 6ª e o botão em D2.

Cada perfil guarda o curso do H-Shifter e do G27/G29 separadamente. **Cancelar calibração** desfaz as capturas da sessão. **Restaurar** volta aos padrões do modo selecionado. A calibração de curso fica no aplicativo. Na placa, as marchas usam os mesmos registradores de limites e posições brutas do firmware 0.2.3, gravados ao salvar.

![Captura dos extremos no G27/G29, com curso simulado de 12 contagens](images/malth-pro-1.5.5-eixos-cambio.png)

A validação de software incluiu sensor com leitura invertida, curso curto, preservação de marchas registradas e recarga dos perfis. A montagem física do trambulador aguarda teste.
