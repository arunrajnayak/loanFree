import { NextRequest, NextResponse } from "next/server";
import { eq, and, asc, ne } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { interestRateChanges, loans } from "@/lib/schema";
import { ensureInterestRateChangesTable } from "@/lib/queries";

function isValidISODate(dateStr: unknown): dateStr is string {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function isValidRate(rate: unknown): rate is number {
  return typeof rate === "number" && Number.isFinite(rate) && rate > 0 && rate <= 50;
}

export async function GET(request: NextRequest) {
  const loanIdParam = request.nextUrl.searchParams.get("loanId");
  if (!loanIdParam) {
    return NextResponse.json({ error: "loanId required" }, { status: 400 });
  }
  const loanId = Number.parseInt(loanIdParam, 10);
  if (!Number.isFinite(loanId) || loanId <= 0) {
    return NextResponse.json({ error: "Invalid loanId" }, { status: 400 });
  }

  await ensureInterestRateChangesTable();
  const rows = await getDb()
    .select()
    .from(interestRateChanges)
    .where(eq(interestRateChanges.loanId, loanId))
    .orderBy(asc(interestRateChanges.effectiveDate), asc(interestRateChanges.id))
    .all();

  return NextResponse.json(rows);
}

export async function POST(request: Request) {
  const body = await request.json();
  const loanId = Number(body.loanId ?? 1);
  const effectiveDate = body.effectiveDate;
  const interestRate = Number(body.interestRate);
  const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;

  if (!Number.isFinite(loanId) || loanId <= 0) {
    return NextResponse.json({ error: "Invalid loanId" }, { status: 400 });
  }
  if (!isValidISODate(effectiveDate)) {
    return NextResponse.json({ error: "Valid effectiveDate (YYYY-MM-DD) is required" }, { status: 400 });
  }
  if (!isValidRate(interestRate)) {
    return NextResponse.json({ error: "Interest rate must be between 0 and 50%" }, { status: 400 });
  }

  await ensureInterestRateChangesTable();
  const db = getDb();

  const loan = await db.select().from(loans).where(eq(loans.id, loanId)).get();
  if (!loan) {
    return NextResponse.json({ error: "Loan not found" }, { status: 404 });
  }

  const existing = await db
    .select()
    .from(interestRateChanges)
    .where(
      and(
        eq(interestRateChanges.loanId, loanId),
        eq(interestRateChanges.effectiveDate, effectiveDate)
      )
    )
    .get();

  if (existing) {
    return NextResponse.json(
      { error: `A rate change for ${effectiveDate} already exists. Edit the existing entry instead.` },
      { status: 409 }
    );
  }

  const created = await db
    .insert(interestRateChanges)
    .values({
      loanId,
      effectiveDate,
      interestRate,
      notes,
    })
    .returning()
    .get();

  return NextResponse.json(created, { status: 201 });
}

export async function PUT(request: Request) {
  const body = await request.json();
  const id = Number(body.id);
  const effectiveDate = body.effectiveDate;
  const interestRate = Number(body.interestRate);
  const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;

  if (!Number.isFinite(id) || id <= 0) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }
  if (!isValidISODate(effectiveDate)) {
    return NextResponse.json({ error: "Valid effectiveDate (YYYY-MM-DD) is required" }, { status: 400 });
  }
  if (!isValidRate(interestRate)) {
    return NextResponse.json({ error: "Interest rate must be between 0 and 50%" }, { status: 400 });
  }

  await ensureInterestRateChangesTable();
  const db = getDb();

  const current = await db
    .select()
    .from(interestRateChanges)
    .where(eq(interestRateChanges.id, id))
    .get();

  if (!current) {
    return NextResponse.json({ error: "Rate change not found" }, { status: 404 });
  }

  const conflict = await db
    .select()
    .from(interestRateChanges)
    .where(
      and(
        eq(interestRateChanges.loanId, current.loanId),
        eq(interestRateChanges.effectiveDate, effectiveDate),
        ne(interestRateChanges.id, id)
      )
    )
    .get();

  if (conflict) {
    return NextResponse.json(
      { error: `Another rate change already exists on ${effectiveDate}.` },
      { status: 409 }
    );
  }

  const updated = await db
    .update(interestRateChanges)
    .set({
      effectiveDate,
      interestRate,
      notes,
    })
    .where(eq(interestRateChanges.id, id))
    .returning()
    .get();

  return NextResponse.json(updated);
}

export async function DELETE(request: NextRequest) {
  const idParam = request.nextUrl.searchParams.get("id");
  if (!idParam) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }
  const id = Number.parseInt(idParam, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  await ensureInterestRateChangesTable();
  const deleted = await getDb()
    .delete(interestRateChanges)
    .where(eq(interestRateChanges.id, id))
    .returning()
    .get();

  if (!deleted) {
    return NextResponse.json({ error: "Rate change not found" }, { status: 404 });
  }

  return NextResponse.json({ success: true, deleted });
}
