// Shared by the baseline and future hill-climbing reports. Each point must come
// from a measured run, with acceptance recorded independently from presentation.
const escape = (value) => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const percent = (value) => `${(value * 100).toFixed(1)}%`;
const seconds = (value) => `${(value / 1000).toFixed(2)} s`;
const usd = (value) => `$${value.toFixed(4)}`;

export function renderTrajectory(profile, points) {
  const panels = [
    {name:"Trial success",field:"passRate",format:percent,floor:0,ceiling:1},
    {name:"Pass³",field:"pass3",format:percent,floor:0,ceiling:1},
    {name:"Completion p95",field:"completionP95Ms",format:seconds},
    {name:"Est. USD / success",field:"costPerPassUsd",format:usd},
  ];
  function panel({name,field,format,floor=0,ceiling}, index) {
    const left = 32 + (index % 2) * 426;
    const top = 100 + Math.floor(index / 2) * 183;
    const values = points.map((point) => point[field]).filter(Number.isFinite);
    const max = ceiling ?? Math.max(0.00001,...values) * 1.12;
    const x = (i) => points.length < 2 ? 57 : 52 + 324 * i / (points.length-1);
    const y = (value) => 117 - 65 * (value-floor) / (max-floor);
    const path = points.flatMap((point,i) => Number.isFinite(point[field]) && point.decision !== "rejected"
      ? [`${x(i)},${y(point[field])}`] : []).join(" ");
    const marks = points.flatMap((point,i) => {
      const value = point[field];
      if (!Number.isFinite(value)) return [];
      const horizontal = x(i);
      const vertical = y(value);
      const fill = point.decision === "rejected" ? "#9d958a" : "#97523d";
      const label = points.length <= 5 || i === points.length - 1;
      return [`<circle cx="${horizontal}" cy="${vertical}" r="5" fill="${fill}">
        <title>${escape(point.label)} · ${escape(point.decision)} · ${escape(format(value))}</title>
      </circle>`, ...(label ? [`<text x="${horizontal}" y="${vertical-9}" text-anchor="middle" font-size="12" font-weight="700">${escape(format(value))}</text>
        <text x="${horizontal}" y="141" text-anchor="middle" font-size="10">${escape(point.label)}</text>`] : [])];
    });
    return `<g transform="translate(${left},${top})">
      <rect width="410" height="165" rx="10" fill="#fffdf8" stroke="#d7d0c6"/>
      <text x="20" y="29" font-size="14" font-weight="700">${escape(name)}</text>
      <path d="M38 117 H385" stroke="#c5bbb1" fill="none"/>
      <polyline points="${path}" fill="none" stroke="#97523d" stroke-width="2"/>
      ${marks.join("\n")}
      ${points.length === 1 ? '<text x="384" y="141" text-anchor="end" font-size="10">Candidate iterations →</text>' : ""}
    </g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="480" viewBox="0 0 900 480" role="img" aria-labelledby="title desc">
  <title id="title">MASIL WebMCP optimization trajectory</title>
  <desc id="desc">${points.length} measured points. Rejected iterations are gray. The line connects retained measurements.</desc>
  <rect width="900" height="480" fill="#f4f1ea"/>
  <g font-family="system-ui, sans-serif" fill="#201d1a">
    <text x="32" y="46" font-size="25" font-weight="700">MASIL WebMCP · Hill-climbing track</text>
    <text x="32" y="72" font-size="13">${escape(profile)}</text>
    ${panels.map(panel).join("\n")}
  </g>
</svg>
`;
}
