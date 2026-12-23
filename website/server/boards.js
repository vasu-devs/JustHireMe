import { workdaySites } from "../src/jobs/employerLinks.js";
// These employers publish enough roles to warrant a separate weekly window.
// Still enumerate every India page. Never truncate the first N results.
const weeklyIndia = {
  BoschGroup:"Bosch Group", DrReddysLaboratoriesLimited:"Dr. Reddy's Laboratories",
  AECOM2:"AECOM", NielsenIQ:"NielsenIQ", Eurofins:"Eurofins", SopraSteria1:"Sopra Steria",
  EgisGroup:"Egis Group", SyngentaGroup:"Syngenta Group", Experian:"Experian", Sutherland:"Sutherland",
  TurnerTownsend:"Turner & Townsend", SikaAG:"Sika", Ubisoft2:"Ubisoft", IQEQ:"IQ-EQ", Cielo2:"Cielo",
};
// Public postings only. A submission cannot add a target to this list.
const boards = {
  ashby: { ema: "Ema", composio: "Composio", sarvam: "Sarvam", almabase: "Almabase", josys: "Josys",
    perplexity: "Perplexity", outmarket: "Outmarket", linear: "Linear", railway: "Railway", clerk: "Clerk",
    modal: "Modal", supabase: "Supabase", elevenlabs: "ElevenLabs", altimate: "Altimate AI",
    notion:"Notion", cohere:"Cohere", langchain:"LangChain", deepgram:"Deepgram", baseten:"Baseten",
    suno:"Suno", docker:"Docker", temporal:"Temporal", sentry:"Sentry", render:"Render", vapi:"Vapi",
    livekit:"LiveKit", hex:"Hex", braintrust:"Braintrust", runpod:"Runpod", anyscale:"Anyscale",
    e2b:"E2B", zapier:"Zapier", percona:"Percona", pinecone:"Pinecone", weaviate:"Weaviate",
    posthog:"PostHog", replit:"Replit", n8n:"n8n", cyberhaven:"Cyberhaven", netgear:"NETGEAR",
    aiprise:"AiPrise", mergemoney:"Merge Money", surveymonkey:"SurveyMonkey", atlan:"Atlan",
    cointracker:"CoinTracker", cribl:"Cribl", headout:"Headout", decagon:"Decagon", firecrawl:"Firecrawl",
    buffer:"Buffer", gladia:"Gladia", close:"Close", andela:"Andela", ramp:"Ramp" },
  greenhouse: { enterpret: "Enterpret", nirmata: "Nirmata", gitlab: "GitLab", discord: "Discord", figma: "Figma",
    airtable: "Airtable", twilio: "Twilio", groww: "Groww",
    glance: "Glance", inmobi: "InMobi", devrev: "DevRev", slice: "Slice", hackerrank: "HackerRank",
    appfire: "Appfire", observeai: "Observe.AI", sumologic: "Sumo Logic", cloudsek: "CloudSEK", jumio: "Jumio",
    instawork: "Instawork", mfsgtechnologiesindia: "MFS", yipitdatajobs: "YipitData", doordashindia: "DoorDash India",
    razorpaysoftwareprivatelimited:"Razorpay", canonical:"Canonical", gusto:"Gusto", vercel:"Vercel", chainguard:"Chainguard", grafanalabs:"Grafana Labs",
    deliveroo:"Deliveroo", zscaler:"Zscaler", newrelic:"New Relic", nasdaq:"Nasdaq", testlio:"Testlio",
    openfx:"OpenFX", opentable:"OpenTable", flexport:"Flexport", earnin:"EarnIn", chime:"Chime",
    "quince-careers":"Quince", emergentlabsinc:"Emergent Labs", netlify:"Netlify",
    mongodb:"MongoDB", stripe:"Stripe", databricks:"Databricks", okta:"Okta", rubrik:"Rubrik",
    payoneer:"Payoneer", harnessinc:"Harness", workato:"Workato", airbnb:"Airbnb",
    cloudflare:"Cloudflare", coinbase:"Coinbase", datadog:"Datadog", toast:"Toast" },
  lever: { merklescience: "Merkle Science", wealthfront: "Wealthfront", paytm: "Paytm",
    hevodata: "Hevo Data", porter: "Porter", netomi: "Netomi", zeta: "Zeta", mindtickle: "Mindtickle",
    portcast: "Portcast", drivetrain: "Drivetrain", mactores: "Mactores",
    meesho:"Meesho", cred:"CRED", saviynt:"Saviynt", neuron7:"Neuron7", doxel:"Doxel" },
  workday: {postman:"Postman"},
  recruitee: { bunq:"bunq", channable:"Channable" },
  smartrecruiters: { ...weeklyIndia, Freshworks:"Freshworks", Wise:"Wise", Endava:"Endava", WesternDigital:"Western Digital" },
};

// A source has no configurable host, scheme, path or query. Only the offline
// registry checker and this compiled allowlist construct source descriptors.
export function sourceFor(provider, slug, company) {
  if (!/^[a-z0-9][a-z0-9_-]{0,70}$/i.test(slug)) throw Error("Invalid employer identifier");
  if (provider === "workday") {
    if (!Object.hasOwn(workdaySites,slug)) throw Error("Unverified Workday site");
    const [host,site] = workdaySites[slug].split("/");
    return {provider,slug,company,url:"https://" + host + "/wday/cxs/" + slug + "/" + site};
  }
  const url = {
    ashby: "https://api.ashbyhq.com/posting-api/job-board/" + slug + "?includeCompensation=true",
    greenhouse: "https://boards-api.greenhouse.io/v1/boards/" + slug + "/jobs?content=true",
    lever: "https://api.lever.co/v0/postings/" + slug + "?mode=json",
    recruitee: "https://" + slug + ".recruitee.com/api/offers/",
    smartrecruiters: "https://api.smartrecruiters.com/v1/companies/" + slug + "/postings",
  }[provider];
  if (typeof url !== "string") throw Error("Unsupported provider");
  const weekly = provider === "smartrecruiters" && Object.hasOwn(weeklyIndia,slug);
  return { provider, slug, company, url, ...(weekly ? { windowDays:7 } : {}) };
}

export const sources = Object.entries(boards).flatMap(([provider, employers]) =>
  Object.entries(employers).map(([slug, company]) => sourceFor(provider, slug, company)));
