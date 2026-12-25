// The names one job goes by. Each line is one kind of work: the names employers use, then after "=" the short forms people type.
// Where a line has ">", only what stands before it leads to the rest, and it comes first: a chartered accountant looks at Accountant, not the other way round.
// After "@" are the countries where people say it that way. Elsewhere the translated names come second.
// A short form ending in "!" also means something else (CA is a state, PA a state and a practice). It counts when it is all
// someone typed, and only the names are looked for.
const lines = `
software engineer, software developer, software development engineer, software programmer, software engineering, applications developer, application developer, member of technical staff = sde, swe, sse
developer, programmer, coder > software engineer, software developer, frontend engineer, backend engineer, fullstack engineer, web developer, app developer, mobile engineer, ios engineer, android engineer
designer > product designer, ux designer, ui designer, graphic designer, visual designer, brand designer, interaction designer
frontend engineer, frontend developer, frontend web developer, ui engineer, ui developer, web developer, web engineer = fe!
backend engineer, backend developer, server side engineer = be!
fullstack engineer, fullstack developer
web developer, web engineer, frontend engineer, frontend developer, fullstack developer, fullstack engineer, website developer
mobile developer, mobile engineer, app developer, android developer, android engineer, ios developer, ios engineer, flutter developer, react native developer
quality assurance, qa engineer, qa analyst, qa tester, test engineer, test analyst, test automation, software tester, manual tester, sdet, engineer in test, automation tester > quality analyst, quality engineer, tester = qa, sdet, qe
devops, devops engineer, site reliability, site reliability engineer, platform engineer, cloud engineer, infrastructure engineer = sre
machine learning engineer, machine learning, ml engineer, ai engineer, ai/ml engineer, applied scientist = ml, mle
artificial intelligence > ai engineer, machine learning, generative ai, llm = ai
data analyst, data analytics, analytics analyst, business intelligence analyst, bi analyst, reporting analyst, insights analyst, mis executive = da!
data scientist, data science, applied scientist = ds!
data engineer, data engineering, analytics engineer, etl developer, data platform engineer = de!
business intelligence, bi developer, bi analyst, bi engineer = bi
business analyst, business systems analyst, functional analyst = ba
product manager, product management, product owner, product lead
project manager, project management, project coordinator, project lead
program manager, programme manager, program management
product manager, project manager, program manager = pm
technical program manager, technical project manager = tpm
engineering manager, software engineering manager, head of engineering = em!
scrum master, agile coach, agile delivery
solutions architect, solution architect > solutions engineer, cloud architect
system administrator, systems administrator, system admin, sysadmin, systems engineer, it administrator, linux administrator
it support, it support specialist, it support engineer, it technician, help desk, helpdesk, service desk, desktop support, technical support, it helpdesk, it service desk
network engineer, network administrator, network operations
cyber security, cybersecurity, information security, security engineer, security analyst, security operations, infosec, soc analyst
database administrator, database engineer, dba = dba
embedded engineer, firmware engineer, embedded software engineer, embedded systems engineer
game developer, game programmer, gameplay engineer, unity developer
product designer, ux designer, ui designer, ux/ui designer, ui/ux designer, user experience designer, ux researcher, interaction designer, experience designer = ui/ux, ux/ui, ux, ui, uiux, uxui
ux researcher, user researcher, user experience researcher, design researcher
graphic designer, graphic design, visual designer, brand designer, creative designer, production designer, graphics designer
video editor, video producer, video production, motion designer, motion graphics, film editor
interior designer, interior design, interior architect
content writer, copywriter, copy writer, content specialist, content creator, content strategist, content editor, technical writer, writer
technical writer, documentation specialist, technical author, documentation writer
editor, copy editor, content editor, managing editor
journalist, reporter, news editor, correspondent
translator, interpreter, localization specialist, localisation specialist, linguist
photographer, photography, videographer
digital marketing, performance marketing, growth marketing, online marketing, paid media, digital marketer, demand generation
social media manager, social media, social media specialist, community manager
search engine optimization, seo specialist, seo manager, seo analyst, search marketing = seo, sem
marketing manager, marketing lead, brand manager, product marketing manager
public relations, communications manager, communications specialist, pr manager = pr
sales executive, account executive, sales representative, sales officer, field sales > sales specialist, sales consultant, area sales = ae!
sales development representative, business development representative, sales development > inside sales = sdr, bdr
business development, business development executive, business development manager, business development associate, business development representative > partnerships manager = bde, bdm, bd
inside sales, telesales, telemarketing, tele sales, outbound sales, sales development representative
telecaller, telecalling, tele caller > telesales, call center, call centre, contact center, contact centre, customer service representative, inside sales
call center, call centre, contact center, contact centre > customer service representative, customer care, telecaller, customer support = bpo
customer support, customer service, customer care, customer service representative, customer support representative > customer experience, support specialist, support associate, support agent, support representative, support executive, client support, member support, guest services = cse, csr
customer success manager, customer success, client success = csm
account manager, key account manager, client partner, client manager, relationship manager = kam
sales manager, regional sales manager, area sales manager, sales lead, head of sales = asm!, rsm!
sales engineer, solutions engineer, presales, pre-sales, solutions consultant = se!
accountant, accounting, staff accountant, senior accountant, bookkeeper, bookkeeping, accounts executive, accounts officer, accounts assistant > accounts payable, accounts receivable
chartered accountant, qualified ca, semi qualified ca, ca articleship > accountant, accounting manager, financial controller, audit associate, auditor = ca!
certified public accountant > accountant, accounting manager, tax accountant = cpa
company secretary, corporate secretary, secretarial
accounts payable, accounts receivable, invoice, billing specialist = ap!, ar!
auditor, audit, internal audit, audit associate
financial analyst, finance analyst, fp&a, financial planning, fp&a analyst, finance associate = fp&a, fpa
tax analyst, tax associate, tax manager, tax consultant, taxation
payroll, payroll specialist, payroll analyst, payroll administrator
investment banking, investment banker, investment analyst, investment associate = ib!
banker, relationship banker, bank teller, teller, branch manager, personal banker
insurance agent, insurance advisor, claims, claims adjuster, underwriter
human resources, hr business partner, hr generalist, hr manager, hr executive, hr specialist, people operations, people partner, people business partner, people & culture, people and culture, talent partner = hr, hrbp
recruiter, recruitment, recruiting, talent acquisition, talent partner, talent sourcer, sourcer, recruitment consultant, recruitment specialist = ta!
administrative assistant, admin assistant, administrator, office assistant, office administrator, office coordinator, office manager, office executive, business support, team assistant = admin, administrative
executive assistant, personal assistant, executive business partner, administrative assistant = ea!, pa!
virtual assistant, administrative assistant, remote assistant = va!
receptionist, reception, front desk, front office, guest relations
data entry, data entry operator, data entry clerk, typist, data operator, data associate, records clerk
office job, office work > office assistant, administrative assistant, office coordinator, office administrator, data entry, receptionist, back office, clerk, administrative coordinator, administrative associate
back office, back office executive, operations associate, operations executive
office boy, office assistant, office helper, facilities assistant, peon
clerk, office clerk, administrative clerk, clerical
operations manager, operations lead, operations associate, operations specialist, business operations = ops
supply chain, supply chain manager, supply chain analyst, logistics, demand planner
logistics, logistics coordinator, transport coordinator, freight, shipping
contract manager, contracts manager, contract administrator, contract specialist, commercial contracts
procurement, purchasing, buyer, sourcing manager, category manager, purchase executive
nurse, registered nurse, nursing, staff nurse, nurse practitioner, licensed practical nurse, charge nurse = rn, lpn, lvn, gnm
nurse practitioner, advanced practice provider, physician assistant = np!, aprn
nursing assistant, certified nursing assistant, healthcare assistant, care assistant, patient care assistant, patient care technician > medical assistant = cna, hca
medical assistant, clinical assistant, patient care assistant, healthcare assistant
doctor, physician, medical officer, medical director, general practitioner, surgeon, hospitalist = gp, mbbs
dentist, dental, dental assistant, dental hygienist
pharmacist, pharmacy, pharmacy technician
physiotherapist, physical therapist, physio, physiotherapy, physical therapy
occupational therapist, occupational therapy
speech therapist, speech language pathologist, speech-language pathologist, speech pathologist = slp
therapist, counselor, counsellor, mental health therapist, psychotherapist, clinical social worker
psychologist, psychology, clinical psychologist
psychiatrist, psychiatric, psychiatric nurse practitioner
social worker, social work, case manager, clinical social worker = msw, lcsw
caregiver, carer, care assistant, care worker, support worker, home health aide, personal care assistant, caretaker
lab technician, laboratory technician, laboratory assistant, medical laboratory, lab assistant, lab analyst
radiographer, radiology technician, radiologic technologist, imaging technologist, x-ray technician
paramedic, emergency medical technician = emt
veterinarian, veterinary, vet tech, animal care
teacher, teaching, educator, tutor, instructor, faculty, lecturer = pgt, tgt, prt
teaching assistant, teacher assistant, classroom assistant, paraprofessional, instructional aide
tutor, online tutor > teacher, academic coach, instructor
professor, assistant professor, lecturer, faculty
nanny, childcare, child care, babysitter, nursery, preschool teacher, early childhood, daycare
kids, children > teacher, childcare, child care, nursery, preschool, elementary, early childhood, tutor, paraprofessional, pediatric, kids
trainer, learning and development, training specialist, instructor, facilitator, corporate trainer
driver, delivery driver, truck driver, courier, chauffeur, van driver, lorry driver, bus driver
truck driver, lorry driver, cdl driver, hgv driver, class a driver = cdl, hgv
delivery boy, delivery driver, delivery associate, delivery partner, delivery executive, courier, rider
warehouse, warehouse associate, warehouse operative, warehouse worker, warehouse assistant, fulfillment associate, fulfilment, picker, packer, order picker, material handler
forklift, forklift operator, forklift driver, material handler, reach truck
cashier, store associate, sales associate, retail associate, retail assistant, shop assistant, store assistant, team member, crew member, retail customer service
shop assistant, store assistant, retail assistant, sales associate, store associate, sales assistant, retail associate, shop floor, cashier
store manager, shop manager, retail manager, assistant store manager, department manager
visual merchandiser, merchandiser, merchandising
cook, chef, line cook, prep cook, commis, kitchen, sous chef, chef de partie, kitchen assistant
chef, sous chef, head chef, chef de partie, commis, cook, executive chef, pastry chef
waiter, waitress, restaurant server, banquet server, food server, server assistant, food runner, food and beverage, f&b, wait staff, restaurant host, steward
barista, cafe, coffee
bartender, bar staff, mixologist, bar manager
baker, bakery, pastry
restaurant manager, assistant restaurant manager, restaurant general manager, food and beverage manager
hotel, hotel manager, front office, guest relations, hospitality
housekeeping, housekeeper, room attendant, cleaner, laundry
cleaner, cleaning, janitor, custodian, housekeeping, housekeeper, cleaning operative
security guard, security officer, guard, security supervisor, loss prevention
flight attendant, cabin crew, air hostess, airport, passenger service, ground staff
hairdresser, hair stylist, stylist, beautician, esthetician, makeup artist, beauty advisor
fitness trainer, personal trainer, fitness coach, gym instructor, group fitness
electrician, electrical technician, electrical maintenance
plumber, plumbing, pipefitter
carpenter, joiner, woodworker
welder, welding, fabricator
machinist, machine operator, cnc machinist, cnc operator, cnc programmer
machine operator, production operator, manufacturing operator, production associate, process operator
mechanic, automotive technician, vehicle technician, maintenance technician, service technician
technician, field technician, service technician, field service, maintenance technician
hvac, hvac technician, refrigeration, facilities technician
maintenance, maintenance technician, maintenance engineer, facilities, handyman
factory worker, production worker > production associate, assembler, assembly, manufacturing associate, general labourer, general laborer
labourer, laborer, construction worker, general labour, general labor, site operative
gardener, landscaper, groundskeeper, greenkeeper
mechanical engineer, mechanical design engineer, mechanical engineering
electrical engineer, electrical design engineer, electrical engineering, power engineer
civil engineer, civil engineering, site engineer, construction engineer, structural engineer
site engineer, civil engineer, construction engineer, field engineer
quantity surveyor, cost manager, cost estimator, estimator = qs!
architect, architectural, project architect, architectural designer, bim
chemical engineer, process engineer, chemical engineering
industrial engineer, manufacturing engineer, production engineer, process engineer
lawyer, attorney, legal counsel, counsel, solicitor, advocate, legal associate, associate counsel, legal advisor
paralegal, legal assistant, legal operations
compliance, compliance officer, compliance analyst, regulatory
risk analyst, risk manager, credit risk, risk management
event manager, events manager, event coordinator, events coordinator, event planner, event marketing
management consultant, strategy consultant, business consultant > strategy associate, consultant
research assistant, research associate > research analyst, researcher
research scientist, scientist, research fellow > researcher
environmental consultant, environmental engineer, environmental scientist, sustainability
non profit, nonprofit, ngo, charity, fundraising, program officer
chief executive officer, managing director = ceo
chief technology officer, head of engineering, vp engineering, vp of engineering = cto
chief financial officer, head of finance, finance director = cfo
chief operating officer, head of operations = coo
chief marketing officer, head of marketing = cmo
chief of staff, founder's office, founders office, strategy and operations
general manager, branch manager, country manager = gm!
softwareentwickler > software engineer, software developer @ de at ch
ingeniero de software, desarrollador, desarrollador de software > software engineer, software developer @ es mx ar co cl pe uy cr
desenvolvedor, desenvolvedor de software, engenheiro de software > software engineer, software developer @ br pt
développeur, developpeur, ingénieur logiciel > software engineer, software developer @ fr ca be ch lu
vertrieb, vertriebsmitarbeiter > sales, account executive @ de at ch
ventas, ejecutivo de ventas, vendedor > sales, account executive @ es mx ar co cl pe uy cr
vendas, executivo de vendas > sales, account executive @ br pt
commercial terrain, vendeur, vendeuse > sales, account executive @ fr ca be ch lu
buchhalter, buchhaltung > accountant, accounting @ de at ch
contador, contable > accountant, accounting @ es mx ar co cl pe uy cr br
comptable, comptabilité > accountant, accounting @ fr ca be ch lu
krankenpfleger, krankenschwester, pflegefachkraft > nurse @ de at ch
enfermera, enfermero, enfermeiro, enfermeira > nurse @ es mx ar co cl pe uy cr br pt
infirmier, infirmière > nurse @ fr ca be ch lu
kundenservice, kundenbetreuer > customer service, customer support @ de at ch
atención al cliente, servicio al cliente, atendimento ao cliente, service client > customer service, customer support @ es mx ar co cl pe uy cr br pt
`;

