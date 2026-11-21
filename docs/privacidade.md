# Privacidade: o que guardamos, onde e por quanto tempo

> Documento vivo. Toda migração de banco que adiciona ou muda um dado pessoal atualiza esta página no mesmo PR. **O texto ainda não passou por advogado.**

## A promessa, e por que ela é essa

Texto exibido no app:

> Ninguém vê quem publicou, nem a nossa equipe no dia a dia. Seu e-mail fica guardado separado do que você publica. Por lei, data, hora e IP de acesso ficam guardados por 6 meses, lacrados, e só saem com ordem judicial.

O SalvaVia **não é anônimo**, e não pode prometer isso:

- Cadastro obrigatório com reputação exige um identificador estável por pessoa. Isso é **pseudonimização**: pela LGPD os dados continuam sendo pessoais.
- A Constituição veda o anonimato na manifestação do pensamento (art. 5º, IV).
- O Marco Civil da Internet (art. 15) manda o provedor de aplicação constituído como pessoa jurídica, com atividade organizada, profissional e com fins econômicos, guardar os registros de acesso (data, hora e IP) por 6 meses, sob sigilo. Se um projeto sem fins lucrativos está obrigado é ponto discutido; adotamos a guarda e deixamos a decisão final para o parecer jurídico ([ADR 0003](decisoes/0003-registro-de-acesso.md)).

## Onde cada dado fica

| Dado | Onde | Quem acessa | Prazo |
|---|---|---|---|
| E-mail | Não é gravado. Fica só o HMAC dele (D1); provedor transacional com tracking desativado | Ninguém lê o e-mail de volta | Até excluir a conta |
| Código de login | HMAC no D1 (1 ativo por conta, cooldown 60s, máx. 5 tentativas) | Worker de login (comparação em tempo constante) | 10 minutos |
| Conta e papel | D1 (`created_day` truncado por dia UTC para evitar correlação temporal) | Worker de login | Até excluir a conta |
| Sessão (JWT + Refresh Token) | JWT `ES256` (15 min) assinado no `auth` e validado por chave pública na `api`; hash do refresh token no D1 com rotação obrigatória | `auth` assina/rotaciona; `api` apenas valida | 15 min (JWT) / revogado na rotação ou logout |
| Registro de acesso (data, hora, IP e porta) | D1, cifrado com chave pública | Ninguém online. Chave privada offline, com o papel jurídico | 6 meses, apagado por rotina diária |
| Pseudônimo (`author_key`) | Postgres | Worker de conteúdo, nunca exibido | Até excluir a conta |
| Relatos, perguntas, respostas, votos | Postgres (e exportação pública sanitizada sem `author_key`, sem fotos e com horário arredondado) | Público (sem autor) | Relatos vencem por categoria; dados abertos históricos apenas de itens confirmados/oficiais |
| Posição do aparelho | Não é gravada. Usada só para medir distância ao relato (com checagem anti-spoofing em memória) | — | Duração da requisição |
| Hash do IP para limite de uso | Memória/KV, com sal trocado todo dia | Worker | 24 horas |
| Fotos | R2, sem EXIF (canvas no cliente + strip binário no Worker), nome aleatório, `CSP: default-src 'none'` | Público | Igual ao relato |

## Como a separação funciona

1. O lado da identidade (Worker de login + D1) conhece a conta. O lado do conteúdo (Worker da API + Postgres) conhece só o `author_key`.
2. `author_key = HMAC(LINK_KEY, account_id)`. A `LINK_KEY` existe só no Worker de login. Sem ela não dá para ir do conteúdo à conta.
3. Moderadores usam o lado do conteúdo e nunca veem `author_key`, e-mail ou conta. Restrições a quem abusa são aplicadas pelo pseudônimo, no servidor.
4. Identificar alguém exige ordem judicial: um pedido em `disclosure_requests`, aprovado por duas pessoas do papel jurídico, que usam a chave privada offline para abrir o registro de acesso.

## O que isso não protege

- **O próprio texto.** Uma descrição pode identificar quem escreveu ("o portão da minha casa"). O formulário avisa e a moderação revisa, mas não elimina o risco.
- **Ordem judicial.** Com ordem válida, entregamos o que temos: registro de acesso e, se a ordem pedir, a ligação entre conteúdo e conta.
- **Quem controla a infraestrutura.** Um mantenedor com acesso aos segredos de produção consegue ligar conteúdo a conta. Por isso os segredos ficam com o menor número possível de pessoas, e o acesso é registrado.

## Direitos da pessoa

- Baixar os dados: `GET /api/me/export`.
- Excluir a conta, escolhendo entre manter o conteúdo sem vínculo com a conta ou apagar tudo. O registro de acesso continua até completar 6 meses.
