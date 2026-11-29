export class AppError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AppError";
  }
}

export class NotFoundError extends Error {
  constructor() {
    super("Not found");
    this.name = "NotFoundError";
  }
}

export type ActionState = {
  error?: string;
  ok?: string;
  inviteUrl?: string;
  expiresLabel?: string;
  needsCode?: boolean;
  emailMasked?: string;
  purpose?: "signup" | "login" | "verify_email";
};
