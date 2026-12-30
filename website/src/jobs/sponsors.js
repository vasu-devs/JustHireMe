// Everyone who sponsors JustHireMe. A name goes in here once they have agreed in writing, and comes off the site by itself
// after `until`. Nobody is called a sponsor who hasn't paid; someone who gives people looking for work something free is a "gift".
//   { place:"main", name:"Example", url:"https://example.com/", logo:"/sponsors/example.svg", line:"What they do, in a few words", from:"2027-01-01", until:"2027-01-31" }
// The logo is a file in public/sponsors, on a transparent ground.
export const sponsors = [];

// How many of each there can be at once.
export const places = { main:1, supporter:4, card:1, gift:4 };

export const today = (now = new Date()) => new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export function current(list = sponsors, day = today()) {
  const now = list.filter(({ from, until }) => from <= day && day <= until);
  return Object.fromEntries(Object.entries(places).map(([place, most]) => [place, now.filter(item => item.place === place).slice(0, most)]));
}

// Their own statistics can tell who came from here. Nothing about the visitor goes along.
export function linkTo({ url, place }) {
  const link = new URL(url);
  link.searchParams.set("utm_source", "justhireme");
  link.searchParams.set("utm_medium", place === "gift" ? "gift" : "sponsor");
  return link.href;
}
