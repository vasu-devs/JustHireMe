// One reader for places. Employers write the same city many ways ("Bangalore,
// IND", "Bengaluru, KA, India", "Remote - India"), and people type a bare city.
// `readPlaces` turns either into cities, countries and wide regions; anything
// it does not recognise keeps its own name and an unknown country.
const nations = {
  us:["United States","US","usa","u.s","u.s.","u.s.a","u.s.a.","united states of america","america"],
  uk:["United Kingdom","UK","u.k.","gb","gbr","great britain","united kindgdom","england","scotland","wales","northern ireland"],
  in:["India","India","ind","bharat"], ca:["Canada","Canada","can"], au:["Australia","Australia","aus","austrailia"],
  nz:["New Zealand","New Zealand","nzl"], ie:["Ireland","Ireland","irl","republic of ireland"],
  de:["Germany","Germany","deu","deutschland"], fr:["France","France","fra"], es:["Spain","Spain","esp"],
  pt:["Portugal","Portugal","prt"], it:["Italy","Italy","ita"], nl:["Netherlands","Netherlands","nld","the netherlands","netherlands","netherlands","holland"],
  be:["Belgium","Belgium","bel"], lu:["Luxembourg","Luxembourg","lux"], ch:["Switzerland","Switzerland","che"],
  at:["Austria","Austria","aut"], se:["Sweden","Sweden","swe"], no:["Norway","Norway","nor"], dk:["Denmark","Denmark","dnk"],
  fi:["Finland","Finland","fin"], pl:["Poland","Poland","pol"], cz:["Czechia","Czechia","cze","czech republic"],
  sk:["Slovakia","Slovakia"], hu:["Hungary","Hungary","hun"], ro:["Romania","Romania","rou"], bg:["Bulgaria","Bulgaria","bgr"],
  gr:["Greece","Greece","grc"], hr:["Croatia","Croatia"], si:["Slovenia","Slovenia"], rs:["Serbia","Serbia"], ba:["Bosnia","Bosnia","bosnia and herzegovina"],
  me:["Montenegro","Montenegro"], al:["Albania","Albania"], mk:["North Macedonia","North Macedonia"], xk:["Kosovo","Kosovo"], md:["Moldova","Moldova"],
  ee:["Estonia","Estonia","est"], lv:["Latvia","Latvia","lva"], lt:["Lithuania","Lithuania","ltu"], ua:["Ukraine","Ukraine","ukr"], tr:["Turkey","Turkey","türkiye","turkiye","tur"],
  cy:["Cyprus","Cyprus"], mt:["Malta","Malta"], is:["Iceland","Iceland"], il:["Israel","Israel","isr"], ae:["United Arab Emirates","UAE","are","u.a.e."],
  sa:["Saudi Arabia","Saudi Arabia","ksa","sau"], qa:["Qatar","Qatar"], eg:["Egypt","Egypt","egy"], ma:["Morocco","Morocco"],
  za:["South Africa","South Africa","zaf"], ng:["Nigeria","Nigeria","nga"], ke:["Kenya","Kenya","ken"], gh:["Ghana","Ghana"], rw:["Rwanda","Rwanda","rwa"], ug:["Uganda","Uganda","uga"], tz:["Tanzania","Tanzania","tza"], et:["Ethiopia","Ethiopia","eth"], sn:["Senegal","Senegal"],
  kw:["Kuwait","Kuwait","kwt"], bh:["Bahrain","Bahrain","bhr"], om:["Oman","Oman","omn"], kz:["Kazakhstan","Kazakhstan","kaz"],
  jp:["Japan","Japan","jpn"], kr:["South Korea","South Korea","kor","korea","republic of korea"], cn:["China","China","chn"], hk:["Hong Kong","Hong Kong","hkg","hong kong sar"], tw:["Taiwan","Taiwan","twn"],
  sg:["Singapore","Singapore","sgp"], my:["Malaysia","Malaysia","mys"], th:["Thailand","Thailand","tha"], vn:["Vietnam","Vietnam","vnm"], ph:["Philippines","Philippines","phl"], id:["Indonesia","Indonesia","idn"],
  pk:["Pakistan","Pakistan","pak"], bd:["Bangladesh","Bangladesh","bgd"], lk:["Sri Lanka","Sri Lanka"], np:["Nepal","Nepal"],
  mx:["Mexico","Mexico","mex"], br:["Brazil","Brazil","bra"], ar:["Argentina","Argentina","arg"], cl:["Chile","Chile","chl"], co:["Colombia","Colombia","col"], pe:["Peru","Peru","per"], uy:["Uruguay","Uruguay"], cr:["Costa Rica","Costa Rica","cri"], ec:["Ecuador","Ecuador","ecu"], bo:["Bolivia","Bolivia","bol"], py:["Paraguay","Paraguay","pry"], jo:["Jordan","Jordan","jor"], mc:["Monaco","Monaco"], bm:["Bermuda","Bermuda"],
};
// "City", or "City=other spelling=another".
const towns = {
  us:"San Francisco=sf=ssf=san fransisco=san francisco bay area=sf bay area=bay area|New York=nyc=new york city=new york city metro=manhattan=brooklyn|Los Angeles=la|Seattle=sea|Boston|Austin|Chicago=chi|Denver|Atlanta=atl|Dallas|Houston|Miami|Philadelphia|Phoenix|Portland|San Diego|San Jose|Sacramento|Washington DC=washington d.c.=washington dc=district of columbia|Palo Alto|Mountain View|Menlo Park|Santa Clara|Sunnyvale|Cupertino|Redwood City|San Mateo|Foster City|Fremont|Oakland|Berkeley|Santa Monica|Irvine|Bellevue|Redmond|Kirkland|Salt Lake City|Lehi|Las Vegas|Nashville|Charlotte|Raleigh|Durham|Pittsburgh|Detroit|Minneapolis|Milwaukee|St. Louis=st louis=saint louis|Kansas City|Columbus|Cincinnati|Cleveland|Indianapolis|Tampa|Orlando|Baltimore|Boulder|Scottsdale|New Orleans|Tysons|Reston|McLean|Arlington|Cambridge MA|Jersey City|Stamford|Plano|Omaha|Milpitas|Stockton|Modesto|Lombard|Springfield|Burlington|Culver City|Newark",
  uk:"London=city of london corporation=city of london|Manchester|Edinburgh|Glasgow|Bristol|Leeds|Salford|Birmingham|Cambridge|Oxford|Cardiff|Belfast|Liverpool|Reading|Sheffield|Newcastle|Nottingham|Brighton|York|Bradford|Coventry|Leicester|Southampton|Wolverhampton|Derby|Milton Keynes|Norwich|Exeter|Aberdeen|Dundee|Swansea|Sunderland|Middlesbrough|Huddersfield|Stoke-on-Trent|" +
    "Peterborough|Ipswich|Northampton|Luton|Slough|Swindon|Bournemouth|Cheltenham|Harrogate|Warrington|Guildford|Basingstoke|Wirral",
  in:"Bengaluru=bangalore=bengalru=blr|Mumbai=bombay=navi mumbai|Delhi=new delhi=delhi ncr=ncr|Gurugram=gurgaon|Noida=greater noida|Hyderabad=secunderabad|Chennai=madras|Pune|Kolkata=calcutta|Ahmedabad=ahmadabad|Gandhinagar|Jaipur|Kochi=cochin|Thiruvananthapuram=trivandrum|Coimbatore|Indore|Bhopal|Lucknow|Chandigarh|Mohali|Vadodara=baroda|Surat|Nagpur|Nashik|Visakhapatnam=vizag|Vijayawada|Bhubaneswar|Mysuru=mysore|Mangaluru=mangalore|Patna|Ranchi|Guwahati|Dehradun|Kanpur|Agra|Ludhiana|Faridabad|Ghaziabad|Goa|Rajkot|Madurai|Jodhpur|Udaipur|Kozhikode=calicut|Amritsar|Varanasi|Khavda|Baddi|Hosur|Salem",
  ca:"Toronto=tor|St. John's|Montreal=montréal|Vancouver|Ottawa|Calgary|Edmonton|Waterloo|Kitchener|Quebec City|Winnipeg|Halifax|Mississauga|Victoria",
  au:"Sydney|Melbourne|Brisbane|Perth|Adelaide|Canberra=australian capital territory", nz:"Auckland|Wellington|Christchurch",
  ie:"Dublin|Cork|Galway|Limerick",
  de:"Berlin|Munich=münchen=munchen|Hamburg|Frankfurt|Cologne=köln|Stuttgart|Düsseldorf=dusseldorf|Leipzig|Karlsruhe|Heidelberg|Dresden",
  fr:"Paris|Lyon|Toulouse|Bordeaux|Nantes|Lille|Marseille|Nice|Grenoble", es:"Madrid|Barcelona|Valencia|Málaga=malaga|Seville=sevilla",
  pt:"Lisbon=lisboa|Porto|Braga", it:"Milan=milano|Rome=roma|Turin=torino|Bologna", nl:"Amsterdam|Rotterdam|Utrecht|Eindhoven|The Hague=den haag",
  be:"Brussels|Antwerp=antwerpen|Ghent", ch:"Zurich=zürich|Geneva|Basel|Lausanne|Bern", at:"Vienna=wien|Graz", se:"Stockholm|Gothenburg=göteborg|Malmö=malmo",
  no:"Oslo|Bergen", dk:"Copenhagen|Aarhus", fi:"Helsinki|Espoo|Tampere", pl:"Warsaw=warszawa|Krakow=kraków=cracow|Wrocław=wroclaw|Gdańsk=gdansk|Poznań=poznan|Łódź=lodz",
  cz:"Prague=praha|Brno", hu:"Budapest", ro:"Bucharest|Cluj-Napoca=cluj", bg:"Sofia", gr:"Athens", rs:"Belgrade", hr:"Zagreb",
  ee:"Tallinn|Tartu", lv:"Riga", lt:"Vilnius|Kaunas", ua:"Kyiv=kiev|Lviv", tr:"Istanbul|Ankara|Izmir", il:"Tel Aviv=tel aviv-yafo|Herzliya|Haifa|Jerusalem",
  ae:"Dubai|Abu Dhabi", jo:"Amman", ec:"Quito", py:"Asuncion=asunción", is:"Reykjavík=reykjavik", sa:"Riyadh|Jeddah|King Abdullah Economic City=kaec", qa:"Doha", eg:"Cairo", za:"Cape Town|Johannesburg|Durban", ng:"Lagos|Abuja", rw:"Kigali", ug:"Kampala", et:"Addis Ababa", ke:"Nairobi", gh:"Accra",
  jp:"Tokyo|Osaka|Kyoto|Fukuoka|Yokohama", kr:"Seoul|Busan", cn:"Shanghai|Beijing|Shenzhen|Guangzhou|Hangzhou|Qingdao|Chengdu|Suzhou", tw:"Taipei",
  my:"Kuala Lumpur|Penang", th:"Bangkok|Chiang Mai", vn:"Ho Chi Minh City=ho chi minh=saigon|Hanoi|Da Nang", ph:"Manila|Taguig=taguig city|Makati|Cebu", id:"Jakarta|Bali|Bandung",
  pk:"Karachi|Lahore|Islamabad", bd:"Dhaka", lk:"Colombo", np:"Kathmandu",
  mx:"Mexico City=cdmx=ciudad de mexico|Guadalajara|Monterrey", br:"São Paulo=sao paulo|Rio de Janeiro|Belo Horizonte|Curitiba|Florianópolis=florianopolis", ar:"Buenos Aires|Córdoba", cl:"Santiago", co:"Bogotá=bogota|Medellín=medellin", pe:"Lima", uy:"Montevideo", cr:"San José CR|Escazú=escazu|Heredia",
};
// A state is only read next to a city or on its own, never as a new city.
// "TX" alone is Texas. "CA", "IN" or "DE" could also be a country, so those
// need another American place in the same listing.
const states = {
  us:"alabama al|alaska ak|arizona az|arkansas ar|california ca|colorado co|connecticut ct|delaware de|florida fl|georgia ga|hawaii hi|idaho id|illinois il|indiana in|iowa ia|kansas ks|kentucky ky|louisiana la|maine me|maryland md|massachusetts ma|michigan mi|minnesota mn|mississippi ms|missouri mo|montana mt|nebraska ne|nevada nv|new hampshire nh|new jersey nj|new mexico nm|new york ny|north carolina nc|north dakota nd|ohio oh|oklahoma ok|oregon or|pennsylvania pa|rhode island ri|south carolina sc|south dakota sd|tennessee tn|texas tx|utah ut|vermont vt|virginia va|washington wa|west virginia wv|wisconsin wi|wyoming wy|- dc",
  ca:"ontario on|quebec qc|québec qc|british columbia bc|alberta ab|manitoba mb|nova scotia ns|saskatchewan sk",
  au:"new south wales nsw|victoria vic|queensland qld|western australia wa|south australia sa",
  in:"karnataka ka|maharashtra mh|mahārāshtra mh|telangana ts|telangana tg|tamil nadu tn|kerala kl|gujarat gj|haryana hr|uttar pradesh up|andhra pradesh ap|west bengal wb|rajasthan rj|punjab pb|madhya pradesh mp|odisha od|bihar br|himachal pradesh hp|uttarakhand -|jharkhand jh|assam as|- dl",
  uk:"greater london -", fr:"île-de-france -|ile-de-france -", nl:"noord-holland -|north holland -", il:"tel aviv district -",
};
const wide = {
  global:["global","anywhere","worldwide","world wide","world"],
  emea:["emea"], europe:["europe","european union","eu"], apac:["apac","asia pacific","asia & pacific","asia and pacific"], asia:["asia","northeast asia","north east asia","southeast asia","south east asia","south asia"],
  americas:["americas","amer"], northamerica:["north america","namer","noram"], latam:["latam","latin america","south america"],
};
const wideNames = { global:"Worldwide", emea:"EMEA", europe:"Europe", apac:"APAC", asia:"Asia", americas:"Americas", northamerica:"North America", latam:"Latin America" };
const europe = "uk ie de fr es pt it nl be lu ch at se no dk fi pl cz sk hu ro bg gr hr si rs ba me al mk xk md ee lv lt ua cy mt is".split(" ");
const asia = "in jp kr cn hk tw sg my th vn ph id pk bd lk np".split(" "), latam = "mx br ar cl co pe uy cr ec bo py".split(" ");
const covers = { europe, asia, latam, northamerica:["us","ca","mx"], americas:["us","ca",...latam], apac:[...asia,"au","nz"],
  emea:[...europe,"tr","il","ae","sa","qa","eg","ma","za","ng","ke","gh","jo","mc"] };

