import { workdaySites } from "../src/jobs/employerLinks.js";
// These employers publish hundreds of roles a month. Keep their last month, so
// that no single one fills the board. Everyone else's stay for two (see catalog.js).
const busy = 30, busiest = new Set((
    "BoschGroup DrReddysLaboratoriesLimited AECOM2 NielsenIQ Eurofins SopraSteria1 EgisGroup SyngentaGroup Experian Sutherland " +
    "TurnerTownsend SikaAG Ubisoft2 IQEQ Cielo2 AccorHotel NorthwesternMedicine Equinox KIPP Entain lucidmotors " +
    "openai snowflake anthropic elastic roblox rocketlab nebius scaleai reddit pinterest gopuff weloglobal spotify wpp charliehealth " +
    "sierra epicgames scopely ogilvy riotgames grafanalabs Primark SWIGGY Ramboll3 airwallex hellofresh formlabs robinhood brex paytmpayments purestorage doordashusa okx").split(" "));
// SmartRecruiters lists one country at a time. India unless named here.
const countries = { AccorHotel:["in","gb"], AECOM2:["in","gb"], Experian:["in","gb"], Wise:["in","gb"], Entain:["gb","in"], Primark:["gb","in"],
  NorthwesternMedicine:["us"], Equinox:["us"], KIPP:["us"],
  sutterhealth:["us"], nyp:["us"], labcorp:["us"], ochsner:["us"], mckesson:["us"], target:["us","in"], postman:null };
