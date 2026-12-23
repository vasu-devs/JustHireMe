// Exact public routes used by employers that embed Greenhouse. A job may
// repeat its numeric ID in the path and query. Both must agree.
const paths = {
  slice: "slice.careers/careers-listing?gh_jid={id}",
  observeai: "www.observe.ai/position?gh_jid={id}",
  stripe: "stripe.com/jobs/search?gh_jid={id}",
  databricks: "databricks.com/company/careers/open-positions/job?gh_jid={id}",
  mongodb: "www.mongodb.com/careers/job/?gh_jid={id}",
  okta: "www.okta.com/company/careers/job-listing/?gh_jid={id}",
  rubrik: "www.rubrik.com/company/careers/departments/job.{id}?gh_jid={id}",
  payoneer: "www.payoneer.com/careers/position/{id}/?gh_jid={id}",
  workato: "www.workato.com/careers?gh_jid={id}#open-roles",
  harnessinc: "www.harness.io/company/jobs/apply?gh_jid={id}&gh_jid={id}",
  airbnb: "careers.airbnb.com/positions/{id}?gh_jid={id}",
  coinbase: "www.coinbase.com/careers/positions/{id}?gh_jid={id}",
  datadog: "careers.datadoghq.com/detail/{id}/?gh_jid={id}",
  toast: "careers.toasttab.com/jobs?gh_jid={id}",
};
const byHost = new Map(Object.entries(paths).map(([slug,path])=>[path.split("/")[0],slug]));
export const recruiteeHosts = { bunq:"careers.bunq.com", channable:"jobs.channable.com" };

// Only verified public Workday tenants. The exact host and career site are
// shared by the search endpoint and browser destination validator.
export const workdaySites = {postman:"postman.wd108.myworkdayjobs.com/careers"};
export const workdayPath = /^\/job\/[\w.-]+\/[\w.-]+_([\w-]+)$/;

export function employerLink(url) {
  const host = /^https:\/\/([^/]+)\//.exec(url)?.[1];
  if (!host) return;
  const slug = byHost.get(host);
  if (slug) {
    const id = /\?gh_jid=(\d+)/.exec(url)?.[1];
    if (id && url === "https://" + paths[slug].replaceAll("{id}",id)) return {provider:"greenhouse",slug,id};
  }
  for (const [slug,site] of Object.entries(workdaySites)) {
    const base = "https://" + site;
    if (!url.startsWith(base)) continue;
    const match = workdayPath.exec(url.slice(base.length));
    if (match) return {provider:"workday",slug,id:match[1]};
  }
  const offer = /^https:\/\/([^/]+)\/o\/([\w-]+)$/.exec(url);
  if (offer) {
    const slug = Object.keys(recruiteeHosts).find(key=>recruiteeHosts[key]===host);
    if (slug) return {provider:"recruitee",slug,id:offer[2]};
  }
  const smart = /^https:\/\/jobs\.smartrecruiters\.com\/([\w-]+)\/(\d+)(?:-[\w-]+)?$/.exec(url);
  if (smart) return {provider:"smartrecruiters",slug:smart[1],id:smart[2]};
}
