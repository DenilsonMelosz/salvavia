# Fontes de dados públicas

Sem relatos, ninguém volta. O mapa abre com dados públicos para não começar vazio. Toda fonte aparece com o nome e o link na interface, e não passa pela validação da comunidade.

Status verificado em novembro de 2026. Antes de integrar, confira licença e termos de uso de cada fonte e registre aqui.

| Fonte | O que oferece | Como acessar hoje | Plano |
|---|---|---|---|
| **INMET** | Chuva, temperatura e vento das estações automáticas, de hora em hora. Salvador tem a estação automática A401 (Ondina) | Portal com dados públicos e gratuitos; dados das automáticas são brutos, sem validação. Não há API pública documentada | Coleta automática a cada hora, com aviso de "dado bruto" |
| **Cemaden** | Pluviômetros espalhados por Salvador | "Mapa interativo Rede Observacional" e seção de Dados Abertos no portal | Avaliar acesso automatizado; seria a melhor fonte de chuva por bairro |
| **Codesal** (Defesa Civil de Salvador) | Nível operacional (normal, atenção, alerta, alerta máximo), alertas de chuva, deslizamento e sirenes; pluviômetros próprios atualizados a cada 5 minutos | Comunicados da prefeitura, SMS e imprensa. Os dados dos pluviômetros não são abertos | Moderador lança o nível e os alertas com link do comunicado. Pedir parceria para receber os dados direto |
| **Transalvador** | Câmeras de trânsito ao vivo no portal, ocorrências pelo app NOA Cidadão e pelo 156, relatório anual de segurança viária | Câmeras públicas; não há feed de ocorrências aberto | Parceria. Até lá, usar só o relatório anual para pontos críticos históricos |
| **Instituto Fogo Cruzado** | Tiroteios em Salvador e região metropolitana, desde julho de 2022 | API aberta e gratuita, segundo o instituto | Candidata para a camada de segurança (fase 2), sempre agregada em zonas como os relatos, nunca em pontos. A SSP-BA já contestou esses dados publicamente: exibir sempre a fonte |
| **OpenStreetMap** | Mapa-base | Livre (ODbL), com atribuição | Já usado via OpenFreeMap e PMTiles |

## Como propor uma fonte

Abra uma issue com o template "Fonte de dados", com link, licença, frequência de atualização e o que ela acrescenta.
