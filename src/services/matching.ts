import { BankTransaction, BusinessReceivable, MatchType, MatchStatus } from '@prisma/client';

export interface MatchCandidate {
  bankTransaction: BankTransaction;
  businessReceivable: BusinessReceivable;
  score: number;
  matchType: MatchType;
  reasons: string[];
}

export function findMatchCandidates(
  transactions: BankTransaction[],
  receivables: BusinessReceivable[]
): MatchCandidate[] {
  const candidates: MatchCandidate[] = [];
  const usedTransactionIds = new Set<string>();
  const usedReceivableIds = new Set<string>();

  for (const tx of transactions) {
    for (const rec of receivables) {
      if (usedTransactionIds.has(tx.id)) continue;
      if (usedReceivableIds.has(rec.id)) continue;
      if (rec.status !== 'open') continue;
      if (rec.matchedAmount.toNumber() >= rec.amount.toNumber()) continue;

      const result = evaluateMatch(tx, rec);
      if (result.isMatch) {
        candidates.push({
          bankTransaction: tx,
          businessReceivable: rec,
          score: result.score,
          matchType: MatchType.auto,
          reasons: result.reasons,
        });
        usedTransactionIds.add(tx.id);
        usedReceivableIds.add(rec.id);
      }
    }
  }

  return candidates;
}

function evaluateMatch(
  transaction: BankTransaction,
  receivable: BusinessReceivable
): { isMatch: boolean; score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;
  let isMatch = false;

  const txAmount = transaction.amount.toNumber();
  const recAmount = receivable.amount.toNumber() - receivable.matchedAmount.toNumber();

  if (Math.abs(txAmount - recAmount) < 0.01) {
    score += 50;
    reasons.push('金额完全匹配');
  } else {
    return { isMatch: false, score: 0, reasons: ['金额不匹配'] };
  }

  const oppositeName = (transaction.oppositeName || '').toLowerCase();
  const customerName = (receivable.customerName || '').toLowerCase();

  if (oppositeName && customerName) {
    if (oppositeName.includes(customerName) || customerName.includes(oppositeName)) {
      score += 50;
      reasons.push('对方户名包含客户名称');
      isMatch = true;
    } else {
      const oppositeNameParts = splitName(oppositeName);
      const customerNameParts = splitName(customerName);
      
      const matchCount = oppositeNameParts.filter(part => 
        customerNameParts.includes(part) && part.length >= 2
      ).length;

      if (matchCount > 0) {
        score += 30;
        reasons.push(`对方户名与客户名称部分匹配 (${matchCount} 个关键词)`);
      }
    }
  }

  return { isMatch, score, reasons };
}

function splitName(name: string): string[] {
  return name
    .replace(/[（）()\s\-_]/g, '')
    .split(/[，,。.]/)
    .filter(s => s.length > 0);
}
