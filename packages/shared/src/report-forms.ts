import type { ReportCategory, Severity } from "./constants.js";

export interface ReportTypeOption {
  id: string;
  label: string;
  severity?: Severity;
}

export interface ReportDetailOption {
  label: string;
  severity?: Severity;
}

export interface ReportDetailGroup {
  id: string;
  label: string;
  shortLabel?: string;
  multi?: boolean;
  when?: readonly string[];
  options: readonly ReportDetailOption[];
}

export interface ReportTextField {
  id: string;
  label: string;
  placeholder: string;
  when?: readonly string[];
}

export interface ReportFormConfig {
  question: string;
  multiType?: boolean;
  types: readonly ReportTypeOption[];
  groups: readonly ReportDetailGroup[];
  texts: readonly ReportTextField[];
  severityLegend: Record<Severity, string>;
  alerts: readonly { when?: readonly string[]; text: string }[];
  descriptionPlaceholder: string;
}

const opt = (label: string, severity?: Severity): ReportDetailOption =>
  severity ? { label, severity } : { label };

export const REPORT_FORMS: Record<ReportCategory, ReportFormConfig> = {
  transito: {
    question: "O que houve no trânsito?",
    types: [
      { id: "acidente", label: "Acidente", severity: "media" },
      { id: "engarrafamento", label: "Engarrafamento" },
      { id: "interditada", label: "Rua interditada", severity: "alta" },
      { id: "obra", label: "Obra na via" },
      { id: "semaforo", label: "Semáforo com defeito" },
      { id: "quebrado", label: "Veículo quebrado" },
      { id: "evento", label: "Evento ou manifestação" },
    ],
    groups: [
      {
        id: "envolvidos",
        label: "Quem está envolvido?",
        multi: true,
        when: ["acidente"],
        options: [
          opt("Carro"),
          opt("Moto"),
          opt("Ônibus"),
          opt("Caminhão"),
          opt("Bicicleta"),
          opt("Pedestre"),
        ],
      },
      {
        id: "feridos",
        label: "Há feridos?",
        shortLabel: "Feridos",
        when: ["acidente"],
        options: [opt("Sim", "alta"), opt("Não"), opt("Não sei")],
      },
      {
        id: "socorro",
        label: "Socorro já está no local?",
        shortLabel: "Socorro no local",
        when: ["acidente"],
        options: [opt("Sim"), opt("Ainda não"), opt("Não sei")],
      },
      {
        id: "causa",
        label: "Causa aparente",
        shortLabel: "Causa",
        when: ["engarrafamento"],
        options: [
          opt("Acidente"),
          opt("Obra"),
          opt("Evento"),
          opt("Chuva"),
          opt("Horário de pico"),
          opt("Não sei"),
        ],
      },
      {
        id: "semaforo",
        label: "Como está o semáforo?",
        when: ["semaforo"],
        options: [opt("Apagado", "media"), opt("Piscando amarelo"), opt("Travado no vermelho")],
      },
      {
        id: "interdicao",
        label: "O que está bloqueado?",
        shortLabel: "Bloqueio",
        when: ["interditada", "obra", "quebrado", "evento"],
        options: [opt("Via toda", "alta"), opt("Uma faixa", "media"), opt("Só o acostamento")],
      },
      {
        id: "desvio",
        label: "Tem desvio sinalizado?",
        shortLabel: "Desvio sinalizado",
        when: ["interditada", "obra"],
        options: [opt("Sim"), opt("Não")],
      },
      {
        id: "fluxo",
        label: "Como está o fluxo?",
        shortLabel: "Fluxo",
        options: [opt("Lento", "baixa"), opt("Para e anda", "media"), opt("Parado", "alta")],
      },
    ],
    texts: [{ id: "sentido", label: "Sentido", placeholder: "Ex.: Iguatemi" }],
    severityLegend: {
      baixa: "Atrasa um pouco",
      media: "Atrasa bastante",
      alta: "Bloqueia a passagem",
    },
    alerts: [
      {
        when: ["acidente"],
        text: "Com feridos, ligue 192 (SAMU) antes de reportar. Não pare na pista para fotografar.",
      },
    ],
    descriptionPlaceholder:
      "Ex.: batida entre carro e moto na faixa da esquerda, perto do viaduto.",
  },

  alagamento: {
    question: "O que está acontecendo?",
    types: [
      { id: "rua", label: "Rua alagada" },
      { id: "bueiro", label: "Bueiro entupido ou transbordando" },
      { id: "imovel", label: "Água entrando em casas ou lojas", severity: "alta" },
      { id: "deslizamento", label: "Deslizamento de terra", severity: "alta" },
      { id: "encosta", label: "Risco em encosta", severity: "media" },
    ],
    groups: [
      {
        id: "altura",
        label: "Até onde chega a água?",
        shortLabel: "Água",
        when: ["rua", "imovel"],
        options: [
          opt("Até o tornozelo", "baixa"),
          opt("Até o joelho", "media"),
          opt("Acima do joelho", "alta"),
          opt("Cobre carros", "alta"),
        ],
      },
      {
        id: "passagem",
        label: "Dá para passar?",
        shortLabel: "Passagem",
        when: ["rua", "bueiro"],
        options: [
          opt("Carros passam", "baixa"),
          opt("Só veículos altos", "media"),
          opt("Ninguém passa", "alta"),
        ],
      },
      {
        id: "correnteza",
        label: "A água está",
        when: ["rua", "imovel"],
        options: [opt("Parada"), opt("Com correnteza", "alta")],
      },
      {
        id: "atingiu",
        label: "O que foi atingido?",
        multi: true,
        when: ["deslizamento"],
        options: [opt("Rua"), opt("Casas"), opt("Pessoas", "alta")],
      },
      {
        id: "sinais",
        label: "Sinais de risco",
        multi: true,
        when: ["encosta"],
        options: [
          opt("Rachaduras no terreno"),
          opt("Árvores ou postes inclinados"),
          opt("Água minando do barranco"),
          opt("Muro estufado"),
        ],
      },
      {
        id: "chuva",
        label: "Chuva agora",
        shortLabel: "Chuva",
        options: [opt("Chovendo forte"), opt("Chuva fraca"), opt("Parou de chover")],
      },
    ],
    texts: [],
    severityLegend: {
      baixa: "Dá para passar",
      media: "Passagem difícil",
      alta: "Risco ou intransitável",
    },
    alerts: [
      {
        when: ["rua", "imovel", "bueiro"],
        text: "Não atravesse água acima do joelho ou com correnteza.",
      },
      {
        when: ["deslizamento", "encosta"],
        text: "Se houver pessoas em risco, saia do local e ligue 199 (Defesa Civil).",
      },
    ],
    descriptionPlaceholder: "Ex.: água subindo rápido na descida, carro baixo não passa.",
  },

  infraestrutura: {
    question: "Qual o problema?",
    types: [
      { id: "buraco", label: "Buraco na via" },
      { id: "luz", label: "Iluminação apagada" },
      { id: "calcada", label: "Calçada danificada" },
      { id: "arvore", label: "Árvore caída", severity: "media" },
      { id: "fio", label: "Fio ou poste caído", severity: "alta" },
      { id: "tampa", label: "Bueiro sem tampa", severity: "alta" },
      { id: "esgoto", label: "Esgoto a céu aberto" },
      { id: "lixo", label: "Lixo acumulado" },
    ],
    groups: [
      {
        id: "tamanho",
        label: "Tamanho",
        shortLabel: "Tamanho",
        when: ["buraco", "calcada"],
        options: [opt("Pequeno", "baixa"), opt("Médio", "media"), opt("Grande", "alta")],
      },
      {
        id: "luzes",
        label: "Quantos postes apagados?",
        shortLabel: "Postes apagados",
        when: ["luz"],
        options: [opt("Um"), opt("Alguns"), opt("A rua toda")],
      },
      {
        id: "bloqueia",
        label: "O que está bloqueado?",
        shortLabel: "Bloqueia",
        multi: true,
        when: ["arvore", "fio", "lixo"],
        options: [opt("Calçada"), opt("Uma faixa"), opt("Via toda", "alta")],
      },
      {
        id: "risco",
        label: "Risco para quem?",
        shortLabel: "Risco para",
        multi: true,
        options: [opt("Pedestres"), opt("Motos e bicicletas"), opt("Carros")],
      },
      {
        id: "tempo",
        label: "Há quanto tempo está assim?",
        shortLabel: "Desde",
        options: [opt("Hoje"), opt("Esta semana"), opt("Há mais de um mês")],
      },
      {
        id: "prefeitura",
        label: "Já avisou a prefeitura (156)?",
        shortLabel: "Prefeitura avisada",
        options: [opt("Sim"), opt("Não")],
      },
    ],
    texts: [],
    severityLegend: {
      baixa: "Incomoda",
      media: "Atrapalha a passagem",
      alta: "Risco de acidente",
    },
    alerts: [
      {
        when: ["fio"],
        text: "Não toque nem se aproxime do fio. Avise a distribuidora de energia (Coelba).",
      },
    ],
    descriptionPlaceholder:
      "Ex.: buraco fundo logo depois da faixa de pedestre, difícil de ver à noite.",
  },

  ruido: {
    question: "De onde vem o barulho ou aglomeração?",
    multiType: true,
    types: [
      { id: "paredao", label: "Som automotivo ou paredão" },
      { id: "festa", label: "Festa ou evento" },
      { id: "aglomeracao", label: "Aglomeração com tumulto", severity: "media" },
      { id: "bar", label: "Bar ou estabelecimento" },
      { id: "obra", label: "Obra fora do horário" },
      { id: "fogos", label: "Fogos" },
      { id: "alarme", label: "Alarme disparado" },
    ],
    groups: [
      {
        id: "desde",
        label: "Desde quando?",
        shortLabel: "Há",
        options: [opt("Menos de 1 hora"), opt("1 a 3 horas"), opt("Mais de 3 horas", "media")],
      },
      {
        id: "horario",
        label: "Horário",
        options: [opt("Dia"), opt("Noite"), opt("Madrugada", "media")],
      },
      {
        id: "freq",
        label: "Com que frequência acontece?",
        shortLabel: "Frequência",
        options: [opt("Primeira vez"), opt("Às vezes"), opt("Toda semana", "media")],
      },
    ],
    texts: [],
    severityLegend: {
      baixa: "Incomoda",
      media: "Impede de dormir ou circular",
      alta: "Muito alto ou com bloqueio da via",
    },
    alerts: [],
    descriptionPlaceholder:
      "Ex.: carro parado na praça com som alto ou aglomeração fechando a rua.",
  },
};

const SEV_RANK: Record<Severity, number> = { baixa: 0, media: 1, alta: 2 };

export function suggestReportSeverity(
  category: ReportCategory,
  subtype: string,
  selected: Record<string, string[]>,
): Severity {
  const form = REPORT_FORMS[category];
  let best: Severity | null = null;
  const bump = (s?: Severity) => {
    if (s && (best === null || SEV_RANK[s] > SEV_RANK[best])) {
      best = s;
    }
  };

  const typeCfg = form.types.find((t) => t.id === subtype);
  bump(typeCfg?.severity);

  for (const group of form.groups) {
    if (group.when && !group.when.includes(subtype)) continue;
    const chosen = selected[group.id] ?? [];
    for (const label of chosen) {
      const optCfg = group.options.find((o) => o.label === label);
      bump(optCfg?.severity);
    }
  }

  return best ?? "media";
}
