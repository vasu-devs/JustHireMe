import React, { useCallback, useState } from "react";
import { squares } from "./companies.js";
import { placeSummary } from "./places.js";
import { age, TileWall } from "./Tiles.jsx";

const where = role => {
  const first = role.openings[0], place = placeSummary(first.location, 1) || first.location;
  const known = place && place !== "Not listed" ? place : first.workplace !== "Not listed" && first.workplace || "";
  return known + (role.openings.length > 1 ? (known ? " and " : "") + (role.openings.length - 1) + " more" : "");
};
const tile = company => ({ id:company.name, name:company.name, count:company.count, roles:company.shown.map(role => role.title), first:company.shown[0].openings[0],
  label:company.name + ", " + company.count + (company.count === 1 ? " job" : " jobs") });

// Everyone who is hiring. A company's area follows how many jobs it has.
export function Companies({ board, job, choose, Mark, children, mentioned, more, busy }) {
  const [all, setAll] = useState(false);
  const lay = useCallback(({ width, tall, phone }) => {
    const limit = phone ? 18 : width < 1100 ? 34 : 64, first = board.companies.slice(0, limit), named = new Set(first.map(company => company.name));
    // A company with a role that fits is already on the wall, with its other roles inside.
    const close = board.close.filter(company => !named.has(company.name)).slice(0, Math.max(12, limit - first.length));
    const base = phone ? 780 : Math.min(980, Math.max(560, width * .46, tall - 190));
    // A handful of answers shouldn't be stretched over a whole wall.
    const reach = (count, most) => count ? Math.min(most, Math.max(phone ? 170 : 280, count * (phone ? 17000 : 66000) / width)) : 0;
    // A few answers are kept closer in size, so none is a sliver. With a profile, the better the match the larger the tile.
    const fill = (list, height) => squares(list.map(({ count, best }, i) => best ? 1.6 / (1 + i * .1) + .5 : list.length < 45 ? count ** .72 + .8 : count + (phone ? 30 : 4)), width, height);
    const top = reach(first.length, base), heading = close.length ? (top ? top + 14 : 0) : null;
    const second = reach(close.length, Math.max(phone ? 420 : 480, base - top - 60)), from = (heading ?? 0) + 52;
    return { looks:[...first, "", ...close].map(company => company && company.name + company.count).join("|"), tiles:[...first, ...close].map(tile), limit,
      headings:heading === null ? [] : [{ text:"Close to what you do", x:0, y:heading }], height:close.length ? from + second : top,
      boxes:[...fill(first, top), ...fill(close, second).map(place => ({ ...place, y:place.y + from }))] };
  }, [board]);
  const chosen = job && (board.everyone.find(company => company.name === job.company) ||
    { name:job.company, roles:[{ title:job.title, posted:job.posted, openings:[job] }] });
  return <TileWall {...{ lay, Mark, busy }} open={chosen && { id:chosen.name, name:chosen.name }} choose={picked => choose(picked.first)} current={job?.id}
    label={chosen && "Jobs at " + chosen.name}
    aside={chosen && <div className="roles">{chosen.roles.map(role => {
      const current = role.openings.some(opening => opening.id === job.id);
      return <button key={role.title} className="role" aria-current={current || undefined} onClick={() => current || choose(role.openings[0])}>
        <strong>{role.title}</strong><time dateTime={role.posted}>{age(role.posted)}</time><span>{where(role)}</span>
      </button>;
    })}</div>}
    after={({ limit }, phone) => {
      const rest = board.companies.slice(limit), few = phone ? 36 : 110;
      return (rest.length > 0 || mentioned > 0) && <div className="other-companies">
        {(all ? rest : rest.slice(0, few)).map(company => <button className="plain" key={company.name} onClick={() => choose(company.shown[0].openings[0])}>
          {company.name}<span>{company.count}</span></button>)}
        {!all && rest.length > few && <button className="plain widen" onClick={() => setAll(true)}>All {board.companies.length} companies</button>}
        {mentioned > 0 && <button className="plain widen" onClick={more}>Show {mentioned.toLocaleString()} more that only mention it</button>}
      </div>;
    }}>
    {chosen && children(chosen.roles.find(role => role.openings.some(opening => opening.id === job.id))?.openings || [job])}
  </TileWall>;
}
