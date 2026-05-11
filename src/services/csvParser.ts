import csv from 'csv-parser';
import { Readable } from 'stream';

export interface StandardCsvRow {
  交易日期: string;
  交易流水号: string;
  对方账号: string;
  对方户名: string;
  交易金额: string;
  账户余额: string;
  交易类型: string;
  摘要: string;
}

export interface ParsedTransaction {
  transactionDate: Date;
  transactionNo: string;
  oppositeAccount: string;
  oppositeName: string;
  amount: number;
  balance: number | null;
  transactionType: string;
  remark: string;
  rowIndex: number;
  errors: string[];
}

export async function parseStandardCsv(content: string): Promise<ParsedTransaction[]> {
  const results: ParsedTransaction[] = [];
  let rowIndex = 0;

  return new Promise((resolve, reject) => {
    const stream = Readable.from(content);
    
    stream
      .pipe(csv({ headers: true }))
      .on('data', (row: StandardCsvRow) => {
        rowIndex++;
        const parsed = parseRow(row, rowIndex);
        results.push(parsed);
      })
      .on('end', () => resolve(results))
      .on('error', (error: Error) => reject(error));
  });
}

function parseRow(row: StandardCsvRow, rowIndex: number): ParsedTransaction {
  const errors: string[] = [];
  let transactionDate: Date | null = null;
  let amount: number | null = null;
  let balance: number | null = null;

  const dateStr = row['交易日期']?.trim();
  if (!dateStr) {
    errors.push('交易日期不能为空');
  } else {
    transactionDate = parseDate(dateStr);
    if (!transactionDate) {
      errors.push(`无效的交易日期格式: ${dateStr}`);
    }
  }

  const transactionNo = row['交易流水号']?.trim() || '';
  if (!transactionNo) {
    errors.push('交易流水号不能为空');
  }

  const amountStr = row['交易金额']?.trim();
  if (!amountStr) {
    errors.push('交易金额不能为空');
  } else {
    amount = parseAmount(amountStr);
    if (amount === null || isNaN(amount)) {
      errors.push(`无效的交易金额格式: ${amountStr}`);
    }
  }

  const balanceStr = row['账户余额']?.trim();
  if (balanceStr) {
    balance = parseAmount(balanceStr);
    if (balance === null || isNaN(balance)) {
      errors.push(`无效的账户余额格式: ${balanceStr}`);
    }
  }

  return {
    transactionDate: transactionDate || new Date(),
    transactionNo,
    oppositeAccount: row['对方账号']?.trim() || '',
    oppositeName: row['对方户名']?.trim() || '',
    amount: amount || 0,
    balance,
    transactionType: row['交易类型']?.trim() || '',
    remark: row['摘要']?.trim() || '',
    rowIndex,
    errors,
  };
}

function parseDate(dateStr: string): Date | null {
  const formats = [
    /^(\d{4})-(\d{2})-(\d{2})$/,
    /^(\d{4})\/(\d{2})\/(\d{2})$/,
    /^(\d{2})\/(\d{2})\/(\d{4})$/,
    /^(\d{8})$/,
  ];

  for (const regex of formats) {
    const match = dateStr.match(regex);
    if (match) {
      let year: number, month: number, day: number;
      
      if (regex.source.includes('\\d{8}')) {
        year = parseInt(match[1].substring(0, 4));
        month = parseInt(match[1].substring(4, 6)) - 1;
        day = parseInt(match[1].substring(6, 8));
      } else if (dateStr.includes('/') && match[1].length === 2) {
        year = parseInt(match[3]);
        month = parseInt(match[1]) - 1;
        day = parseInt(match[2]);
      } else {
        year = parseInt(match[1]);
        month = parseInt(match[2]) - 1;
        day = parseInt(match[3]);
      }

      const date = new Date(year, month, day);
      if (date.getFullYear() === year && 
          date.getMonth() === month && 
          date.getDate() === day) {
        return date;
      }
    }
  }
  
  return null;
}

function parseAmount(amountStr: string): number | null {
  const cleaned = amountStr
    .replace(/,/g, '')
    .replace(/[￥¥]/g, '')
    .trim();
  
  const amount = parseFloat(cleaned);
  return isNaN(amount) ? null : amount;
}
