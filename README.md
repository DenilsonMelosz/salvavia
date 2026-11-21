# SalvaVia

Mapa colaborativo de riscos urbanos de Salvador, BA. Quem passa pela rua relata alagamento, trânsito e problemas de infraestrutura, a comunidade confirma no local, e as **Perguntas do bairro** deixam qualquer pessoa perguntar sobre uma rua para quem mora ou passa por ela.

> **Status:** fase 0. Por enquanto existem o [protótipo navegável](prototype/index.html), a especificação técnica ([`AGENTS.md`](AGENTS.md)) e a documentação em [`docs/`](docs/). O código do app ainda não começou, e é um bom momento para entrar.

> **O SalvaVia não é serviço de emergência.** Em risco, ligue 190 (Polícia Militar), 192 (SAMU), 193 (Bombeiros) ou 199 (Defesa Civil).

<p>
  <img src="docs/img/relato-transito.png" alt="Formulário de relato de trânsito com tipo, envolvidos, feridos e fluxo" width="260">
  <img src="docs/img/cadastro.png" alt="Tela de cadastro explicando o que acontece com os dados" width="260">
</p>

## O que é diferente aqui

- **Validação no local.** Só confirma um relato quem está a até 300 m dele. O relato vence sozinho: trânsito em minutos, alagamento em horas.
- **Formulário por categoria.** "O que houve?" e detalhes marcáveis em vez de só baixa/média/alta.
- **Segurança sem expor ninguém.** Relatos de segurança nunca viram ponto no mapa: entram em zonas de 300 m, com atraso e mínimo de pessoas diferentes. Veja [`docs/camada-seguranca.md`](docs/camada-seguranca.md).
- **Moderação desde o primeiro dia**, com prazo, histórico de decisões e tempo de resposta nas métricas. Moderadores veem o conteúdo, nunca o autor. Veja [`docs/moderacao.md`](docs/moderacao.md).

<img src="docs/img/moderacao.png" alt="Fila de moderação com prazo, motivo e ações" width="720">
- **Nunca diz "rota segura".** Diz "com menos ocorrências reportadas".

## O que prometemos sobre privacidade

O cadastro é obrigatório (só o e-mail, sem senha) e **não é anônimo**. O que prometemos é:

> Ninguém vê quem publicou, nem a nossa equipe no dia a dia. Seu e-mail fica guardado separado do que você publica. Por lei, data, hora e IP de acesso ficam guardados por 6 meses, lacrados, e só saem com ordem judicial.

Isso é pseudonimização, e os dados continuam sendo pessoais pela LGPD. A Constituição veda o anonimato (art. 5º, IV) e o Marco Civil da Internet (art. 15) exige guarda de registros de acesso. Como funciona por dentro: [`docs/privacidade.md`](docs/privacidade.md). **O texto final ainda precisa de validação de um advogado antes do lançamento.**

Por ser código aberto, qualquer pessoa pode conferir se o sistema faz o que promete.

## Ver o protótipo

Abra [`prototype/index.html`](prototype/index.html) no navegador, ou use a versão publicada no GitHub Pages do repositório (Settings → Pages → Source: GitHub Actions). O mapa-base é o OpenFreeMap e não precisa de chave. Todos os dados do protótipo são exemplos.

## Como vai ser construído

| Parte | Tecnologia |
|---|---|
| App | React + Vite + TypeScript + Tailwind, como PWA |
| Mapa | MapLibre GL JS + PMTiles do OpenStreetMap |
| API | Hono em Cloudflare Workers, validação com Zod |
| Conteúdo | Postgres + PostGIS (Supabase) |
| Identidade | Cloudflare D1, separado do conteúdo |

Detalhes, modelo de dados e regras: [`AGENTS.md`](AGENTS.md). Fases: [`ROADMAP.md`](ROADMAP.md).

## Contribuir

Precisamos de gente de código, design, moderação, dados públicos e direito. Comece por [`CONTRIBUTING.md`](CONTRIBUTING.md). Falhas de segurança ou privacidade **não** vão em issue pública: veja [`SECURITY.md`](SECURITY.md).

Ao participar, você concorda com o [Código de Conduta](CODE_OF_CONDUCT.md).

## Licença

Código sob [AGPL-3.0](LICENSE): quem rodar uma versão modificada como serviço precisa publicar o código dela, então a promessa de privacidade pode ser conferida em qualquer cópia. Dados do mapa © colaboradores do OpenStreetMap (ODbL). Motivo da escolha: [`docs/decisoes/0001-licenca-agpl.md`](docs/decisoes/0001-licenca-agpl.md).