// Employers whose every job is in one country, and who only name the town.
const homes = { tcs:"United Kingdom", autotrader:"United Kingdom" };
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
    buffer:"Buffer", gladia:"Gladia", close:"Close", andela:"Andela", ramp:"Ramp",
    airwallex:"Airwallex", "hims-and-hers":"Hims & Hers", plaid:"Plaid", commure:"Commure", headway:"Headway", abridge:"Abridge",
    rula:"Rula", ambiencehealthcare:"Ambience Healthcare", "function-health":"Function Health", ashby:"Ashby",
    lyzr:"Lyzr", atlys:"Atlys", smallest:"Smallest AI",
    openai:"OpenAI", sierra:"Sierra", snowflake:"Snowflake", cerebras:"Cerebras", trainline:"Trainline", lemonade:"Lemonade",
    instructure:"Instructure", benchling:"Benchling", persona:"Persona", doctolib:"Doctolib", quantexa:"Quantexa", backmarket:"Back Market",
    preply:"Preply", socure:"Socure", formenergy:"Form Energy", "grow-therapy":"Grow Therapy", bravehealth:"Brave Health", sondermind:"SonderMind",
    "hinge-health":"Hinge Health", oyster:"Oyster", paddle:"Paddle", supercell:"Supercell", sardine:"Sardine",
    virtahealth:"Virta Health", nash:"Nash", amplify:"Amplify", babbel:"Babbel", classdojo:"ClassDojo", industrious:"Industrious",
    lemfi:"LemFi", "thought-machine":"Thought Machine", snyk:"Snyk", poshmark:"Poshmark", owkin:"Owkin" },
  greenhouse: { purestorage:"Everpure", graphcore:"Graphcore", sigmoid:"Sigmoid", okx:"OKX", taketwo:"Take-Two", autotrader:"Auto Trader",
    tcs:"Thornbury Community Services", acumen:"Acumen", oneacrefund:"One Acre Fund", axios:"Axios", jumia:"Jumia", doordashusa:"DoorDash",
    twistbioscience:"Twist Bioscience", chargepoint:"ChargePoint", seatgeek:"SeatGeek", coalition:"Coalition",
    enterpret: "Enterpret", gitlab: "GitLab", discord: "Discord", figma: "Figma",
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
    cloudflare:"Cloudflare", coinbase:"Coinbase", datadog:"Datadog", toast:"Toast",
    // Health, science and care
    onemedical:"One Medical", natera:"Natera", oscar:"Oscar Health", oura:"Oura", zocdoc:"Zocdoc", flatironhealth:"Flatiron Health",
    talkspace:"Talkspace", recursionpharmaceuticals:"Recursion", mavenclinic:"Maven Clinic", omadahealth:"Omada Health",
    komodohealth:"Komodo Health", swordhealth:"Sword Health", honor:"Honor", parsleyhealth:"Parsley Health", modernhealth:"Modern Health",
    // Food, retail, travel and transport
    hellofresh:"HelloFresh", sweetgreen:"Sweetgreen", peloton:"Peloton", instacart:"Instacart", faire:"Faire", lyft:"Lyft", stitchfix:"Stitch Fix",
    everlane:"Everlane", glossier:"Glossier", agoda:"Agoda", zenoti:"Zenoti", fourkites:"FourKites", project44:"project44",
    // Making things
    lucidmotors:"Lucid Motors", formlabs:"Formlabs", relativity:"Relativity Space", waymo:"Waymo", nuro:"Nuro", samsara:"Samsara",
    // Money
    robinhood:"Robinhood", brex:"Brex", affirm:"Affirm", sofi:"SoFi", adyen:"Adyen", monzo:"Monzo", carta:"Carta", tide:"Tide", n26:"N26",
    gocardless:"GoCardless", drweng:"DRW", imc:"IMC", janestreet:"Jane Street", jumptrading:"Jump Trading", betterment:"Betterment", stashinvest:"Stash",
    // Learning, the public good, and other software
    duolingo:"Duolingo", wikimedia:"Wikimedia Foundation", khanacademy:"Khan Academy", newsela:"Newsela", "2u":"2U",
    anthropic:"Anthropic", asana:"Asana", assemblyai:"AssemblyAI", attentive:"Attentive", billcom:"BILL", bird:"Bird", careem:"Careem", cargurus:"CarGurus",
    celonis:"Celonis", chainguard:"Chainguard", charliehealth:"Charlie Health", checkr:"Checkr", cloverhealth:"Clover Health", complyadvantage:"ComplyAdvantage",
    d2l:"D2L", devrev:"DevRev", dropbox:"Dropbox", elastic:"Elastic", epicgames:"Epic Games", feedzai:"Feedzai",
    grafanalabs:"Grafana Labs", gusto:"Gusto", gymshark:"Gymshark", hackerrank:"HackerRank", inmobi:"InMobi", glance:"Glance",
    justworks:"Justworks", mercury:"Mercury", mozilla:"Mozilla", nebius:"Nebius", ogilvy:"Ogilvy", pinterest:"Pinterest", planetlabs:"Planet Labs",
    reddit:"Reddit", redwoodmaterials:"Redwood Materials", reformation:"Reformation", riotgames:"Riot Games", roblox:"Roblox", rocketlab:"Rocket Lab",
    scaleai:"Scale AI", scopely:"Scopely", squarespace:"Squarespace", togetherai:"Together AI", tripadvisor:"Tripadvisor",
    twitch:"Twitch", twochairs:"Two Chairs", uberfreight:"Uber Freight", upstart:"Upstart", vercel:"Vercel", wpp:"WPP", ziprecruiter:"ZipRecruiter",
    zuora:"Zuora", shipmonk:"ShipMonk", isomorphiclabs:"Isomorphic Labs", cloudbeds:"Cloudbeds", instawork:"Instawork",
    cloudsek:"CloudSEK", generalassembly:"General Assembly", yipitdatajobs:"YipitData", givedirectly:"GiveDirectly", aclu:"ACLU",
    guidepointsecurity:"GuidePoint Security", highradius:"HighRadius", turing:"Turing", truecaller:"Truecaller", druva:"Druva" },
  lever: { dozee:"Dozee", zopa:"Zopa", loadsmart:"Loadsmart", merklescience: "Merkle Science", wealthfront: "Wealthfront", paytm: "Paytm",
    hevodata: "Hevo Data", porter: "Porter", netomi: "Netomi", zeta: "Zeta", mindtickle: "Mindtickle",
    portcast: "Portcast", drivetrain: "Drivetrain", mactores: "Mactores",
    meesho:"Meesho", cred:"CRED", saviynt:"Saviynt", neuron7:"Neuron7", doxel:"Doxel",
    paytmpayments:"Paytm Payments", veeva:"Veeva", zoox:"Zoox", lyrahealth:"Lyra Health", aledade:"Aledade", nium:"Nium", palantir:"Palantir",
    spotify:"Spotify", gopuff:"Gopuff", lalamove:"Lalamove", ninjavan:"Ninja Van", includedhealth:"Included Health",
    superside:"Superside", weloglobal:"Welo Global", angellist:"AngelList", kogan:"Kogan", toptal:"Toptal", workwave:"WorkWave", matchgroup:"Match Group", ro:"Ro", houzz:"Houzz", rover:"Rover", fampay:"FamPay" },
  workday: {postman:"Postman"},
  recruitee: { bunq:"bunq", channable:"Channable" },
  smartrecruiters: { BoschGroup:"Bosch Group", DrReddysLaboratoriesLimited:"Dr. Reddy's Laboratories",
    AECOM2:"AECOM", NielsenIQ:"NielsenIQ", Eurofins:"Eurofins", SopraSteria1:"Sopra Steria", EgisGroup:"Egis Group",
    SyngentaGroup:"Syngenta Group", Experian:"Experian", Sutherland:"Sutherland", TurnerTownsend:"Turner & Townsend", SikaAG:"Sika",
    Ubisoft2:"Ubisoft", IQEQ:"IQ-EQ", Cielo2:"Cielo", Freshworks:"Freshworks", Wise:"Wise", Endava:"Endava", WesternDigital:"Western Digital",
    AccorHotel:"Accor", NorthwesternMedicine:"Northwestern Medicine", KIPP:"KIPP", Equinox:"Equinox", Entain:"Entain", Primark:"Primark",
    SWIGGY:"Swiggy", Ramboll3:"Ramboll", AbbVie:"AbbVie", Intuitive:"Intuitive", Nagarro1:"Nagarro", SGS:"SGS", AveryDennison:"Avery Dennison" },
};

