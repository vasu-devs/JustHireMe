import React from "react";
import { Icon } from "./Icon.jsx";

// Every page that isn't the wall opens the same way: its name, what you can do, and the way back.
export function PageTop({ title, note, leave, from = "All companies", quiet, children, heading }) {
  return <div className="page-top" data-quiet={quiet || undefined}>
    <div><h1 tabIndex={heading && -1} ref={heading}>{title}</h1>{note && <p>{note}</p>}</div>
    {!quiet && <div className="page-actions">
      {children}
      <button className="leave" aria-label={"Back to " + from.toLowerCase()} title={"Back to " + from.toLowerCase()} onClick={leave}><span>{from}</span><Icon name="clear" /></button>
    </div>}
  </div>;
}