// Titles and searches are compared in this form: "Front-End Engineer", "front end engineer" and "frontend engineer" are one name.
export const plain = text => (" " + text.toLowerCase().replace(/[^\p{L}\p{N}&+#']+/gu, " ") + " ").replace(/ (front|back) end(?= )/g, " $1end").replace(/ full stack(?= )/g, " fullstack").trim();

// Name or short form → { names, alone }. A line's first name is its own; for the others the first line that has them wins.
export const known = new Map();
const table = lines.trim().split("\n").map(line => {
  const [said, spoken] = line.split(" @ "), [all, codes = ""] = said.split(" = "), [keys, others = ""] = all.split(" > ").map(part => part.split(", ").filter(Boolean));
  return { keys:keys.map(plain), near:new Set(keys.map(plain)).size, names:[...new Set([...keys, ...others].map(plain))], codes:codes.split(", ").filter(Boolean), spoken:spoken?.split(" ") };
});
for (const { keys:[first], names, near, spoken } of table) if (!known.has(first)) known.set(first, { names, near, spoken });
for (const { keys, names, near, codes, spoken } of table) {
  for (const key of keys) if (!known.has(key)) known.set(key, { names, near, spoken });
  for (const code of codes) known.set(plain(code), { names, near, code:true, alone:code.endsWith("!") });
}