// A source has no configurable host, scheme, path or query. Only the offline
// registry checker and this compiled allowlist construct source descriptors.
export function sourceFor(provider, slug, company) {
  if (!/^[a-z0-9][a-z0-9_-]{0,70}$/i.test(slug)) throw Error("Invalid employer identifier");
  if (provider === "workday") {
    if (!Object.hasOwn(workdaySites,slug)) throw Error("Unverified Workday site");
    const [host,site] = workdaySites[slug].split("/");
    const listed = countries[slug] === undefined ? ["in","uk"] : countries[slug];
    return {provider,slug,company,url:"https://" + host + "/wday/cxs/" + host.split(".")[0] + "/" + site, ...(listed ? { windowDays:busy, countries:listed } : {})};
  }
  const url = {
    ashby: "https://api.ashbyhq.com/posting-api/job-board/" + slug + "?includeCompensation=true",
    greenhouse: "https://boards-api.greenhouse.io/v1/boards/" + slug + "/jobs?content=true&pay_transparency=true",
    lever: "https://api.lever.co/v0/postings/" + slug + "?mode=json",
    recruitee: "https://" + slug + ".recruitee.com/api/offers/",
    smartrecruiters: "https://api.smartrecruiters.com/v1/companies/" + slug + "/postings",
  }[provider];
  if (typeof url !== "string") throw Error("Unsupported provider");
  return { provider, slug, company, url, ...(busiest.has(slug) ? { windowDays:busy } : {}), ...(homes[slug] ? { home:homes[slug] } : {}),
    ...(provider === "smartrecruiters" ? { countries:countries[slug] || ["in"] } : {}) };
}

export const sources = Object.entries(boards).flatMap(([provider, employers]) =>
  Object.entries(employers).map(([slug, company]) => sourceFor(provider, slug, company)));