const key = text => text.normalize("NFKC").toLowerCase().trim();
const countryOf = new Map(), cityOf = new Map(), stateOf = new Map(), codeOf = new Map(), regionOf = new Map();
for (const [code,[name,short,...other]] of Object.entries(nations)) for (const alias of [name,short,...other]) countryOf.set(key(alias),code);
for (const [code,list] of Object.entries(towns)) for (const entry of list.split("|")) {
  const [name,...other] = entry.split("=");
  const clean = name.replace(/ (?:MA|CR)$/,"");
  for (const alias of [clean,...other]) if (!cityOf.has(key(alias))) cityOf.set(key(alias),{ city:clean, country:code });
}
for (const [code,list] of Object.entries(states)) for (const entry of list.split("|")) {
  const at = entry.lastIndexOf(" "), name = entry.slice(0,at), short = entry.slice(at+1);
  if (name !== "-") stateOf.set(name,code);
  if (short !== "-") codeOf.set(short.toUpperCase(),[...(codeOf.get(short.toUpperCase()) || []),code]);
}
// Sales territories that only American employers list on their own.
for (const area of ["northeast","northwest","southeast","southwest","midwest","mid-atlantic","mid atlantic","north central","south central","pacific northwest","new england"]) stateOf.set(area,"us");
for (const [region,list] of Object.entries(wide)) for (const alias of list) regionOf.set(alias,region);

