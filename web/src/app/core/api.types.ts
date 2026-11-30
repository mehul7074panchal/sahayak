// TypeScript mirrors of api/Sahayak.Api/Contracts/Dtos.cs. Enums are camelCase strings on the wire.

export type Lang = 'gu-IN' | 'hi-IN' | 'en-IN' | 'mr-IN';

export type ApiStep = 'idle' | 'greeting' | 'identity' | 'otp' | 'document' | 'confirm' | 'payment' | 'slip' | 'done';
export type SessionStatus = 'inProgress' | 'paymentPending' | 'submitted' | 'unverified' | 'cancelled';
export type DocType = 'electricityBill' | 'voterId' | 'rationCard' | 'rentAgreement';
export type PaymentMethod = 'upi' | 'cash' | 'later';
export type SpeechEngine = 'webspeech' | 'sarvam';
export type OcrEngine = 'tesseract' | 'azure';

export type EventType =
  | 'session_started' | 'step_started' | 'step_done' | 'language_switched'
  | 'stt_heard' | 'stt_misheard' | 'silence_timeout' | 'tap_fallback' | 'stop_said' | 'repeat_pressed'
  | 'qr_scanned' | 'sample_used' | 'ocr_done' | 'ocr_failed'
  | 'address_corrected' | 'address_unverified'
  | 'payment_upi' | 'payment_cash' | 'payment_later'
  | 'slip_printed' | 'session_resumed' | 'session_cancelled' | 'operator_reset' | 'camera_unavailable' | 'saved_for_later' | 'provider_fallback';

// ---- Requests ----
export interface CreateSessionRequest { kioskId?: string }
export interface LanguageRequest { language: Lang }
export interface IdentityRequest { qrPayload: string }
export interface OtpRequest { otp: string }
export interface AddressRequest { docType: DocType; ocrAddress: string; spokenCorrection?: string }
export interface PaymentRequest { method: PaymentMethod; amount: number }
export interface ClientEventRequest { step: ApiStep; eventType: EventType; detail?: unknown }
export interface KioskUpdateRequest { state: string; defaultLanguage: Lang }
export interface TtsRequest { text: string; language: Lang }

// ---- Responses ----
export interface HealthView { status: string }
/** mode: APP_MODE on the API — dev = everything local, live = real Sarvam + Azure. */
export interface CapabilitiesView { speech: SpeechEngine; ocr: OcrEngine; fee: number; mode?: 'dev' | 'live'; devTools?: boolean }
export interface KioskView { id: string; state: string; defaultLanguage: Lang }

export interface SessionView {
  id: string;
  requestNo: string;
  language: Lang;
  step: ApiStep;
  status: SessionStatus;
  name: string | null;
  aadhaarMasked: string | null;
  mobileMasked: string | null;
  docType: DocType | null;
  finalAddress: string | null;
  matchScore: number | null;
  paidAmount: number;
  createdAt: string;
}

export interface SessionStatusView extends SessionView { statusText: string; expectedDays: string }
export interface IdentityView { name: string; aadhaarMasked: string; mobileMasked: string }
export interface OtpView { ok: boolean }
export interface AddressView { finalAddress: string; matchScore: number; verified: boolean }
export interface SlipView {
  requestNo: string; status: SessionStatus; statusText: string;
  expectedDays: string; nextStep: string; createdAt: string;
}
export interface SttView { text: string; language: Lang; confidence: number }
export interface OcrView { text: string }
export interface ErrorView { error: string }

export interface StatsView {
  totalSessions: number;
  completed: number;
  completedWithoutHelp: number;
  completionWithoutHelpPct: number;
  avgSecondsToSlip: number;
  avgSecondsPerStep: Partial<Record<ApiStep, number>>;
  tapFallbacks: number;
  misheard: number;
  stopSaid: number;
  unverified: number;
  paymentPending: number;
  languages: Partial<Record<Lang, number>>;
}
