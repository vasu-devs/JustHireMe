// Match whole terms, including punctuation in skills such as C++ and Node.js.
export function mentions(text, term) {
  if (!term) return false;
  const literal = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(^|[^\\p{L}\\p{N}])" + literal + "($|[^\\p{L}\\p{N}])", "iu").test(text);
}
