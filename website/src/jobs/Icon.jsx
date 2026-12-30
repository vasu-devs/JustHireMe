import React from "react";

const paths = {
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14M12 17v.2",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5",
  sponsor: "M4 8h5l9-5v15l-9-5H4a2 2 0 0 1-2-2v-1a2 2 0 0 1 2-2z M9 8v5 M5 13l2 8h4l-2-8 M21 8q2 2.5 0 5",
  coffee: "M3 6h14v6a7 7 0 0 1-14 0z M17 7h2a3 3 0 0 1 0 6h-2 M3 21h16 M7 2v1 M11 2v1",
  mail: "M3 5h18v14H3z M3 6l9 7 9-7",
  phone: "M7 3H4a1 1 0 0 0-1 1c0 9 8 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2a17 17 0 0 1-7-7l2-2-2-5Z",
  link: "M9 15l6-6 M13 6l2-2a4 4 0 1 1 5 5l-3 3a4 4 0 0 1-5 1 M11 18l-2 2a4 4 0 1 1-5-5l3-3a4 4 0 0 1 5-1",
  refresh: "M20 10a8 8 0 0 0-14-4L4 9m0-6v6h6 M4 14a8 8 0 0 0 14 4l2-3m0 6v-6h-6",
  pipeline: "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1 M9 4v16m6-16v16",
  graph: "M14 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M7 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M22 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M7 18h10M6 15.5l4-8M13 7.5l5 8",
  documents: "M5 2h9l5 5v15H5z M13 2v6h6 M8 12h8M8 16h6",
  skills: "M2 9l10-5 10 5-10 5z M6 11v6q6 5 12 0v-6M22 9v7",
  activity: "M3 4v5h5M3 9a9 9 0 1 1 0 7 M12 7v5l3 2",
  tools: "M3 6h6m4 0h8M3 18h9m4 0h5 M11 4a2 2 0 1 0 0 4 2 2 0 1 0 0-4 M14 16a2 2 0 1 0 0 4 2 2 0 1 0 0-4",
  outward: "M5 19 19 5M6 5h13v13",
  download: "M12 3v12M7 10l5 5 5-5M4 16v5h16v-5",
  down: "M6 9l6 6 6-6",
  dots: "M5 12h.1M12 12h.1M19 12h.1",
  find: "M20.5 20.5 16 16 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0",
  saved: "M6 4Q6 3 7 3H17Q18 3 18 4V21L12 17L6 21Z",
  searches: "M3 7V5q0-2 2-2h5l3 3h6q2 0 2 2v3M3 7v11q0 2 2 2h5M3 9h18 M19 16a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M18 18.5l3.5 3.5",
  applications: "M8 4H5a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3 M9 2h6v5H9z M8 12h8 M8 16h5",
  hiring: "M3 7h18v13H3z M8 7V4h8v3 M3 11q9 5 18 0 M12 12v3",
  place: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  office: "M2 21h20 M4 21V4h10v17 M14 10h6v11 M8 8h2 M8 12h2 M8 16h2",
  filters: "M3 7h5m4 0h9 M3 17h10m4 0h4 M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  compare: "M3 4h7v16H3z M14 4h7v16h-7z",
  pay: "M2 5h20v14H2z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M5 12h.2 M19 12h-.2",
  time: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l3 2",
  laptop: "M4 16V5h16v11M4 16h16l2 3H2zM10 16h4",
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  clear: "M6 6l12 12M18 6 6 18",
  star: "M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.3L12 17.4l-5.6 3 1.1-6.3L3 9.7l6.2-.9z",
  profile: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2a8 6 0 0 1 16 0v2Z",
  plus: "M5 12h14 M12 5v14",
  edit: "M4 16 17 3l4 4L8 20l-5 1z M14 6l4 4",
  lock: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 15v2",
  drafts: "M14 3H4v18h16V9z M14 3v6h6 M8 13h8 M8 17h5",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  previous: "M15 6l-6 6 6 6",
  next: "M9 6l6 6-6 6",
};

export function Icon({ name, filled = false }) {
  return <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill={filled ? "currentColor" : "none"}
    stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
