// Parts of the page that are only fetched once they are needed. A file that a patchy line drops is asked for
// a second time before anyone hears about it. The import() stays with the caller, where the build looks for it.
export const twice = load => load().catch(async () => {
  await new Promise(done => setTimeout(done, 600));
  return load();
});
