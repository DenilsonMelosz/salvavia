# Moderação

Denúncia sem fila de moderação não resolve nada. Por isso o papel de moderador existe desde o primeiro dia, e a fila e o tempo de resposta aparecem nas métricas da equipe.

## Papéis

| Papel | Pode | Não pode |
|---|---|---|
| `user` | Publicar, votar, denunciar, pedir revisão de decisão sobre o próprio conteúdo | — |
| `moderator` | Ver a fila, manter, publicar, ocultar, remover, restringir o autor por 7 dias | Ver autor, e-mail ou conta; decidir sobre o que ele mesmo denunciou; julgar recurso de decisão própria |
| `legal` | Registrar e aprovar pedido de identificação com ordem judicial (duas pessoas diferentes) | Moderar conteúdo |

No lançamento, cada bairro piloto precisa de pelo menos dois moderadores, para cobrir o prazo de 2 h.

## O que entra na fila

| Origem | Quando |
|---|---|
| Denúncia | Na primeira denúncia. Com 3 denúncias de pessoas diferentes, o conteúdo fica oculto até a decisão |
| Revisão de segurança | Toda pergunta com termos de segurança (perigoso, assalto, tráfico, tiro...). Só o autor a vê até ser publicada |
| Detecção de pessoa | Relato ou resposta que descreve alguém (roupa, aparência, cor da pele, apelido, placa) |

## Prazos

- **2 h:** dados pessoais, ofensa ou ameaça, descrição de pessoa.
- **24 h:** informação falsa, spam, revisão de pergunta sobre segurança, outros.

A fila é ordenada pela fração do prazo já consumida. Item fora do prazo aparece em destaque.

## Ações

| Ação | Efeito |
|---|---|
| Manter / Publicar | Conteúdo fica (ou passa a ficar) visível |
| Ocultar | Some para todos, menos o autor, que é avisado |
| Remover | Apagado; autor avisado; confiança cai 5 pontos |
| Remover e restringir | Como remover, e o autor fica 7 dias sem publicar |

Toda ação fica em `moderation_actions` com o pseudônimo do moderador. O autor pode pedir revisão uma vez; o recurso vai para outro moderador.

## Critérios

- **Remover:** dado pessoal de qualquer pessoa, descrição física de suspeito, nome, apelido, placa, endereço de casa; ofensa, discriminação ou ameaça; acusação contra pessoa identificável; propaganda.
- **Publicar pergunta de segurança** quando ela pergunta sobre o lugar (iluminação, movimento, horários, policiamento). **Recusar** quando pede para apontar pessoas, casas ou "quem manda" na área.
- **Na dúvida sobre informação falsa**, ocultar não ajuda: deixe a validação da comunidade decidir e mantenha.

## Métricas (visão da equipe)

Itens na fila, item mais antigo, mediana do tempo de resposta e porcentagem decidida dentro do prazo, nos últimos 7 dias. Se a porcentagem cair abaixo de 90%, falta moderador: não abra novos bairros até resolver.
