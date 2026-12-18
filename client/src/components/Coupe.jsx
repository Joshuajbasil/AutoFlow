function Wheel({ x }) {
  return (
    <g transform={`translate(${x} 184)`} strokeWidth=".85">
      <circle r="55" fill="#050f20" stroke="#6997cf" />
      <circle r="51" stroke="#203c60" strokeWidth="3" />
      <circle r="44" fill="#091933" stroke="url(#alloy)" strokeWidth="3" />
      <circle r="33" fill="#243e5c" stroke="#53729c" />
      <circle r="29" stroke="#091a31" strokeWidth="2" strokeDasharray="1 4" />
      <path fill="#287aff" d="M24 -17Q37 -13 32 11L23 15Z" />
      {Array.from({ length: 5 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 72})`}>
          <path fill="url(#alloy)" stroke="#92b7eb" d="M-6 -8L-7 -24 -17 -39 -12 -41 0 -24 12 -41 17 -39 7 -24 6 -8Z" />
          <path d="M0 -11V-22L-12 -39" stroke="#274974" strokeWidth="2" />
        </g>
      ))}
      <circle r="12" fill="#132d50" />
      <circle r="9" stroke="#92b7eb" strokeWidth="2.6" strokeDasharray="2 9.31" />
      <circle r="5" fill="url(#alloy)" />
    </g>
  );
}

export default function Coupe() {
  return (
    <svg className="coupe" viewBox="0 0 760 310" fill="none" stroke="#82b6fa" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <defs>
        <linearGradient id="alloy" x2=".3" y2="1">
          <stop stopColor="#f1faff"/><stop offset=".5" stopColor="#6688b5"/><stop offset="1" stopColor="#c1dcff"/>
        </linearGradient>
        <linearGradient id="bodywork" x2="0" y2="1">
          <stop stopColor="#a4cfff"/><stop offset=".08" stopColor="#447bcb"/>
          <stop offset=".31" stopColor="#124194"/><stop offset=".42" stopColor="#538eef"/>
          <stop offset=".48" stopColor="#2c6cdb"/><stop offset=".57" stopColor="#103d8e"/>
          <stop offset=".8" stopColor="#092453"/><stop offset=".94" stopColor="#265aba"/><stop offset="1" stopColor="#071931"/>
        </linearGradient>
        <linearGradient id="glass" x2=".4" y2="1">
          <stop stopColor="#375d89"/><stop offset=".55" stopColor="#112649"/><stop offset="1" stopColor="#06132b"/>
        </linearGradient>
        <pattern id="grid" width="26" height="26" patternUnits="userSpaceOnUse">
          <path d="M26 0H0V26" strokeOpacity=".13"/>
        </pattern>
        <radialGradient id="shadow">
          <stop stopColor="#020d21"/><stop offset="1" stopColor="#020d21" stopOpacity="0"/>
        </radialGradient>
      </defs>
      <rect width="760" height="310" fill="url(#grid)" stroke="none"/>
      <g opacity=".35" strokeWidth=".8">
        <path strokeDasharray="5 6" d="M0 184H760M0 59H760M170 12V289M588 12V289"/>
        <path d="M0 239H760M170 270H588M164 276l12-12M582 276l12-12"/>
      </g>
      <ellipse cx="380" cy="236" rx="355" ry="16" fill="url(#shadow)" stroke="none"/>
      <path fill="#030d1f" stroke="none" d="M88 193Q170 44 250 185H510Q588 44 670 193L647 210H109Z"/>
      <Wheel x={170}/><Wheel x={588}/>
      {/* Fastback silhouette with circular wheel openings */}
      <path fill="url(#bodywork)" stroke="#c4deff" strokeWidth="1.6" d="M51 128Q46 120 57 119L99 115C158 109 219 66 306 60C397 53 437 71 514 111C568 115 635 118 678 139Q698 149 706 166L710 183L706 201L715 207Q699 212 645 211A62 62 0 1 0 531 211H227A62 62 0 1 0 113 211L68 201Q53 197 46 181L44 161Q44 154 53 147Z"/>
      {/* Greenhouse, pillars and mirror */}
      <path fill="url(#glass)" stroke="#b6d9ff" d="M181 113C236 85 274 69 334 68C405 66 448 88 493 113Q347 119 181 113Z"/>
      <path fill="#07172f" stroke="#436aa1" d="M303 70L283 115H301L312 69ZM462 113L413 79Q436 85 482 113Z"/>
      <path d="M194 111Q238 91 271 83L246 113ZM327 71L312 112 360 71Z" fill="#a1d1ff" opacity=".1" stroke="none"/>
      <path d="M456 118L443 109Q425 109 428 100Q448 96 453 106L451 111 466 118Z" fill="#10306a"/>
      {/* Shoulder highlight, door and rocker */}
      <path d="M61 131C117 122 157 105 230 119S421 138 559 120Q595 117 644 130" stroke="#d0e8ff" strokeWidth="1.3"/>
      <path d="M302 117C291 138 290 175 305 196Q385 199 475 191Q498 162 483 115" stroke="#061d46" strokeWidth="1.5"/>
      <path d="M307 135h28q0 5-7 5h-17Z" fill="#081f48" stroke="#548ace"/>
      <path d="M240 199Q410 185 508 151L490 193Z" fill="#3470d1" stroke="none" opacity=".42"/>
      <path d="M242 202Q424 198 511 182L524 204H238Z" fill="#0c2852" stroke="#598fe1"/>
      <path d="M521 142L505 180 512 177 528 140Z" fill="#07152b" stroke="#487bc1"/>
      {/* Lamps and lower intakes */}
      <path d="M52 132L104 127 91 136 53 141Z" fill="#091b38" stroke="none"/>
      <path d="M54 135L92 131" stroke="#ff8b90" strokeWidth="3"/>
      <path d="M636 135Q682 141 697 157L663 152Z" fill="#0b2242"/>
      <path d="M648 140L664 148 692 154" stroke="#e5faff" strokeWidth="3"/>
      <path d="M708 174L676 169 688 197 706 198M660 169L669 195 661 193 653 169ZM46 174L88 184 96 202 64 194Z" fill="#05162e" stroke="#4876af"/>
      <path d="M652 206L708 204M58 187L78 191M505 112L471 93" stroke="#c9eaff"/>
    </svg>
  );
}
