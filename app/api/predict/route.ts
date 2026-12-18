import { NextRequest, NextResponse } from "next/server";
import { getLoanSummary, getInterestRateChanges } from "@/lib/queries";
import {
  predictPayoff,
  addMonths,
  getEffectiveRateOnDate,
  type PredictionConfig,
  type RateChange,
} from "@/lib/calculations";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { loanId, config } = body as {
    loanId: number;
    config: PredictionConfig & { interestRate?: number; rateChanges?: RateChange[] };
  };

  const [summary, dbRateChanges] = await Promise.all([
    getLoanSummary(loanId),
    getInterestRateChanges(loanId),
  ]);
  if (!summary) {
    return NextResponse.json({ error: "Loan not found" }, { status: 404 });
  }

  const { loan, outstandingBalance } = summary;
  const rate = config.interestRate ?? loan.interestRate;
  const activeRateChanges =
    config.rateChanges ?? (config.interestRate !== undefined ? [] : dbRateChanges);

  // Determine start month (next month from today)
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const startMonth = addMonths(currentMonth, 1);

  const remainingTenureMonths =
    loan.tenureYears * 12 -
    monthsDiff(loan.startDate, startMonth);

  const result = predictPayoff(
    outstandingBalance,
    rate,
    loan.emi,
    startMonth,
    config,
    remainingTenureMonths,
    activeRateChanges
  );

  const effectiveRateAtStart = getEffectiveRateOnDate(
    rate,
    activeRateChanges,
    `${startMonth}-01`
  );

  return NextResponse.json({
    ...result,
    currentBalance: outstandingBalance,
    interestRate: effectiveRateAtStart,
    baseEmi: loan.emi,
  });
}

function monthsDiff(startDate: string, endMonth: string): number {
  const [sy, sm] = startDate.split("-").map(Number);
  const [ey, em] = endMonth.split("-").map(Number);
  return (ey - sy) * 12 + (em - sm);
}
