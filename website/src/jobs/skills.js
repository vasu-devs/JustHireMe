// Shared, deterministic vocabulary for the ranking, graph and skills view.
// Other skills entered by the candidate are also matched verbatim.
export const vocabulary = [
  "React|React.js|ReactJS", "TypeScript", "JavaScript", "Next.js|NextJS", "Node.js|NodeJS", "Vue|Vue.js", "Angular",
  "HTML", "CSS", "Tailwind|Tailwind CSS", "GraphQL", "REST APIs|RESTful APIs|REST API", "WebGL", "accessibility|WCAG",
  "Python", "Django", "FastAPI", "Java", "Kotlin", "Swift", "Rust", "C++", "C#", "Go|Golang",
  "SQL", "PostgreSQL|Postgres", "MySQL", "MongoDB", "Redis", "Kafka", "Spark|Apache Spark", "Snowflake",
  "data pipelines", "ETL", "data modeling|data modelling", "data visualization|data visualisation", "Excel", "Tableau", "Power BI", "Looker",
  "AWS|Amazon Web Services", "GCP|Google Cloud", "Azure", "Kubernetes|K8s", "Docker", "Terraform", "Linux",
  "distributed systems", "observability", "CI/CD", "incident response", "security architecture", "penetration testing",
  "machine learning", "PyTorch", "TensorFlow", "deep learning", "LLMs|large language models|LLM", "computer vision",
  "NLP|natural language processing", "fine-tuning|fine tuning", "embeddings", "retrieval augmented generation|RAG",
  "Figma", "prototyping|prototypes|prototype", "design systems|design system", "interaction design",
  "user research|UX research", "user interviews|customer interviews", "usability testing", "product design", "visual design",
  "typography", "motion design", "illustration", "branding", "copywriting", "video editing", "technical writing",
  "A/B testing|A/B tests", "product analytics", "market research", "roadmaps|roadmap", "product strategy",
  "project management", "stakeholder management", "customer success", "customer support", "account management",
  "business development", "sales operations", "enterprise sales", "lead generation", "pipeline management",
  "Salesforce", "HubSpot", "CRM", "partnerships", "demand generation", "SEO|search engine optimization",
  "email marketing", "content marketing", "performance marketing", "growth marketing", "paid search",
  "Google Analytics", "Google Ads", "campaign management", "financial modeling|financial modelling", "forecasting",
  "accounting", "contract negotiation", "employment law", "data privacy", "procurement", "recruiting|recruitment",
  "training", "curriculum development", "supply chain", "inventory management", "logistics", "clinical research",
  // Work that isn't done at a desk, and the certificates it needs.
  "nursing license|RN license|RN licensure|registered nurse|registered nurses", "patient care|direct patient care", "electronic health records|electronic medical records|EHR|EMR", "HIPAA", "BLS certification|BLS|Basic Life Support",
  "CPR certification|CPR", "phlebotomy|venipuncture", "telehealth|telemedicine|teletherapy", "behavioral health|behavioural health", "cognitive behavioral therapy|cognitive behavioural therapy|CBT", "social work license|LCSW|LICSW|LMSW", "LMFT", "case management",
  "customer service", "food safety|food hygiene|HACCP|ServSafe", "food preparation|food prep", "cash handling", "visual merchandising", "retail experience|retail sales|retail management|retail environment", "hospitality", "event planning|event management|event coordination", "housekeeping",
  "classroom management", "teaching certification|teaching certificate|teaching license|teaching credential|teacher certification|teaching licence", "special education", "lesson planning|lesson plans",
  "driving licence|driver's license|driver’s license|drivers license|driving license|driver's licence|driver’s licence", "forklift", "welding", "soldering", "CNC machining|CNC|machining", "engineering drawings|technical drawings|blueprint reading|blueprints", "GD&T|geometric dimensioning and tolerancing",
  "HVAC", "electrical systems", "hand tools|power tools", "preventive maintenance|preventative maintenance", "health and safety|workplace safety|OSHA", "warehouse experience|warehouse operations|warehouse management|warehousing|warehouse environment",
  "CAD software|CAD tools|CAD modeling|CAD models|3D CAD|CAD packages|CAD design|CAD systems", "SolidWorks", "AutoCAD", "Revit", "BIM", "CATIA", "finite element analysis|FEA", "MATLAB", "firmware", "embedded systems|embedded software", "FPGA|FPGAs", "PCB design|PCB layout|PCBs", "control systems", "robotics",
  "GMP|cGMP|good manufacturing practice|good manufacturing practices", "quality assurance", "quality control", "root cause analysis|root-cause analysis", "Six Sigma", "process improvement|continuous improvement",
  // The office.
  "Agile|Scrum", "Jira", "change management", "program management|programme management", "product management", "vendor management", "risk management", "regulatory compliance", "AML|anti-money laundering", "KYC", "fraud prevention|fraud detection",
  "auditing|internal audit|external audit|audit experience", "SOX|Sarbanes-Oxley", "GAAP", "IFRS", "financial reporting", "FP&A|financial planning and analysis|financial planning & analysis", "budgeting|budget management", "payroll", "accounts payable", "accounts receivable", "account reconciliations|account reconciliation|bank reconciliations|bank reconciliation|balance sheet reconciliations|balance sheet reconciliation|reconciliations",
  "CPA", "tax compliance|corporate tax|tax reporting|tax returns|tax accounting", "treasury", "underwriting", "investment banking", "private equity", "due diligence",
  "law degree|J.D.|Juris Doctor", "bar admission|admitted to practice|state bar|bar membership", "litigation", "intellectual property", "commercial contracts|contract drafting|drafting contracts|contract review",
  "employee relations", "HRIS", "Workday", "applicant tracking systems|applicant tracking system|ATS", "candidate sourcing|sourcing candidates|sourcing strategies", "people management|managing people|team management|managing teams",
  "Microsoft Office|MS Office|Microsoft 365|Office 365", "PowerPoint", "Google Workspace|G Suite", "Google Sheets", "data entry", "calendar management", "SAP", "NetSuite", "ServiceNow", "Zendesk",
  "prospecting|cold calling|cold calls|cold outreach", "negotiation|negotiating", "consultative selling|solution selling|value selling|value-based selling|MEDDPICC|MEDDIC|MEDDICC", "SaaS sales|selling SaaS|SaaS selling", "channel sales|channel partners", "sales quotas|sales quota|quota-carrying|quota attainment|carrying a quota",
  "pre-sales|presales|sales engineering|solutions engineering", "go-to-market strategy|go-to-market|GTM strategy", "renewals", "pricing strategy",
  "product marketing", "field marketing", "brand marketing|brand strategy", "social media", "influencer marketing", "public relations|media relations", "Marketo", "Photoshop", "Adobe Illustrator", "Adobe Creative Suite|Adobe Creative Cloud|Creative Cloud|Creative Suite", "After Effects", "Premiere Pro", "Canva", "3D modeling|3D modelling", "localization|localisation",
  "fundraising", "public policy", "government relations|government affairs|public affairs", "strategic sourcing",
  // More of software, data and security.
  ".NET|ASP.NET|.NET Core", "Ruby on Rails|Rails", "Ruby", "PHP", "Scala", "Android", "iOS", "React Native", "microservices|microservice", "gRPC", "test automation|automated testing|automated tests", "Selenium", "Playwright", "Elasticsearch",
  "Ansible", "Jenkins", "GitHub Actions", "Prometheus", "Grafana", "Datadog", "Splunk", "SIEM", "threat modeling|threat modelling", "threat detection|detection engineering|threat hunting", "vulnerability management", "identity and access management|IAM", "network security", "cloud security", "application security|AppSec",
  "SOC 2", "ISO 27001", "NIST", "FedRAMP", "GDPR", "network protocols|TCP/IP|BGP", "Active Directory", "IT support|help desk|helpdesk|service desk|desktop support", "technical support", "Bash|shell scripting", "PowerShell",
  "MLOps", "reinforcement learning", "recommender systems|recommendation systems", "AI agents|agentic systems|agentic workflows|AI agent", "prompt engineering", "GPUs|GPU|CUDA", "dbt", "Airflow", "Databricks", "BigQuery", "Redshift", "data warehousing|data warehouse|data warehouses", "data analysis|data analytics",
  "statistics|statistical analysis|statistical modeling|statistical modelling|statistical methods", "causal inference", "geospatial data|geospatial|GIS", "data centers|data centres|data center|data centre",
].map(entry => entry.split("|"));