const stateName = new Map(states.us.split("|").map(entry => [entry.slice(-2).toUpperCase(), entry.slice(0,-3)]));
const stateCode = token => stateName.has(token) ? token : [...stateName].find(([, name]) => name === token.toLowerCase())?.[0];
const onlyState = /\b(?:AK|AZ|CT|FL|GA|HI|IA|KS|MI|MN|MO|MS|NC|ND|NH|NJ|NM|NV|NY|OH|OK|OR|RI|TN|TX|UT|VT|WA|WI|WV|WY)\b|\bUSA?\b|\bNYC\b|\bSan Francisco\b/;

const upstate = /^(?:new york|brooklyn|manhattan|queens|bronx|staten island|long island city|buffalo|rochester|albany|syracuse|yonkers|white plains|ithaca|utica)$/i;

const modes = [["Remote",/\b(?:fully |100% )?remote\b|\bwork from home\b|\bwfh\b|\bhome[- ]based\b|\bdistributed\b/i],["Hybrid",/\bhybrid\b/i],["On-site",/\b(?:on|in)[- ]?(?:site|office)\b/i]];
const modeWords = /\b(?:fully |100% )?(?:remote(?:[ -](?:friendly|eligible|first))?|hybrid|(?:on|in)[- ]?(?:site|office)|home[- ]based|distributed|flexible|work from home|wfh)\b/gi;
const noise = /^(?:n\/?a|travel[- ]required|tbd|blank|national|international|sales (?:associate|supervisor)|professional services|corporate|perm|position|suite \w+|not listed|various|multiple(?: locations)?|locations?|update location|home based|home|headquarters|hq|office|roles?|jobs?|deliveroo|dd|times square|kps \d+|(?:pt|et|ct|mt)(?:\/(?:pt|et|ct|mt))*|.*\btime zones?|.*\bcoast)$/i;
const title = text => /\p{Lu}/u.test(text) && /\p{Ll}/u.test(text) ? text :
  text.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_,gap,letter) => gap + letter.toUpperCase());

