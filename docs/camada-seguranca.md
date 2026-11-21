# Camada de segurança e tráfico

É a camada de maior risco: retaliação contra quem relata, difamação, estigma de bairros (com efeito até em aluguel) e uso para perseguir pessoas. Por isso ela não entra no MVP como pontos no mapa, e quando entra segue as regras abaixo.

## Regras

| | Segurança (fase 2) | Atividade suspeita / tráfico (fase 3) |
|---|---|---|
| Aparece como | Zona de 300 m | Zona maior, sem tipo |
| Atraso | 30 min | 24 h |
| Mínimo | 3 pessoas diferentes em 7 dias | 5 pessoas diferentes em 30 dias |
| Mostra | Contagem por tipo (assalto, local escuro...) | Só que a zona existe |
| Nunca mostra | Ponto, horário exato, descrição | Ponto, horário, tipo, descrição |
| Confirmação no local | Não. Ninguém é chamado a ir até lá | Não |
| Descrição | Fica oculta; texto que descreve pessoa vai para a moderação | Igual |
| Pré-requisito | Moderação funcionando com 90% no prazo | Parecer jurídico |

Contagem por "pessoas diferentes" usa o `author_key`; uma pessoa relatando dez vezes conta uma.

## Por que não confirmar no local

Nas outras camadas, quem está perto confirma. Em segurança, isso chamaria pessoas para perto de onde algo grave aconteceu. A zona depende só de relatos independentes e do atraso.

## Dados oficiais primeiro

A camada começa com dados públicos e só depois soma relatos da comunidade. Fontes candidatas estão em [`fontes-de-dados.md`](fontes-de-dados.md); cada uma precisa ter licença e termos de uso conferidos antes de entrar.

## Perguntas do bairro

O mesmo risco aparece quando alguém pergunta "essa rua é perigosa?". Por isso perguntas sobre segurança passam por revisão antes de publicar (veja [`moderacao.md`](moderacao.md)), e o formulário orienta: pergunte sobre o lugar, não sobre pessoas.

## Limites conhecidos

- As regras são públicas, então alguém pode tentar inventar uma zona com várias contas. Limite de contas novas por aparelho e peso por confiança reduzem isso, mas não eliminam.
- Zona vazia não quer dizer lugar sem ocorrências. O app nunca chama uma área ou rota de "segura".
