// Synthetic search intents. The scorer never sees the evaluation patterns.
// A title check is a diagnostic, not a judgement that someone is qualified.
export const scenarios = [
  ["Data Analyst", "Bangalore", "", "2", "SQL, Tableau, Python, Excel", "Built SQL and Tableau dashboards for product KPIs. Used Python to forecast revenue in Excel.", /(?:^|\b)(?:data|product|business|reporting|finance|growth|marketing) analyst|analytics (engineer|analyst)|analyst.*(?:data|analytics)/i],
  ["Frontend Developer", "India", "", "2", "React, CSS, JavaScript, TypeScript", "Built accessible dashboards using React, TypeScript, JavaScript and CSS.", /(?:engineer|developer).*(?:front.end|frontend|full.stack|web|ui\b|react)|(?:front.end|frontend|full.stack|web|ui\b|react).*(?:engineer|developer)/i],
  ["Product Designer", "United States", "", "4", "Figma, prototyping, user research, design systems", "Ran user research and prototyping workshops. Built a design system in Figma.", /(?:product|ux|interaction|ui)[ /-]+design|designer.*product/i],
  ["Recruiting Intern", "India", "", "0", "recruiting, Excel", "Helped the careers office with campus recruiting and scheduling in Excel.", /recruit|talent acquisition|human resources|\bhr\b/i],
  ["Account Executive", "US", "Remote", "6", "Salesforce, enterprise sales, CRM, contract negotiation", "Closed enterprise sales deals, built a Salesforce CRM playbook and led contract negotiation.", /account executive|sales (?:director|executive|manager)|enterprise sales/i],
  ["Backend Software Engineer", "India", "", "4", "Java, PostgreSQL, Kafka, Kubernetes, AWS", "Built REST APIs and distributed systems with Java, PostgreSQL and Kafka. Deployed on Kubernetes and AWS.", /(?:backend|back.end|software|platform|full.stack).*(?:engineer|developer)|engineer.*back.?end|\bsde\b/i],
  ["Senior Product Manager", "Bengaluru", "", "7", "user research, roadmaps, product analytics, product strategy", "Owned product strategy and roadmaps. Ran user research and product analytics for payments.", /product (?:manager|management|lead)|manager.*product/i],
  ["Content Marketing", "India", "", "3", "copywriting, SEO, content marketing, Google Analytics", "Managed content marketing, SEO and copywriting, measured with Google Analytics.", /content|copywrit|seo|growth marketing/i],
].map(([goal,region,workplace,years,skills,experience,field])=>({profile:{goal,region,workplace,years,skills,experience},field}));

// A separate group for checking how changes carry over to other occupations.
export const additional = [
 ["Security Engineer","United States","5","SIEM, incident response, Python, AWS","Investigated suspicious login activity. Automated incident response in Python.",/security|threat|detection|incident response|cyber|identity|vulnerability|infosec/i],
 ["Product Marketing Manager","United States","5","product marketing, positioning, market research, sales enablement","Launched a B2B product. Developed competitive positioning and sales training.",/product marketing|product marketer|go.to.market marketing|solutions marketing/i],
 ["Data Engineer","India","4","Python, SQL, Spark, ETL, Airflow","Built batch pipelines with Airflow and Spark. Managed warehouse ingestion using Python.",/data engin|analytics engineer|etl|data platform|data infrastructure|big data/i],
 ["Customer Success Manager","United States","4","customer success, onboarding, Salesforce, account management","Managed customer onboarding in Salesforce. Increased customer retention.",/customer success|client success|customer onboarding|merchant success|partner success/i],
 ["Financial Analyst","United States","3","financial modeling, Excel, budgeting, forecasting","Built financial forecasts in Excel. Prepared monthly variance reports.",/financ.*analyst|FP&A|strategic finance|analyst.*financ|financial planning/i],
 ["QA Engineer","India","3","Selenium, Java, test automation, Playwright","Built automated tests in Java using Selenium. Verified regression fixes.",/SDET|quality|QA|test|automation engineer/i],
 ["Technical Writer","United States","4","technical writing, Git, Markdown, APIs","Wrote API documentation and developer tutorials. Published release notes.",/technical writ|documentation|technical author|technical editor/i],
 ["Machine Learning Engineer","India","4","PyTorch, Python, machine learning, MLflow","Trained classification models with PyTorch. Deployed inference pipelines.",/machine learning|\bML\b|MLOps|applied scientist|AI engineer|data scientist/i],
].map(([goal,region,years,skills,experience,field])=>({profile:{goal,region,years,skills,experience},field}));
