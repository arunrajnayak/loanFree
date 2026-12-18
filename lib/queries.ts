import { eq, desc, asc, and, sql } from "drizzle-orm";
import { getDb } from "./db";
import {
  loans,
  disbursements,
  payments,
  interestRecords,
  interestRateChanges,
  predictionScenarios,
  type Loan,
  type Payment,
} from "./schema";

let ensureRateTablePromise: Promise<void> | null = null;

/**
 * Ensures the interest_rate_changes table exists on existing local/Turso DBs
 * that may not have run drizzle-kit migrate after deployment.
 */
export async function ensureInterestRateChangesTable() {
  if (!ensureRateTablePromise) {
    ensureRateTablePromise = (async () => {
      await getDb().run(sql`
        CREATE TABLE IF NOT EXISTS interest_rate_changes (
          id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
          loan_id integer NOT NULL REFERENCES loans(id),
          effective_date text NOT NULL,
          interest_rate real NOT NULL,
          notes text,
          created_at text NOT NULL
        )
      `);
    })().catch((err) => {
      ensureRateTablePromise = null;
      throw err;
    });
  }
  await ensureRateTablePromise;
}

export async function getLoanById(id: number) {
  return await getDb().select().from(loans).where(eq(loans.id, id)).get();
}

export async function getDisbursements(loanId: number) {
  return await getDb()
    .select()
    .from(disbursements)
    .where(eq(disbursements.loanId, loanId))
    .orderBy(disbursements.date)
    .all();
}

export async function getPayments(loanId: number, type?: string) {
  const conditions = [eq(payments.loanId, loanId)];
  if (type) {
    conditions.push(eq(payments.type, type as Payment["type"]));
  }
  return await getDb()
    .select()
    .from(payments)
    .where(and(...conditions))
    .orderBy(desc(payments.date))
    .all();
}

export async function getInterestRecords(loanId: number) {
  return await getDb()
    .select()
    .from(interestRecords)
    .where(eq(interestRecords.loanId, loanId))
    .orderBy(interestRecords.month)
    .all();
}

export async function getInterestRateChanges(loanId: number) {
  await ensureInterestRateChangesTable();
  return await getDb()
    .select()
    .from(interestRateChanges)
    .where(eq(interestRateChanges.loanId, loanId))
    .orderBy(asc(interestRateChanges.effectiveDate), asc(interestRateChanges.id))
    .all();
}

export async function getScenarios(loanId: number) {
  return await getDb()
    .select()
    .from(predictionScenarios)
    .where(eq(predictionScenarios.loanId, loanId))
    .all();
}

export async function getLoanSummary(loanId: number) {
  const loan = await getLoanById(loanId);
  if (!loan) return null;

  const [disbRow, bankRow, builderRow, interestRow] = await Promise.all([
    getDb()
      .select({ total: sql<number>`COALESCE(SUM(${disbursements.amount}), 0)` })
      .from(disbursements)
      .where(eq(disbursements.loanId, loanId))
      .get(),
    getDb()
      .select({
        total: sql<number>`COALESCE(SUM(${payments.amount}), 0)`,
        totalPrincipal: sql<number>`COALESCE(SUM(${payments.principalComponent}), 0)`,
        totalInterest: sql<number>`COALESCE(SUM(${payments.interestComponent}), 0)`,
      })
      .from(payments)
      .where(and(eq(payments.loanId, loanId), sql`${payments.type} IN ('emi', 'prepayment')`))
      .get(),
    getDb()
      .select({ total: sql<number>`COALESCE(SUM(${payments.amount}), 0)` })
      .from(payments)
      .where(and(eq(payments.loanId, loanId), eq(payments.type, "builder")))
      .get(),
    getDb()
      .select({ total: sql<number>`COALESCE(SUM(${interestRecords.amount}), 0)` })
      .from(interestRecords)
      .where(eq(interestRecords.loanId, loanId))
      .get(),
  ]);

  const totalDisbursed = disbRow!.total;
  const bankPayments = bankRow!;
  const builderPayments = builderRow!.total;
  const interestTotal = interestRow!.total;

  // Correct outstanding balance:
  // disbursed + all_interest_charged - all_bank_payments (construction loan: disbursements in tranches)
  const outstandingBalance = totalDisbursed + interestTotal - bankPayments.total;

  return {
    loan,
    outstandingBalance,
    totalDisbursed,
    totalPaidToBank: bankPayments.total,
    totalPaidToBuilder: builderPayments,
    totalInterestPaid: interestTotal,
    totalPrincipalPaid: bankPayments.total - interestTotal,
  };
}
