export const CREDIT_CARD_PAY_FROM = "credit-card";

export type PayFromAccount = {
  id: string;
  name: string;
  balanceCents: number;
  accountKey: string | null;
  locked: boolean;
};
