/** List markers (nested ones may share a line), quotes, and indentation, then the box. */
const TASK = /^((?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t])*)\[([ \txX])\](?=\s|$)/;

/**
 * The position of the box in the task that starts on `line` (from 1), as offsets
 * in the text; null if there is none or it is not in the state `checked`.
 */
export function findTask(markdown: string, line: number, checked: boolean) {
  const lines = markdown.split('\n', line + 1);
  let offset = 0;
  for (let index = 0; index < line - 1; index += 1) offset += (lines[index] ?? '').length + 1;
  // The text of an item may start on the line after its marker.
  for (let index = line - 1; index <= line && index < lines.length; index += 1) {
    const match = TASK.exec(lines[index]);
    if (match) return /x/i.test(match[2]) === checked ? offset + match[1].length + 1 : null;
    if (!/^[ \t>]*(?:[-*+]|\d{1,9}[.)])\s*$/.test(lines[index])) return null;
    offset += lines[index].length + 1;
  }
  return null;
}
