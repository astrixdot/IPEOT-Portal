// Document numbers are issued at submit.
// A draft never keeps a number, even if one was stored earlier.
// A proposal that already left draft keeps the number from its first submit.

export function periodFromCycleFinancialYear(fyLabel) {
  const label = String(fyLabel ?? "").trim();
  if (!/^[0-9]{4}-[0-9]{2}$/.test(label)) {
    const err = new Error("Scheduled numbers use the cycle financial year, for example 2027-28.");
    err.status = 400;
    err.code = "cycle_fy_required";
    throw err;
  }
  return `${label.slice(2, 4)}-${label.slice(5)}`;
}

export function keepIssuedNumbers(status, proposalNo, acknowledgementNo) {
  return status !== "DRAFT" && Boolean(proposalNo) && Boolean(acknowledgementNo);
}
