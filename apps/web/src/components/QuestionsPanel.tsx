import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import {
  ApiClientError,
  createAnswer,
  createFlag,
  createQuestion,
  fetchQuestionDetail,
  fetchQuestions,
  lookupCep,
  voteAnswer,
} from "../lib/api.js";
import { CrosshairIcon, MapIcon } from "./Icons.js";
import type { PickedPlaceInfo } from "./SalvadorMap.js";

interface QuestionsPanelProps {
  accessToken: string | null;
  pickedPlace: PickedPlaceInfo;
  onUseGps: () => void;
  onStartMapPick: () => void;
  onRequireLogin: () => void;
}

export function QuestionsPanel({
  accessToken,
  pickedPlace,
  onUseGps,
  onStartMapPick,
  onRequireLogin,
}: QuestionsPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [placeLabel, setPlaceLabel] = useState(() =>
    [pickedPlace.street, pickedPlace.neighborhood].filter(Boolean).join(", "),
  );
  const [cep, setCep] = useState("");
  const [body, setBody] = useState("");
  const [answerBody, setAnswerBody] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const label = [pickedPlace.street, pickedPlace.neighborhood].filter(Boolean).join(", ");
    if (label) setPlaceLabel(label);
  }, [pickedPlace.street, pickedPlace.neighborhood]);

  const listQuery = useQuery({
    queryKey: ["questions", accessToken],
    queryFn: () => fetchQuestions(accessToken),
  });

  const detailQuery = useQuery({
    queryKey: ["question-detail", selectedId, accessToken],
    queryFn: () => fetchQuestionDetail(selectedId!, accessToken),
    enabled: Boolean(selectedId),
  });

  async function handleCepBlur() {
    const digits = cep.replace(/\D/g, "");
    if (digits.length !== 8) return;
    try {
      const info = await lookupCep(digits);
      if (info.logradouro || info.bairro) {
        setPlaceLabel([info.logradouro, info.bairro].filter(Boolean).join(", "));
      }
    } catch {
      // CEP opcional
    }
  }

  async function handleCreateQuestion(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) {
      onRequireLogin();
      return;
    }
    setMsg(null);
    try {
      const q = await createQuestion(accessToken, {
        placeLabel,
        cep: cep || undefined,
        lat: pickedPlace.lat,
        lng: pickedPlace.lng,
        body,
      });
      setPlaceLabel("");
      setCep("");
      setBody("");
      setMsg(
        q.review === "em_revisao"
          ? "Sua pergunta mencionou termos de segurança e entrou na fila de revisão antes de ficar pública."
          : "Pergunta publicada!",
      );
      await listQuery.refetch();
    } catch (err) {
      setMsg(err instanceof ApiClientError ? err.message : "Erro ao publicar pergunta.");
    }
  }

  async function handleCreateAnswer(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !selectedId) {
      onRequireLogin();
      return;
    }
    try {
      await createAnswer(accessToken, selectedId, { body: answerBody });
      setAnswerBody("");
      await detailQuery.refetch();
    } catch (err) {
      setMsg(err instanceof ApiClientError ? err.message : "Erro ao enviar resposta.");
    }
  }

  async function handleVoteAnswer(answerId: string, dir: "up" | "down") {
    if (!accessToken) {
      onRequireLogin();
      return;
    }
    await voteAnswer(accessToken, answerId, dir);
    await detailQuery.refetch();
  }

  async function handleFlag(targetType: "question" | "answer", targetId: string) {
    if (!accessToken) {
      onRequireLogin();
      return;
    }
    await createFlag(accessToken, targetType, targetId, "ofensiva");
    setMsg("Denúncia registrada.");
    await listQuery.refetch();
  }

  return (
    <div className="space-y-5">
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">Perguntas do bairro</h2>
          <p className="text-xs text-muted">
            Tire dúvidas sobre uma rua com quem mora ou passa por ela.
          </p>
        </div>
        <div className="rounded-xl bg-warn-bg p-3 text-xs text-warn">
          Pergunte sobre o lugar (iluminação, movimento, horários), nunca sobre pessoas.
        </div>

        {msg && <div className="rounded-lg bg-ok-bg p-3 text-xs text-ok">{msg}</div>}

        <form onSubmit={handleCreateQuestion} className="space-y-3 border-b border-border pb-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onStartMapPick}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-medium text-ink hover:bg-card"
            >
              <MapIcon className="h-3.5 w-3.5" />
              Marcar rua no mapa
            </button>
            <button
              type="button"
              onClick={onUseGps}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-medium text-ink hover:bg-card"
            >
              <CrosshairIcon className="h-3.5 w-3.5" />
              Meu GPS
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <input
              type="text"
              value={cep}
              onChange={(e) => setCep(e.target.value)}
              onBlur={handleCepBlur}
              placeholder="CEP (opcional)"
              className="rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-text"
            />
            <input
              type="text"
              required
              value={placeLabel}
              onChange={(e) => setPlaceLabel(e.target.value)}
              placeholder="Rua ou referência"
              className="sm:col-span-2 rounded-lg border border-border bg-bg px-3 py-1.5 text-sm text-text"
            />
          </div>
          <textarea
            rows={2}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Ex.: A rua fica iluminada e movimentada por volta das 21h?"
            className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text"
          />
          <button
            type="submit"
            className="rounded-lg bg-ink px-4 py-2 text-xs font-medium text-bg hover:bg-ink-2"
          >
            {accessToken ? "Enviar pergunta" : "Entrar para perguntar"}
          </button>
        </form>

        {listQuery.isLoading && <p className="text-sm text-muted">Carregando perguntas...</p>}
        {listQuery.data && listQuery.data.length === 0 && (
          <p className="text-sm text-muted">Nenhuma pergunta publicada ainda.</p>
        )}
        <ul className="space-y-2">
          {listQuery.data?.map((q) => (
            <li key={q.id}>
              <button
                type="button"
                onClick={() => setSelectedId(q.id)}
                className={`w-full text-left rounded-lg border p-3 transition ${
                  selectedId === q.id
                    ? "border-ink bg-bg"
                    : "border-border bg-bg hover:border-ink-3"
                }`}
              >
                <div className="flex items-center justify-between text-xs text-muted">
                  <span className="font-medium text-ink">{q.placeLabel}</span>
                  <span>
                    {q.review === "em_revisao" ? "Em revisão" : `${q.answerCount} resposta(s)`}
                  </span>
                </div>
                <p className="mt-1 text-sm text-text">{q.body}</p>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="border-t border-border pt-4 space-y-3">
        <h3 className="font-display text-base font-semibold text-ink">Respostas</h3>
        {!selectedId && (
          <p className="text-sm text-muted">Selecione uma pergunta ao lado para ver ou responder.</p>
        )}

        {detailQuery.data && (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-bg p-3">
              <div className="flex items-center justify-between text-xs text-muted">
                <strong className="text-ink">{detailQuery.data.question.placeLabel}</strong>
                <button
                  type="button"
                  onClick={() => handleFlag("question", detailQuery.data!.question.id)}
                  className="text-danger underline"
                >
                  Denunciar
                </button>
              </div>
              <p className="mt-1 text-sm text-text">{detailQuery.data.question.body}</p>
            </div>

            <form onSubmit={handleCreateAnswer} className="space-y-2">
              <textarea
                rows={2}
                required
                value={answerBody}
                onChange={(e) => setAnswerBody(e.target.value)}
                placeholder="Compartilhe o que você observa nessa rua..."
                className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text"
              />
              <button
                type="submit"
                className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-bg"
              >
                Responder
              </button>
            </form>

            <ul className="space-y-2">
              {detailQuery.data.answers.map((a) => (
                <li key={a.id} className="rounded-lg border border-border bg-bg p-3 space-y-2">
                  <p className="text-sm text-text">{a.body}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <span className="rounded-full bg-accent-bg px-2 py-0.5 text-accent-ink">
                      {a.credibility}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleVoteAnswer(a.id, "up")}
                        className="rounded border border-border px-2 py-0.5 text-ink"
                      >
                        Apoiar ({a.up})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVoteAnswer(a.id, "down")}
                        className="rounded border border-border px-2 py-0.5 text-ink"
                      >
                        Discordar ({a.down})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFlag("answer", a.id)}
                        className="text-danger underline"
                      >
                        Denunciar
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
