/** A portable read-only snapshot of the authoritative memory export. */
export function formatMemoryMarkdown(records: readonly unknown[]): string {
  const lines = ['# AYAT Memory', ''];
  for (const [index, record] of records.entries()) {
    if (!record || typeof record !== 'object') continue;
    lines.push(`## Memory ${index + 1}`, '');
    for (const field of ['id', 'category', 'projectId', 'timestamp', 'provenance', 'summary']) {
      const value = (record as Record<string, unknown>)[field];
      if (typeof value !== 'string' || !value) continue;
      // Indented blocks keep stored HTML, links, and Markdown as literal text.
      const [first = '', ...rest] = value.split(/\r\n|\r|\n/);
      lines.push(`    ${field}: ${first}`, ...rest.map((line) => `    ${line}`));
    }
    lines.push('');
  }
  if (lines.length === 2) lines.push('No memory records.', '');
  return lines.join('\n') + '\n';
}