function readSegment(segment, american) {
  const mode = modes.find(([,re]) => re.test(segment))?.[0];
  const found = [];
  let place;
  const start = next => { found.push(place = next); };
  const text = segment.replace(/\bwashington,?\s+(?:d\.?\s?c\b\.?|district of columbia)/gi, "Washington DC")
    .replace(modeWords, ",").replace(/\bs\.?f\.?\b/g, "SF")
    // "IN-Karnataka-Bangalore"
    .replace(/^\s*[A-Z]{2,3}-([\p{L} ]+)-([\p{L} ]+)$/u, "$2, $1")
    // "Ohio - Columbus"
    .replace(/^\s*([\p{L} ]+?)\s[-–]\s([\p{L}. ]{2,})$/u, (all, area, town) => stateOf.get(key(area)) === "us" && !stateOf.has(key(town)) && !countryOf.has(key(town)) ? town + ", " + area : all);
  for (const raw of text.split(/[,()[\]|:]|\s[-–—]\s|[-–—]\s|\s[-–—]|\b(?:in|within|based in)\s+(?:the\s+)?|\bthe\s/)) {
    const token = raw.replace(/^[\s.,-]+|[\s,-]+$/g, "").replace(/\s+/g, " ").replace(/(?<=\S)[ -](?:offices?|hq|hub|metro|warehouse|locations|only|based|\d{5})$/i, "").replace(/^(?:continental|western|eastern|northeast|midwest|southern) (?=us\b)/i, "").replace(/^U\.?S\.?A?\.?(?: anywhere| ?\+.*)$/i, "US");
    // "CT" is Central Time on its own, and Connecticut after a town.
    if (!token || noise.test(token) && !(token === "CT" && place?.city) || /^\d+$/.test(token)) continue;
    const id = key(token);
    // "Betterment HQ" names the company.
    if (/\bhq$/i.test(raw.trim()) && !cityOf.has(id)) continue;
    const abbreviated = token === token.toUpperCase() ? codeOf.get(token) : undefined;
    const country = countryOf.get(id), region = regionOf.get(id), state = stateOf.get(id),
      city = cityOf.get(id) || cityOf.get(id.replaceAll("-"," "));
    // "San Francisco, New York" is two cities. "Buffalo, New York" is one.
    const another = id === "new york" && place?.country === "us" && cityOf.has(key(place.city || "")) && !upstate.test(place.city);
    if (place?.city && (abbreviated || state) && !place.sure && !another) {
      // "Bangalore, KA" and "San Jose, CA" confirm or correct the city's country.
      const options = state ? [state] : abbreviated;
      if (!options.includes(place.country) && token !== countryCode(place.country)) place.country = options[0];
      if (place.country === "us") place.state = stateCode(token);
      place.sure = true;
      // "Apodaca, TS, Mexico": two letters can be a state of somewhere else.
      place.lettered = !state && !options.includes("us");
    } else if (country) {
      if (place && !place.region && (!place.country || !place.sure || place.lettered || place.country === country)) {
        if (place.country !== country && place.city && place.country) place.country = country;
        place.country = country;
        place.sure = true;
      } else if (!found.some(item => item.country === country && item.city) || !place) start({ country, sure:true });
    } else if (region) {
      // "Gurugram, Asia, India": a region beside a city adds nothing.
      if (!place?.city) start({ region });
    } else if (place?.area && !place.city && place.short && token.length > 2) {
      // "NY - New York City" puts the state first.
      Object.assign(place, { city:city?.city || title(token), area:undefined, state:stateCode(place.area) });
    } else if (city && !(place?.city === city.city)) start({ ...city });
    else if (american && !place && token === "DC") start({ ...cityOf.get("washington dc"), sure:true });
    else if (american && !place && stateName.has(token)) start({ area:title(stateName.get(token)), country:"us", state:token, sure:true, short:true });
    else if (state && !place?.city) start({ area:title(token), country:state, state:state === "us" ? stateCode(token) : undefined, sure:true });
    else if (!city && !place && /\p{L}{2}|\p{Lo}/u.test(token) && token.length > 2 && token.length <= 48) {
      // "Bangalore Karnataka", "Tokyo Japan", "Remote USA": words without commas.
      const words = id.split(" ");
      const last = words.length > 1 && [2,1].map(n => words.slice(-n).join(" ")).find(end => countryOf.has(end));
      // "Atlanta GA"
      if (american && words.length > 1 && stateName.has(token.slice(-2)) && token.at(-3) === " ") {
        const name = id.slice(0,-3);
        start({ city:cityOf.get(name)?.city || title(token.slice(0,-3)), country:"us", state:token.slice(-2), sure:true });
        continue;
      }
      const first = last ? id.slice(0,-last.length).trim() : id;
      const known = cityOf.get(first) || [...cityOf].find(([name]) => name.length > 3 && first.endsWith(" "+name))?.[1];
      start(known ? { ...known } : { city:first ? title(token.slice(0,first.length)) : undefined });
      if (last) Object.assign(place, { country:countryOf.get(last), sure:true });
    }
  }
  return { mode, found };
}

