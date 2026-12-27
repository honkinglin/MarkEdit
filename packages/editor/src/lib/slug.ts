/** GitHub's heading anchor: lower case, punctuation removed, each space a hyphen. */
export function githubSlug(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}
