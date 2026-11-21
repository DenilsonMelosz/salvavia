# Como contribuir

Obrigado pelo interesse. O projeto está no começo, então ajuda de qualquer tipo conta: código, design, textos, moderação, dados públicos e revisão jurídica.

## Antes de começar

1. Leia o [README](README.md) e as regras de privacidade em [`AGENTS.md`](AGENTS.md) (seção 6). Elas valem mais que qualquer conveniência de implementação.
2. Procure uma issue com o rótulo `boa primeira issue` ou `precisa de ajuda`. Se for algo novo, abra uma issue antes do PR para combinar o caminho.
3. Comente na issue que vai pegar, para ninguém fazer o mesmo trabalho.

## Rodar o protótipo

Não precisa instalar nada: abra `prototype/index.html` no navegador. Para checar a sintaxe do script como o CI faz:

```bash
node scripts/check-prototype.mjs
```

As instruções do app (pnpm, Workers, banco) entram aqui quando a Fase 0 começar.

## Regras do repositório

- **Nunca commite** segredos, chaves, `.dev.vars`, dumps de banco, exportações de usuários ou capturas de tela com dados reais. Se commitar por engano, avise em privado (veja [`SECURITY.md`](SECURITY.md)): apagar o commit não basta, a chave precisa ser trocada.
- **Nada de dado inventado em produção.** Exemplos só no protótipo e em testes, sempre marcados como exemplo.
- **Textos de privacidade** vêm de um arquivo só (`packages/shared/src/privacy-copy.ts`). Não escreva "anônimo", "anonimato" ou "100% seguro" na interface.
- **Nomes no código em inglês**; interface, documentação e mensagens de erro em português do Brasil.
- **Acessibilidade:** contraste WCAG AA, camada nunca identificada só por cor, todo fluxo usável pelo teclado.

## Commits e pull requests

- Commits pequenos, mensagem em português no imperativo: `Adiciona formulário de alagamento`.
- Assine cada commit com `git commit -s`. Isso adiciona `Signed-off-by` e declara que você tem o direito de enviar o código sob a licença do projeto ([DCO](https://developercertificate.org/)). Não pedimos contrato de cessão.
- Um assunto por PR. Preencha o checklist do template, inclusive a parte de privacidade.
- PRs que mexem em privacidade, moderação ou na camada de segurança precisam de revisão de quem mantém o projeto (`.github/CODEOWNERS`).
- Decisões que mudam regras de produto viram um registro em `docs/decisoes/`, no mesmo PR.

## Contribuições que não são código

- **Fontes de dados:** use o template "Fonte de dados" para sugerir uma base pública, com link, licença e frequência de atualização.
- **Moderação:** quem quiser moderar um bairro, abra uma issue com o rótulo `moderação`. Moderadores seguem [`docs/moderacao.md`](docs/moderacao.md).
- **Direito:** revisão de LGPD, Marco Civil e termos de uso é a maior pendência antes do lançamento. Veja [`docs/decisoes/0003-registro-de-acesso.md`](docs/decisoes/0003-registro-de-acesso.md).
- **Design e textos:** comente nas telas do protótipo pela issue correspondente.

## Uso de agentes de código

Pode usar. O agente deve seguir [`AGENTS.md`](AGENTS.md), e você continua responsável pelo que enviar: revise, rode os testes e assine o commit.
