import React, { useState } from "react";
import { Icon } from "./Icon.jsx";
import { Picker } from "./Picker.jsx";

export function FollowUp({ tracker, track }) {
  const next = tracker?.filter(item => item.deadline && item.stage !== "Closed")
    .sort((a,b) => a.deadline.localeCompare(b.deadline))[0];
  return next && <button className="plain follow-up" onClick={() => track(next)}>
    <Icon name="time" />Follow up with {next.company} {next.deadline < new Date().toISOString().slice(0, 10) ? "now, it was due" : "on"} {new Date(next.deadline + "T12:00").toLocaleDateString("en-GB", {day:"numeric",month:"short"})}
  </button>;
}

export function CompanyFilter({ counts, initial }) {
  const [page, setPage] = useState(0);
  const [employer, select] = useState(initial || "");
  const companies = [...counts].sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const pages = Math.ceil(companies.length / 3);
  const start = Math.min(page, pages - 1) * 3;
  const options = [...counts].sort(([a],[b]) => a.localeCompare(b)).map(([name, total]) => [name, name + " · " + total]);
  return <div>
    <label>Company<Picker label="Company" name="employer" value={employer} onChange={select}
      options={[["", "All companies"], ...options]} /></label>
    <details className="employers">
      <summary>Openings by company</summary>
      <div className="bar-caption">
        <strong>{companies.length} companies</strong>
        {pages > 1 && <button type="button" className="plain" onClick={() => setPage((start / 3 + 1) % pages)}>
          Next three <Icon name="next" />
        </button>}
      </div>
      <div className="skyline" role="group" aria-label="Openings by company">
        {companies.slice(start,start + 3).map(([name, count]) => <button type="button" key={name} aria-label={name + ", " + count + " openings"}
          aria-pressed={employer === name}
          onClick={() => select(employer === name ? "" : name)}>
          <span>{name}</span>
          <i aria-hidden="true"><b style={{width: (100 * count / companies[0][1]) + "%"}} /></i>
          {count}
        </button>)}
      </div>
    </details>
  </div>;
}
