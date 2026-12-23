// The suffix is the public provider ID. Never include candidate or tracking data.
export function jobSlug(job) {
  const words = (job.company+"-"+job.title).normalize("NFKD").toLowerCase()
    .replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").slice(0,82).replace(/^-|-$/g,"");
  const bytes = new TextEncoder().encode(job.id);
  const token = btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
  return (words || "job")+"--"+token;
}
export const jobPath = job => "/openings/"+jobSlug(job);