const cache = new Map();
export function readPlaces(text) {
  const source = String(text || "");
  if (cache.has(source)) return cache.get(source);
  const places = [], seen = new Set(), assumed = new Set();
  let mode;
  // "US-Seattle" puts the country first; "//KA" is a leftover state code.
  const tidy = source.replace(/,?\s*\/\/\w+/g, "")
    // "1601 Pearl St, Boulder, CO 80302" is in Boulder.
    .replace(/^\d+ .*,\s*([^,]+,\s*[A-Z]{2})\s+\d{5}$/, "$1").replace(/^\d+ .*,\s*([^,]+?)\s+\d{5}$/, "$1")
    .replace(/\b[A-Z]{2}-(?=(?:China|Thailand|South Africa|Chile|Germany|Philippines|India|Japan|Singapore|Brazil|Mexico|France|Spain|Poland)\b)/g, "")
    .replace(/\b(USA?|UK|Canada|CA)-\s*(?=\p{L}{2})/gu, (_,code) => "; " + (code === "CA" ? "Canada" : code) + ", ");
  const american = onlyState.test(source);
  for (const segment of tidy.split(/\s*[;·•|\n]\s*|\s+or\s+|\s+and\s+(?=hybrid|remote)|\s*\/\/?\s*(?=\p{L}{2})/iu)) {
    const result = readSegment(segment, american);
    mode ||= result.mode;
    for (const { sure, short, ...place } of result.found) {
      if (short && !place.area) delete place.area;
      if (!place.state) delete place.state;
      if (result.mode) place.mode = result.mode;
      const id = [place.city,place.area,place.country,place.region].join("|");
      if (seen.has(id)) continue;
      seen.add(id);
      if (!sure) assumed.add(place);
      places.push(place);
    }
  }
  // "Canada · Toronto, Canada" and "New York · United States" name one place.
  const specific = new Set(places.filter(place => place.city || place.area).map(place => place.country));
  const kept = places.filter(place => place.city || place.area || place.region || place.mode === "Remote" || !specific.has(place.country));
  // `stated`: the text itself names the country or state, rather than us knowing the city.
  const result = Object.freeze({ places:kept.length ? kept : places, mode, stated:!assumed.size });
  if (cache.size > 20000) cache.clear();
  cache.set(source,result);
  return result;
}

