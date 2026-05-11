import * as crypto from 'crypto';

export interface FingerprintInput {
  bankAccountNumber: string;
  transactionDate: Date;
  transactionNo: string;
  amount: number;
}

export function generateFingerprint(input: FingerprintInput): string {
  const dateStr = input.transactionDate.toISOString().split('T')[0];
  const amountStr = input.amount.toFixed(2);
  
  const rawString = [
    input.bankAccountNumber.trim(),
    dateStr,
    input.transactionNo.trim(),
    amountStr
  ].join('|');
  
  return crypto
    .createHash('sha256')
    .update(rawString, 'utf8')
    .digest('hex');
}
