# Segurança e privacidade

## Como relatar uma falha

**Não abra issue pública.** Use o relato privado do GitHub: aba **Security** → **Report a vulnerability**. Se não tiver conta no GitHub, escreva para o e-mail de contato dos mantenedores (a definir antes do lançamento; enquanto isso, use o relato privado).

Inclua o que fez, o que esperava e o que aconteceu. Respondemos em até 3 dias úteis e combinamos com você a data de divulgação.

## O que conta como falha de segurança aqui

Além das falhas comuns (injeção, acesso indevido, vazamento de segredo), para o SalvaVia **qualquer jeito de descobrir quem publicou algo** é falha grave. Exemplos:

- ligar conteúdo a e-mail, conta, IP ou aparelho por qualquer resposta da API, log, tempo de resposta ou metadado;
- descobrir o ponto exato ou o horário de um relato de segurança a partir das zonas;
- ver o autor pela tela de moderação;
- decifrar o registro de acesso sem a chave privada offline;
- burlar a revisão de perguntas sobre segurança ou a detecção de descrição de pessoas.

## O que não é falha

- Os limites das regras públicas (raio de 300 m, atraso, mínimo de relatos) estão documentados de propósito. Ideias para endurecê-los são bem-vindas em issue normal.
- Relatos falsos isolados são assunto de moderação, não de segurança.

## Segredos

O repositório é público. Chaves (`EMAIL_KEY`, `LINK_KEY`, chave de JWT, chave pública do registro de acesso) ficam só em `wrangler secret`. A chave privada do registro de acesso nunca fica online. Se um segredo vazar, ele é trocado e o incidente é registrado em `docs/decisoes/`.
