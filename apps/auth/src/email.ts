export interface EmailProvider {
  sendLoginCode(email: string, code: string): Promise<void>;
}

export class DevConsoleEmailProvider implements EmailProvider {
  async sendLoginCode(_email: string, code: string): Promise<void> {
    // Em desenvolvimento, exibe apenas o código no terminal local (sem registrar o e-mail).
    console.info(`[SalvaVia DEV] Código de login gerado: ${code}`);
  }
}

export class ResendEmailProvider implements EmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly fromAddress = "SalvaVia <nao-responda@salvavia.org>",
  ) {}

  async sendLoginCode(email: string, code: string): Promise<void> {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: this.fromAddress,
        to: [email],
        subject: `Seu código de acesso ao SalvaVia: ${code}`,
        text: `Use este código de 6 dígitos para entrar no SalvaVia: ${code}\n\nEle expira em 10 minutos. Se você não pediu este acesso, ignore esta mensagem.`,
      }),
    });

    if (!response.ok) {
      throw new Error(`Falha ao enviar e-mail transacional: ${response.status}`);
    }
  }
}