// One name on its own, spelt a way we know. Nothing is guessed.
export function knownPlace(name) {
  const id = key(name);
  const country = countryOf.get(id), city = cityOf.get(id), region = regionOf.get(id), state = stateOf.get(id);
  return country ? { country } : city ? { ...city } : region ? { region } : state ? { area:title(name), country:state } : undefined;
}

export function placeName(place) {
  const country = nations[place.country];
  if (place.region) return wideNames[place.region];
  const town = place.city || place.area;
  if (!town) return country?.[0] || "";
  return country && town !== country[0] ? town + ", " + (place.city && place.state || country[1]) : town;
}

// "Bengaluru, India · Canada (remote)". Empty when nothing names a place. The
// result reads back as the same places.
export function placeLabel(text) {
  const { places } = readPlaces(text);
  const mixed = places.some(place => place.mode === "Remote") && places.some(place => place.mode !== "Remote");
  return [...new Set(places.map(place => {
    const name = placeName(place);
    return name && mixed && place.mode === "Remote" ? name + " (remote)" : name;
  }).filter(Boolean))].join(" · ");
}

// The working arrangement a location states, if any: "Remote - US", "Hybrid".
export function placeMode(text) {
  const { places, mode } = readPlaces(text);
  return places.some(place => place.mode === "Remote") ? "Remote" : mode;
}

