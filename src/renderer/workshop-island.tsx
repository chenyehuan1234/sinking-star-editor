import React from 'react';

// Each tile is one step on the same isometric lattice as the gold path.
const tiles = [
  [1, 0], [2, 0], [3, 0, 18], [4, 0, 18],
  [0, 1], [1, 1], [2, 1], [3, 1, 9], [4, 1, 9],
  [0, 2], [1, 2], [2, 2], [3, 2], [4, 2],
  [0, 3], [1, 3], [2, 3], [3, 3], [4, 3],
  [1, 4], [2, 4], [3, 4],
];

function Tile({i,j,rise=0}:{i:number;j:number;rise?:number}){
  const depth = 19 + rise + ((i*7 + j*11) % 4)*4;
  return <g transform={`translate(${322+(i-j)*38} ${48+(i+j)*18-rise})`}>
    <path d={`M-38 0L0 18V${18+depth}L-38 ${depth}Z`} fill="url(#ws-west)"/>
    <path d={`M38 0L0 18V${18+depth}L38 ${depth}Z`} fill="url(#ws-east)"/>
    <path d="M-38 0 0 18 38 0v4L0 22-38 4Z" fill="#79b7af" opacity=".27"/>
    <path d="M-37 0 0-17.5 37 0 0 17.5Z" fill={rise?'#6aac9e':['#42777b','#4e8885','#386a71'][(i*2+j)%3]} stroke="#89bbb2" strokeWidth=".8"/>
    <path d="M-30 0 0-14 30 0 0 14Z" fill="none" stroke="#beddd1" opacity=".18"/>
  </g>;
}

// Decorative only. No project data, network artwork or preview renderer required.
export const WorkshopIsland=React.memo(function WorkshopIsland(){
  return <svg className="workshop-island" viewBox="0 0 600 240" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="ws-west" x2="0" y2="1"><stop stopColor="#325960"/><stop offset="1" stopColor="#152c39"/></linearGradient>
      <linearGradient id="ws-east" x2="0" y2="1"><stop stopColor="#263f4f"/><stop offset="1" stopColor="#0e202e"/></linearGradient>
      <linearGradient id="ws-door" x2="0" y2="1"><stop stopColor="#73eeda" stopOpacity=".2"/><stop offset="1" stopColor="#9df9de"/></linearGradient>
      <radialGradient id="ws-light"><stop stopColor="#88ffdd" stopOpacity=".58"/><stop offset="1" stopColor="#54dac1" stopOpacity="0"/></radialGradient>
      <path id="ws-star" d="M0-10 2-2 8 0 2 2 0 10-2 2-8 0-2-2Z"/>
      <g id="ws-rock">
        <path d="M-16 0 0-8 16 0 0 8Z" fill="#699f9e"/>
        <path d="M-16 0 0 8v15L-16 12Z" fill="#315966"/>
        <path d="M16 0 0 8v15L16 13Z" fill="#183342"/>
      </g>
    </defs>
    <g fill="none" stroke="#8bc9be" strokeWidth=".8" opacity=".32" transform="rotate(-12 320 120)">
      <ellipse cx="320" cy="120" rx="265" ry="79"/>
      <ellipse cx="320" cy="120" rx="250" ry="73" strokeDasharray="2 7"/>
      <ellipse cx="320" cy="120" rx="212" ry="112" opacity=".5"/>
      <circle cx="90" cy="81" r="4" fill="#b3ede5"/>
      <circle cx="555" cy="156" r="5"/>
    </g>
    <g fill="#a1e4dc">
      <use href="#ws-star" transform="translate(132 133) scale(.55)"/>
      <use href="#ws-star" transform="translate(351 32) scale(.55)"/>
      <use href="#ws-star" transform="translate(533 121) scale(.65)"/>
      <circle cx="501" cy="38" r="1.5"/><circle cx="163" cy="172" r="1.6"/><circle cx="180" cy="48" r="1.2"/>
      <circle cx="116" cy="92" r="1.1"/><circle cx="312" cy="28" r="1.2"/><circle cx="476" cy="172" r="1.4"/>
    </g>
    <use href="#ws-rock" transform="translate(165 81) scale(.67)"/>
    <use href="#ws-rock" transform="translate(510 150) scale(.84)"/>
    <use href="#ws-rock" transform="translate(269 204) scale(.48)"/>
    <use href="#ws-rock" transform="translate(166 112) scale(.26)"/>
    {tiles.map(([i,j,rise])=><Tile key={i+':'+j} i={i} j={j} rise={rise}/>)}
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d="M246 120 322 156 379 129v-9l38-18v-9l19-9" stroke="#795c41" strokeWidth="6" fill="none"/>
      <path d="M246 120 322 156 379 129v-9l38-18v-9l19-9" stroke="#ffda88" strokeWidth="3" fill="none"/>
      <path d="M222 120 246 109 270 120 246 131Z" fill="#855636" stroke="#f5bb69" strokeWidth="2"/>
      <path d="M230 119 246 112 262 119 246 126Z" fill="#ffe6a0"/>
      <path d="M314 156 322 152 330 156 322 160Z" fill="#fff1b5"/>
      {/* Braced copper crate */}
      <g transform="translate(284 102)" strokeWidth="2">
        <path d="M-25 0 0-12 30 0 0 14Z" fill="#132834" opacity=".55"/>
        <path d="M-24-29 0-18V5L-24-6Z" fill="#c47e43" stroke="#ffc778"/>
        <path d="M24-29 0-18V5L24-6Z" fill="#985536" stroke="#df9356"/>
        <path d="M0-18-24-29 0-40 24-29Z" fill="#ecac5c" stroke="#ffe3a3"/>
        <path d="M-20-24-4 0M-20-10-4-16M4-16 20-10M4 0 20-24" fill="none" stroke="#ffcc7d" strokeWidth="3"/>
        <path d="M-14-31 6-23M-6-35 14-27" stroke="#ffde93"/>
      </g>
      {/* Portal on the raised northeast step */}
      <circle cx="438" cy="61" r="64" fill="url(#ws-light)"/>
      <path d="M412 92V49Q412 35 425 29L458 14 466 18V77L459 80V25L424 42V96Z" fill="#284354" stroke="#73afa7" strokeWidth="1.5"/>
      <path d="M420 95V51Q420 40 431 35L466 18V77L459 80V29L433 41Q427 44 427 52V92Z" fill="#8acabd"/>
      <path d="M427 93V52Q427 44 433 41L459 29V78Z" fill="url(#ws-door)" stroke="#c2fff1" strokeWidth="2"/>
      <path d="M429 94 459 80 451 76 421 90Z" fill="#c1fff1" opacity=".7"/>
      <use href="#ws-star" x="443" y="60" fill="#f5fff7"/>
    </g>
    <path d="M314 2 213 66 277 31Z" fill="#ffd885" opacity=".18"/>
    <path d="M286 22 213 66" stroke="#ffdf9c" opacity=".8"/>
    <use href="#ws-star" x="213" y="66" fill="#ffe2a3"/>
    <use href="#ws-star" transform="translate(384 180) scale(.68)" fill="#ffdc93"/>
  </svg>;
});
