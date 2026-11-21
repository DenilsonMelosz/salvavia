export function DesignSystemPreview() {
  return (
    <section className="space-y-6 rounded-xl border border-border bg-card p-5">
      <div>
        <h2 className="font-display text-lg font-semibold text-ink">
          Componentes base e tokens semânticos
        </h2>
        <p className="text-sm text-muted">
          Paleta e tipografia (Fraunces + IBM Plex Sans) servidas localmente com suporte a tema
          claro e escuro.
        </p>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-ink">Camadas do MVP (ícone + cor)</h3>
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-layer-alagamento px-3 py-1 text-xs font-medium text-card">
            <span aria-hidden="true">≈</span> Alagamento
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-layer-transito px-3 py-1 text-xs font-medium text-card">
            <span aria-hidden="true">▲</span> Trânsito
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-layer-infra px-3 py-1 text-xs font-medium text-card">
            <span aria-hidden="true">■</span> Infraestrutura
          </span>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-ink">Estados obrigatórios</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-bg p-3 text-sm text-muted">
            <strong className="block text-ink">Carregando</strong>
            Buscando relatos próximos...
          </div>
          <div className="rounded-lg border border-border bg-bg p-3 text-sm text-muted">
            <strong className="block text-ink">Vazio</strong>
            Nenhum relato ativo nesta área.
          </div>
          <div className="rounded-lg bg-warn-bg p-3 text-sm text-warn">
            <strong className="block">Sem conexão</strong>
            Você está offline. Exibindo dados em cache.
          </div>
          <div className="rounded-lg bg-danger-bg p-3 text-sm text-danger">
            <strong className="block">Erro</strong>
            Não foi possível carregar os relatos agora.
          </div>
        </div>
      </div>
    </section>
  );
}
