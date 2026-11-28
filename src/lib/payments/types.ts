export type PaymentProviderId = "zalopay" | "sepay" | "casso";

export interface CreateDepositInput {
  depositId: string;
  userId: string;
  userEmail?: string;
  appTransId: string;
  amount: number;
  description: string;
  callbackUrl: string;
  redirectUrl: string;
  embedData?: Record<string, unknown>;
}

export interface CreateDepositResult {
  ok: boolean;
  appTransId: string;
  orderUrl: string | null;
  qrCode: string | null;
  zpTransToken?: string | null;
  returnCode: number;
  returnMessage: string;
  raw?: unknown;
}

export interface VerifiedCallbackData {
  appTransId: string;
  zpTransId: string;
  amount: number;
  appId: number;
  serverTime?: number;
  channel?: number;
  merchantUserId?: string;
  appUser?: string;
  rawData: Record<string, unknown>;
}

export interface VerifyCallbackResult {
  valid: boolean;
  reason?: string;
  data?: VerifiedCallbackData;
}

export interface QueryDepositResult {
  ok: boolean;
  status: "paid" | "pending" | "failed";
  returnCode: number;
  subReturnCode?: number;
  returnMessage: string;
  zpTransId?: string | null;
  amount?: number;
  raw?: unknown;
}

export interface PaymentProvider {
  readonly providerId: PaymentProviderId;
  isConfigured(): boolean;
  createDeposit(input: CreateDepositInput): Promise<CreateDepositResult>;
  verifyCallback(payload: unknown): VerifyCallbackResult;
  queryDeposit(appTransId: string): Promise<QueryDepositResult>;
}
