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

function periodOfNumber(number) {
  return String(number || "").split("/")[2] || "";
}

/** Keep the first issued pair only when the proposal has left draft and the year still matches. */
export function keepIssuedNumbers(status, proposalNo, acknowledgementNo, period) {
  if (status === "DRAFT" || !proposalNo || !acknowledgementNo) return false;
  if (period && (periodOfNumber(proposalNo) !== period || periodOfNumber(acknowledgementNo) !== period)) return false;
  return true;
}
