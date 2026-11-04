export function csv(
  rows: Record<string, unknown>[],
  headers?: string[],
): string {
  const keys = headers ?? Object.keys(rows[0] ?? {});
  const cell = (v: unknown) => {
    let s = v == null ? "" : String(v);
    if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return (
    "\uFEFF" +
    [
      keys.map(cell).join(","),
      ...rows.map((r) => keys.map((k) => cell(r[k])).join(",")),
    ].join("\r\n")
  );
}
export const evaluationHeaders = [
  "participant_id",
  "condition",
  "baseline",
  "post",
  "delayed",
  "independent",
  "source",
  "assessment_date",
];
export function parseEvaluationCsv(input: string): Record<string, string>[] {
  if (input.length > 64000) throw Error("Import is limited to 64 KB.");
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quote = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') {
      if (quote && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else quote = !quote;
    } else if (!quote && (c === "," || c === "\n")) {
      row.push(cell);
      cell = "";
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    } else if (c !== "\r") cell += c;
  }
  if (quote) throw Error("Unclosed CSV quotation.");
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  const header = rows.shift()?.map((x) => x.replace(/^\uFEFF/, "").trim());
  if (!header || header.join(",") !== evaluationHeaders.join(","))
    throw Error(
      "Use the provided CSV column order; names and extra fields are not accepted.",
    );
  if (rows.length > 200 || !rows.length)
    throw Error("Import 1–200 participant records.");
  return rows.map((r) => {
    if (r.length !== header.length)
      throw Error("CSV row has the wrong number of fields.");
    return Object.fromEntries(header.map((h, i) => [h, r[i].trim()]));
  });
}
export const dictionary = `field,meaning\nparticipant_id,Pseudonymous study code; never a student name\ncondition,learnproof_adaptive or google_forms_teacher_feedback\nbaseline,Externally entered score 0–100; blank means missing\npost,Externally entered post-test score 0–100; blank means missing\ndelayed,Externally entered delayed-test score 0–100; blank means missing\nindependent,Teacher attestation of independently scored outcome; not browser proof\nsource,Assessment instrument or external source; do not include personal data\nassessment_date,ISO date of entered assessment record\nsynthetic,1 means demonstration data; excluded by default\ncohort_id,Evaluation cohort identifier\ncreated_at,Record import time in UTC\n`;
