// Files the CLI imports as text (`with { type: 'text' }`), so it never reads a path beside its sources.
declare module '*.css' {
  const text: string;
  export default text;
}
declare module '*.md' {
  const text: string;
  export default text;
}
declare module '*.html' {
  const text: string;
  export default text;
}
