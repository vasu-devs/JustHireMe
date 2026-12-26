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
export const workdaySites = Object.fromEntries(Object.entries({
  postman:"108/careers", nvidia:"5/NVIDIAExternalCareerSite", mastercard:"1/CorporateCareers", pwc:"3/Global_Experienced_Careers",
  "pwc-campus":"3/Global_Campus_Careers", salesforce:"12/External_Career_Site", "salesforce-graduates":"12/Futureforce_NewGradRoles",
  cisco:"5/Cisco_Careers", adobe:"5/external_experienced", accenture:"103/AccentureCareers", avanade:"103/AvanadeCareers",
  barclays:"3/External_Career_Site_Barclays", db:"3/DBWebsite", statestreet:"1/Global", blackrock:"1/BlackRock_Professional",
  paypal:"1/jobs", visa:"5/Visa", autodesk:"1/Ext", broadcom:"1/External_Career", intel:"1/External", hp:"5/ExternalCareerSite",
  hpe:"5/Jobsathpe", kyndryl:"5/KyndrylProfessionalCareers", "kyndryl-graduates":"5/KyndrylEarlyCareers", fis:"5/SearchJobs", fiserv:"5/EXT",
  medtronic:"1/MedtronicCareers", abbott:"5/abbottcareers", stryker:"1/StrykerCareers", unilever:"3/Unilever_Experienced_Professionals",
  shell:"3/ShellCareers", aviva:"1/External", crowdstrike:"5/crowdstrikecareers", workday:"5/Workday", aig:"1/aig", "3m":"1/Search",
  invesco:"1/IVZ", elevancehealth:"1/carelonglobal_in", massmutual:"1/MMINDCareersite", pg:"5/1000", baxter:"1/baxter",
  troweprice:"5/TRowePriceInternational", ing:"3/ICSGBLCOR", lloyds:"3/Lloyds-of-London", capri:"1/Michael_Kors",
  sutterhealth:"1/SH", nyp:"1/nypcareers", labcorp:"1/External", ochsner:"1/Ochsner", mckesson:"3/External_Careers", target:"5/targetcareers",
}).map(([slug,site]) => {
  const [number,name] = site.split("/");
  return [slug, slug.replace(/-(?:campus|graduates)$/,"").replace("avanade","accenture") + ".wd" + number + ".myworkdayjobs.com/" + name];
}));
export const workdayPath = /^\/job\/(?:[\w.%-]+\/)?[\w.%-]+_([\w-]+)$/;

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
