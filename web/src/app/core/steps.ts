import { ApiStep } from './api.types';

export type StepId =
  | 'idle' | 'greet' | 'aadhaar' | 'identity' | 'doc' | 'confirm'
  | 'payment' | 'cash' | 'upi' | 'submitting' | 'slip' | 'resume';

export const STEP_IDS: readonly StepId[] = [
  'idle', 'greet', 'aadhaar', 'identity', 'doc', 'confirm', 'payment', 'cash', 'upi', 'submitting', 'slip', 'resume',
];

/**
 * Header progress (UI-SPEC §3, §5): index of the current chip, 0–4; 5 = all done.
 * null = no progress header (idle, resume).
 */
const PROGRESS: Record<StepId, number | null> = {
  idle: null, resume: null,
  greet: 0,
  aadhaar: 1, identity: 1,
  doc: 2, confirm: 2,
  payment: 3, cash: 3, upi: 3,
  submitting: 4,
  slip: 5,
};

export function progressOf(step: StepId): number | null {
  return PROGRESS[step];
}

/** The server's Step enum is coarser. 'submitting' is reported as 'slip' (UI-SPEC §5). */
const API_STEP: Record<StepId, ApiStep> = {
  idle: 'idle', greet: 'greeting',
  aadhaar: 'identity', identity: 'otp',
  doc: 'document', confirm: 'confirm',
  payment: 'payment', cash: 'payment', upi: 'payment',
  submitting: 'slip', slip: 'slip', resume: 'slip',
};

export function toApiStep(step: StepId): ApiStep {
  return API_STEP[step];
}