// Nobody uses the first without the second. This only clears a requirement; it
// never adds a skill to the profile or a document.
const includes = { TypeScript:["JavaScript"], "Next.js":["React", "JavaScript", "HTML", "CSS"], React:["JavaScript", "HTML", "CSS"], Vue:["JavaScript", "HTML", "CSS"], Angular:["JavaScript", "HTML", "CSS"], "Node.js":["JavaScript"],
  Django:["Python"], FastAPI:["Python", "REST APIs"], PostgreSQL:["SQL"], MySQL:["SQL"], Snowflake:["SQL"], Tailwind:["CSS"],
  PyTorch:["machine learning"], TensorFlow:["machine learning"], "deep learning":["machine learning"], "retrieval augmented generation":["LLMs"], "usability testing":["user research"],
  ".NET":["C#"], "Ruby on Rails":["Ruby"], "React Native":["React", "JavaScript"], "reinforcement learning":["machine learning"], MLOps:["machine learning"], SolidWorks:["CAD software"], AutoCAD:["CAD software"], CATIA:["CAD software"], Revit:["CAD software"],
  Photoshop:["Adobe Creative Suite"], "Premiere Pro":["Adobe Creative Suite", "video editing"], "After Effects":["Adobe Creative Suite", "motion design"], BigQuery:["SQL"], Redshift:["SQL"], "SaaS sales":["prospecting"], litigation:["law degree"], PowerPoint:["Microsoft Office"] };
export const implied = skills => new Set([...skills].flatMap(name => Object.hasOwn(includes, standard(name)) ? includes[standard(name)] : []));
// "Postgres" is "PostgreSQL" here, however someone writes it.
export const spellings = new Map(vocabulary.flatMap(terms => terms.map(term => [term.toLowerCase(), terms[0]])));
export const standard = name => spellings.get(name.toLowerCase()) || name;
