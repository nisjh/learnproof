type ExportRow = Record<string, unknown>;

/** A genuine one-page PDF summary, with no learner answers or credentials. */
export function resultsPdf(rows: ExportRow[]): Uint8Array {
  const participants = new Set(rows.map(row => String(row.participant_code)));
  const lines = ["LearnProof classroom results", "Aggregated assessment summary", `Participants: ${participants.size}`, `Generated (UTC): ${new Date().toISOString()}`, ""];
  for (const stage of ["baseline", "immediate", "delayed"]) {
    const unique = new Map<string, ExportRow>();
    for (const row of rows) if (row.stage === stage) unique.set(String(row.participant_code), row);
    if (!unique.size) continue;
    const complete = [...unique.values()].filter(row => row.missing_assessment === 0);
    const scores = complete.map(row => row.score).filter((score): score is number => typeof score === "number" && Number.isFinite(score));
    const mean = scores.length ? `${(scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(1)}%` : "Not available";
    lines.push(`${stage}: ${complete.length}/${unique.size} completed | Mean score: ${mean}`);
  }
  lines.push("", "CSV and JSON provide question-level results for authorized users.");
  const escape = (s: string) => s.replace(/[^\x20-\x7e]/g, "?").replace(/[\\()]/g, "\\$&");
  const stream = `BT /F1 13 Tf 50 755 Td 19 TL ${lines.map((line, i) => `${i ? "T* " : ""}(${escape(line)}) Tj`).join("\n")} ET\n`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [i, object] of objects.entries()) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
