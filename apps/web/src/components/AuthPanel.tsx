import { PRIVACY_LOGIN_HINT, PRIVACY_PROMISE_SHORT, type MeResponse } from "@salvavia/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import {
  ApiClientError,
  createAppeal,
  deleteMyAccount,
  deleteMyReport,
  exportMyData,
  fetchMyReports,
  logoutSession,
  requestLoginCode,
  verifyLoginCode,
} from "../lib/api.js";

interface AuthPanelProps {
  accessToken: string | null;
  profile: MeResponse | null;
  onTokenChange: (token: string | null) => void;
  onRefreshProfile: () => void;
}

export function AuthPanel({
  accessToken,
  profile,
  onTokenChange,
  onRefreshProfile,
}: AuthPanelProps) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();

  const myReportsQuery = useQuery({
    queryKey: ["my-reports", accessToken],
    queryFn: () => fetchMyReports(accessToken!),
    enabled: Boolean(accessToken),
  });

  async function handleDeleteReport(reportId: string) {
    if (!accessToken) return;
    setErrorMsg(null);
    try {
      await deleteMyReport(accessToken, reportId);
      setInfoMsg("Relato excluído.");
      await myReportsQuery.refetch();
      await queryClient.invalidateQueries({ queryKey: ["public-reports"] });
      onRefreshProfile();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Erro ao excluir relato.");
    }
  }

  async function handleRequestCode(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      await requestLoginCode(email, "dev-turnstile-ok");
      setStep("code");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Não foi possível enviar o código. Verifique se o Worker de login está ativo.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyCode(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const token = await verifyLoginCode(email, code);
      onTokenChange(token);
      setCode("");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : "Não foi possível validar o código.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    try {
      await logoutSession();
    } finally {
      onTokenChange(null);
      setStep("email");
      setBusy(false);
    }
  }

  async function handleExport() {
    if (!accessToken) return;
    const data = await exportMyData(accessToken);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "salvavia-meus-dados.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDelete(mode: "desvincular" | "apagar") {
    setErrorMsg(null);
    setBusy(true);
    try {
      await deleteMyAccount(mode);
      onTokenChange(null);
      setStep("email");
      setInfoMsg("Conta excluída.");
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Erro ao excluir conta.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAppeal(actionId: string) {
    if (!accessToken) return;
    await createAppeal(accessToken, actionId, "Solicito nova análise da moderação.");
    setInfoMsg("Pedido de revisão enviado para outro moderador.");
    onRefreshProfile();
  }

  if (accessToken) {
    return (
      <section className="rounded-xl border border-border bg-card p-5 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-ink">Sua conta e privacidade</h2>
          <button
            type="button"
            onClick={handleLogout}
            disabled={busy}
            className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-ink hover:bg-bg"
          >
            Sair
          </button>
        </div>

        {infoMsg && <div className="rounded-lg bg-ok-bg p-3 text-xs text-ok">{infoMsg}</div>}
        {errorMsg && <div className="rounded-lg bg-danger-bg p-3 text-xs text-danger">{errorMsg}</div>}

        {profile ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-bg p-3">
                <div className="text-xs text-muted">Confiança</div>
                <div className="text-xl font-semibold text-ink">{profile.trust}/100</div>
              </div>
              <div className="rounded-lg border border-border bg-bg p-3">
                <div className="text-xs text-muted">Papel</div>
                <div className="text-xl font-semibold text-ink">{profile.role}</div>
              </div>
              <div className="rounded-lg border border-border bg-bg p-3">
                <div className="text-xs text-muted">Relatos / Perguntas</div>
                <div className="text-xl font-semibold text-ink">
                  {profile.counts.reports} / {profile.counts.questions}
                </div>
              </div>
            </div>

            {profile.notices.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-ink">Avisos de moderação</h3>
                {profile.notices.map((n) => (
                  <div
                    key={n.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warn-bg p-3 text-xs text-warn"
                  >
                    <span>
                      Ação "{n.action}" em {n.targetType}. {n.note ?? ""}
                    </span>
                    {n.canAppeal && (
                      <button
                        type="button"
                        onClick={() => handleAppeal(n.id)}
                        className="rounded border border-warn px-2 py-1 font-medium"
                      >
                        Pedir revisão
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2 border-t border-border pt-4">
              <h3 className="text-xs font-semibold text-ink">
                Meus relatos ({myReportsQuery.data?.length ?? 0})
              </h3>
              {myReportsQuery.isLoading && (
                <p className="text-xs text-muted">Carregando seus relatos...</p>
              )}
              {myReportsQuery.data && myReportsQuery.data.length === 0 && (
                <p className="text-xs text-muted">Você ainda não publicou relatos.</p>
              )}
              {myReportsQuery.data && myReportsQuery.data.length > 0 && (
                <ul className="space-y-2">
                  {myReportsQuery.data.map((r) => (
                    <li
                      key={r.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-bg p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <strong className="capitalize text-ink">
                          {r.category} · {r.subtype}
                        </strong>
                        {r.body && <p className="truncate text-muted">{r.body}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteReport(r.id)}
                        className="shrink-0 rounded-lg border border-danger px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger-bg"
                      >
                        Excluir
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <button
                type="button"
                onClick={handleExport}
                className="rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-medium text-ink"
              >
                Baixar meus dados (JSON)
              </button>

              <div className="rounded-lg border border-border bg-bg p-3 space-y-2">
                <label className="block text-xs text-muted">
                  Para excluir sua conta, digite <strong className="text-ink">EXCLUIR</strong>:
                  <input
                    type="text"
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    placeholder="EXCLUIR"
                    className="mt-1 w-full max-w-xs rounded-lg border border-border bg-card px-2.5 py-1 text-xs text-text"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || deleteConfirm !== "EXCLUIR"}
                    onClick={() => handleDelete("desvincular")}
                    className="rounded-lg border border-danger px-3 py-1.5 text-xs text-danger disabled:opacity-40"
                  >
                    Excluir conta (manter relatos sem vínculo)
                  </button>
                  <button
                    type="button"
                    disabled={busy || deleteConfirm !== "EXCLUIR"}
                    onClick={() => handleDelete("apagar")}
                    className="rounded-lg bg-danger px-3 py-1.5 text-xs font-medium text-card disabled:opacity-40"
                  >
                    Excluir conta e apagar tudo
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">Carregando dados da conta...</p>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-border bg-card p-5 space-y-4 max-w-md">
      <div>
        <h2 className="font-display text-lg font-semibold text-ink">Entrar sem senha</h2>
        <p className="mt-1 text-sm text-muted">{PRIVACY_LOGIN_HINT}</p>
      </div>

      <div className="rounded-lg bg-accent-bg p-3 text-xs text-accent-ink">
        {PRIVACY_PROMISE_SHORT}
      </div>

      {infoMsg && <div className="rounded-lg bg-ok-bg p-3 text-xs text-ok">{infoMsg}</div>}

      {errorMsg && (
        <div role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-danger">
          {errorMsg}
        </div>
      )}

      {step === "email" ? (
        <form onSubmit={handleRequestCode} className="space-y-3">
          <label className="block text-sm font-medium text-ink">
            E-mail
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@exemplo.com"
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-ink px-4 py-2 text-sm font-medium text-bg hover:bg-ink-2 disabled:opacity-60"
          >
            {busy ? "Enviando..." : "Receber código de 6 dígitos"}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyCode} className="space-y-3">
          <p className="text-xs text-muted">
            Em desenvolvimento, confira o código no terminal do Worker de login.
          </p>
          <label className="block text-sm font-medium text-ink">
            Código de 6 dígitos
            <input
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm tracking-widest text-text focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep("email")}
              className="rounded-lg border border-border px-3 py-2 text-sm text-ink"
            >
              Voltar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-1 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-bg hover:bg-ink-2 disabled:opacity-60"
            >
              {busy ? "Validando..." : "Entrar"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
