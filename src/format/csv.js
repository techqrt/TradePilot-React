// CSV files made in the browser (no server export exists). A cell that starts like a spreadsheet formula (= + - @, tab, carriage return)
// gets a leading quote mark, so opening the file never runs one; every cell is quoted; lines end with CRLF.
const formulaSafe = (text) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);
export const csvCell = (value) => `"${formulaSafe(String(value ?? '')).replaceAll('"', '""')}"`;
export const toCsv = (head, rows) => [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');

// Saves the text as a UTF-8 file (with a byte-order mark, so Excel reads accents correctly).
export function downloadCsv(name, text) {
  const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