// For a card: at most `limit` names, one country name per run of cities.
// "Berlin, Munich, Germany · Austin, TX".
// "Berlin; Paris; London" reads "London" first to someone in the UK.
export function placeSummary(text, limit = 3, home) {
  const seen = new Set(), places = readPlaces(text).places.filter(place => {
    const name = placeName(place);
    return !seen.has(name) && seen.add(name);
  });
  if (home && places.length > limit) places.sort((a, b) => (b.country === home) - (a.country === home));
  const shown = places.slice(0, limit);
  let names = "";
  shown.forEach((place, i) => {
    const next = shown[i+1], run = place.city && !place.state && next?.city && !next.state && next.country === place.country;
    names += (run ? place.city : placeName(place)) + (next ? run ? ", " : " · " : "");
  });
  return names + (places.length > limit ? " +" + (places.length - limit) : "");
}
export const countryCode = code => code && (code === "uk" ? "GB" : code.toUpperCase());
export const sameName = (a,b) => key(a || "") === key(b || "");
export const regionCovers = (region,country) => region === "global" || !!covers[region]?.includes(country);

// The country this clock is set to.
export function homeCountry() {
  try { return knownPlace((Intl.DateTimeFormat().resolvedOptions().timeZone || "").split("/").at(-1).replaceAll("_", " "))?.country || ""; }
  catch { return ""; }
}
export const countryHere = () => homeCountry() && placeName({ country:homeCountry() });
