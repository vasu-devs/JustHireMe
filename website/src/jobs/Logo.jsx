import React from "react";

// The pigeon and his job application. The sheet he carries is the one part that takes a colour.
export function Logo() {
  return <>
    <svg className="bird" viewBox="0 0 114 115.5" strokeWidth="3.6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M41 90L37 110 50 113M37 110L33 114M66 92L68 111 83 109M68 111L64 115" />
      <path fill="#fff" d="M4 77L25 79C40 71 33 58 43 35C49 19 61 13 76 17C92 21 89 36 80 42L69 45C59 56 92 71 76 91C64 106 34 97 23 89L3 92 15 83Z" />
      <path d="M51 24Q48 14 34 16M55 20Q49 5 39 8M59 18Q57 5 63 3M44 40L36 49 41 48 35 59" />
      <path fill="currentColor" d="M42 45Q53 55 68 47L69 54Q57 62 39 54Z" />
      <path fill="#fff" d="M83 33Q98 34 101 44L83 42 77 39Z" />
      <path d="M56 30L78 32M59 31C57 44 76 45 77 32M55 39Q57 44 63 45" strokeWidth="2.8" />
      <path d="M70 33L69 36" strokeWidth="6.3" />
      <path className="application" d="M64 65L76 55 110 59 103 104 59 99Z" />
      <path d="M64 65L76 67 76 55M83 66L100 68" strokeWidth="4" />
      <path d="M77 75L100 78M75 81L98 84M84 88L94 90" strokeWidth="2.6" />
      <path fill="currentColor" d="M29 79Q34 60 46 62C56 61 50 81 78 79Q83 85 73 87Q77 92 65 92C43 93 33 83 29 79Z" />
      <path d="M37 72L41 78M42 70L47 77M48 71L53 77" stroke="#fff" strokeWidth="2" />
    </svg>
    <svg className="lettering" viewBox="59 12 192 38" fill="currentColor" role="img" aria-label="JustHireMe">
      <g transform="translate(60 13) scale(.95 1)" fillRule="evenodd">
        <path d="M2 1 16 0 16 25Q16 35 7 35Q-1 35 0 22L6 22Q6 29 8 29Q10 29 9 7L2 7ZM18 1 25 0 25 26Q25 30 28 28L29 1 35 1 35 26Q35 35 26 35Q18 35 18 26ZM53 11 47 11Q47 4 44 7C41 13 54 16 53 26Q53 35 44 35Q36 35 37 23L43 23Q43 31 46 28C49 22 36 18 37 9Q37 0 45 0Q54 -1 53 11ZM54 1 71 0 71 7 66 7 67 34 59 35 60 7 54 8ZM79 1 86 0 86 14 90 13 90 1 97 1 96 34 89 35 90 20 86 20 86 34 79 34ZM99 1 106 0 106 34 99 35ZM108 0 116 0Q126 0 125 11Q125 17 122 19L126 34 119 35 116 21 115 21 115 34 108 34ZM115 6V15Q119 16 118 10Q118 6 115 6" />
        {[0, 47].map(x => <path key={x} transform={`translate(${x} 0)`} d="M127 1 141 0 141 7 134 7 134 14 140 13 140 20 134 20 134 28 141 27 141 34 127 35Z" />)}
        <path d="M149 34 150 1 157 0 161 15 165 1 172 0 172 34 166 35 166 17 162 28 159 28 155 17 155 34Z" />
        <circle cx="194" cy="31" r="4.2" />
      </g>
    </svg>
  </>;
}

// He hops when a job is kept, and his sheet takes that job's colour.
export function hop() {
  const bird = document.querySelector(".head .bird"), from = document.querySelector(".over, .job[data-on]");
  if (!bird) return;
  bird.style.setProperty("--sheet", from?.style.getPropertyValue("--k") || "#43b0ff");
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    bird.animate([{ transform:"none" }, { transform:"translateY(-5px) rotate(-4deg)" }, { transform:"none" }], { duration:380, easing:"ease-out" });
}
