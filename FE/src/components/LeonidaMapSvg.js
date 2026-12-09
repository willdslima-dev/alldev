// High-resolution vector cartography generator for the State of Leonida (2000 x 2000 coordinate system)
// Note: Leaflet CRS.Simple maps [lat, lng] -> [y, x] where y=0 is South (bottom) and y=2000 is North (top).
// In SVG, y=0 is top (North) and y=2000 is bottom (South), so svgY = 2000 - mapY.

const THEMES = {
  atlas: {
    oceanDeep: '#4a89bd',
    oceanMid: '#5c9ed4',
    oceanShallow: '#7ec0ee',
    reef: '#96d2f7',
    landBase: '#e8e2d0',
    kalagaForest: '#b8cfa6',
    kalagaPeak: '#9fb98c',
    grassriversSwamp: '#bdd1b3',
    grassriversMarsh: '#9ec2a8',
    ambrosiaFields: '#dfd9b8',
    urbanFill: '#d4cec0',
    urbanBlock: '#c4bdb0',
    sandBeach: '#f5e7c4',
    parkGreen: '#b5d69c',
    runway: '#9aa0a6',
    coastStroke: '#6b7d8c',
    highwayStroke: '#f59e0b',
    highwayCase: '#b45309',
    arterialStroke: '#ffffff',
    arterialCase: '#9ca3af',
    localRoad: '#bab4a6',
    bridgeDeck: '#fde68a',
    waterLabel: '#2c5e8a',
    regionLabel: '#1f2937',
    subLabel: '#4b5563',
    gridLine: 'rgba(255,255,255,0.14)'
  },
  satellite: {
    oceanDeep: '#091e36',
    oceanMid: '#0e2f4f',
    oceanShallow: '#155270',
    reef: '#1e788f',
    landBase: '#2d4a28',
    kalagaForest: '#1d381b',
    kalagaPeak: '#3b4a34',
    grassriversSwamp: '#1e3b2b',
    grassriversMarsh: '#163832',
    ambrosiaFields: '#445c2b',
    urbanFill: '#4a4e54',
    urbanBlock: '#5d6269',
    sandBeach: '#c9b98b',
    parkGreen: '#2c5926',
    runway: '#6e737b',
    coastStroke: '#1a3c4a',
    highwayStroke: '#f59e0b',
    highwayCase: '#451a03',
    arterialStroke: '#cbd5e1',
    arterialCase: '#334155',
    localRoad: '#717882',
    bridgeDeck: '#fbbf24',
    waterLabel: '#7dd3fc',
    regionLabel: '#f8fafc',
    subLabel: '#cbd5e1',
    gridLine: 'rgba(255,255,255,0.06)'
  },
  dark: {
    oceanDeep: '#0b0e14',
    oceanMid: '#0f141d',
    oceanShallow: '#141c29',
    reef: '#192536',
    landBase: '#1b202b',
    kalagaForest: '#172324',
    kalagaPeak: '#1f2c2e',
    grassriversSwamp: '#162229',
    grassriversMarsh: '#13262f',
    ambrosiaFields: '#1f2430',
    urbanFill: '#252b3b',
    urbanBlock: '#2e364a',
    sandBeach: '#2c3344',
    parkGreen: '#1c2e2a',
    runway: '#394256',
    coastStroke: '#334155',
    highwayStroke: '#ff4d9d',
    highwayCase: '#591636',
    arterialStroke: '#00e5ff',
    arterialCase: '#0e4854',
    localRoad: '#384156',
    bridgeDeck: '#ff85bd',
    waterLabel: '#38bdf8',
    regionLabel: '#f8fafc',
    subLabel: '#94a3b8',
    gridLine: 'rgba(56,189,248,0.06)'
  }
};

function generateGridBlocks(x0, y0, cols, rows, w, h, gap, fill, rx = 2) {
  let rects = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * (w + gap);
      const y = y0 + r * (h + gap);
      rects += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" opacity="0.85"/>`;
    }
  }
  return rects;
}

export function buildLeonidaSvgDataUrl(style = 'atlas') {
  const t = THEMES[style] || THEMES.atlas;

  // Urban block grids (in SVG coordinates: y=0 North, y=2000 South)
  // Vice City Downtown & Little Cuba: x=1310..1455, svgY=1160..1420 (mapY=580..840)
  const viceDowntownBlocks = generateGridBlocks(1320, 1175, 7, 11, 15, 18, 5, t.urbanBlock);
  // Vice Beach Barrier Island: x=1535..1582, svgY=1160..1440 (mapY=560..840)
  const viceBeachBlocks = generateGridBlocks(1542, 1175, 2, 13, 14, 16, 5, t.urbanBlock);
  // Port Gellhorn Grid: x=505..670, svgY=930..1125 (mapY=875..1070)
  const gellhornBlocks = generateGridBlocks(520, 945, 7, 8, 16, 17, 6, t.urbanBlock);
  // Ambrosia Town Grid: x=1065..1160, svgY=840..930 (mapY=1070..1160)
  const ambrosiaBlocks = generateGridBlocks(1072, 848, 4, 4, 16, 15, 6, t.urbanBlock);

  let coordGrid = '';
  for (let i = 200; i < 2000; i += 200) {
    coordGrid += `<line x1="${i}" y1="0" x2="${i}" y2="2000" stroke="${t.gridLine}" stroke-width="1" stroke-dasharray="6 6"/>`;
    coordGrid += `<line x1="0" y1="${i}" x2="2000" y2="${i}" stroke="${t.gridLine}" stroke-width="1" stroke-dasharray="6 6"/>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2000 2000" width="2000" height="2000">
  <defs>
    <radialGradient id="oceanGrad" cx="50%" cy="50%" r="70%">
      <stop offset="0%" stop-color="${t.oceanMid}"/>
      <stop offset="100%" stop-color="${t.oceanDeep}"/>
    </radialGradient>
    <pattern id="marshDots" width="32" height="32" patternUnits="userSpaceOnUse">
      <circle cx="8" cy="10" r="2" fill="${t.oceanShallow}" opacity="0.45"/>
      <circle cx="22" cy="24" r="2.5" fill="${t.oceanShallow}" opacity="0.35"/>
      <path d="M13 18h8M4 27h6" stroke="${t.kalagaPeak}" stroke-width="1.2" opacity="0.5"/>
    </pattern>
    <pattern id="farmPattern" width="48" height="36" patternUnits="userSpaceOnUse">
      <rect x="2" y="2" width="20" height="14" fill="${t.parkGreen}" opacity="0.28"/>
      <rect x="25" y="2" width="20" height="14" fill="${t.landBase}" opacity="0.32"/>
      <rect x="2" y="19" width="20" height="14" fill="${t.landBase}" opacity="0.25"/>
      <rect x="25" y="19" width="20" height="14" fill="${t.kalagaForest}" opacity="0.22"/>
    </pattern>
    <filter id="softGlow" x="-5%" y="-5%" width="110%" height="110%">
      <feDropShadow dx="0" dy="0" stdDeviation="6" flood-color="${t.oceanShallow}" flood-opacity="0.55"/>
    </filter>
  </defs>

  <!-- Deep Ocean Base -->
  <rect width="2000" height="2000" fill="url(#oceanGrad)"/>
  ${coordGrid}

  <!-- Shallow Coastal Shelf & Reefs -->
  <path d="M320,160 L1530,150 L1660,550 L1685,1050 L1660,1510 L1340,1740 L920,1890 L530,1920 L430,1850 L620,1740 L790,1590 L700,1420 L490,1240 L410,980 L450,720 L340,460 Z"
        fill="${t.oceanShallow}" opacity="0.55" filter="url(#softGlow)"/>

  <!-- Keys Coral Reef Shelf -->
  <path d="M1340,1540 Q1140,1730 830,1845 Q650,1895 515,1885 Q485,1850 545,1815 Q820,1755 1060,1615 Q1210,1520 1310,1485 Z"
        fill="${t.reef}" opacity="0.65"/>

  <!-- MAINLAND LEONIDA PENINSULA -->
  <path d="M380,210
           L820,175 L1240,185 L1475,235
           L1555,470 L1585,780 L1540,1040
           L1480,1135 L1468,1280 L1455,1455
           L1355,1545 L1220,1565 L1065,1555
           L935,1510 L835,1405 L765,1275
           L665,1205 L545,1165 L478,1085
           L462,965 L525,905 L595,935
           L625,885 L555,830 L488,750
           L495,595 L435,455 L365,335 Z"
        fill="${t.landBase}" stroke="${t.coastStroke}" stroke-width="3" stroke-linejoin="round"/>

  <!-- BIOME 1: MOUNT KALAGA NATIONAL PARK (North: svgY 180..540 -> mapY 1460..1820) -->
  <path d="M385,215 L820,180 L1240,190 L1470,240 L1525,440 L1320,515 L1030,535 L720,510 L460,475 L370,335 Z"
        fill="${t.kalagaForest}"/>
  <!-- Mountain Ridges / Topographic Contours -->
  <path d="M510,275 Q720,225 940,265 Q1160,220 1370,285 Q1410,365 1270,415 Q1020,445 780,415 Q560,395 510,275 Z"
        fill="${t.kalagaPeak}" opacity="0.72"/>
  <path d="M630,305 Q810,265 980,295 Q1140,265 1250,315 Q1220,370 1030,385 Q820,380 630,305 Z"
        fill="${t.landBase}" opacity="0.38" stroke="${t.coastStroke}" stroke-width="1.2" stroke-dasharray="5 4"/>
  <!-- Kalaga Peaks Triangles -->
  <polygon points="780,295 794,270 808,295" fill="${t.regionLabel}" opacity="0.45"/>
  <polygon points="1095,290 1112,260 1129,290" fill="${t.regionLabel}" opacity="0.45"/>
  <polygon points="945,330 958,308 971,330" fill="${t.regionLabel}" opacity="0.4"/>

  <!-- BIOME 2: AMBROSIA HEARTLAND & FARMLANDS (Central: svgY 560..1120 -> mapY 880..1440) -->
  <path d="M740,565 L1390,555 L1460,980 L1290,1115 L845,1105 L710,890 Z"
        fill="${t.ambrosiaFields}"/>
  <path d="M760,585 L1375,575 L1440,965 L1275,1095 L865,1085 L730,880 Z"
        fill="url(#farmPattern)"/>

  <!-- BIOME 3: GRASSRIVERS WETLANDS (South / SW: svgY 1140..1555 -> mapY 445..860) -->
  <path d="M775,1265 L980,1155 L1265,1175 L1285,1495 L1215,1560 L1065,1550 L935,1505 L835,1400 Z"
        fill="${t.grassriversSwamp}"/>
  <path d="M790,1275 L985,1170 L1255,1190 L1275,1485 L1205,1545 L1065,1538 L945,1495 L848,1392 Z"
        fill="url(#marshDots)"/>
  <!-- Braided Swamp Channels in Grassrivers -->
  <path d="M980,1040 Q940,1220 885,1385 M1055,1055 Q1035,1275 985,1495 M1135,1050 Q1145,1295 1115,1540 M915,1285 Q1055,1335 1235,1310"
        fill="none" stroke="${t.oceanShallow}" stroke-width="5" stroke-linecap="round" opacity="0.75"/>

  <!-- LAKE LEONIDA (Central Great Lake: x=890..1130, svgY=780..1045 -> mapY=955..1220) -->
  <path d="M925,795 Q1035,755 1115,825 Q1165,915 1110,1005 Q1035,1065 935,1025 Q865,955 885,865 Q895,815 925,795 Z"
        fill="${t.oceanShallow}" stroke="${t.coastStroke}" stroke-width="2.5"/>
  <path d="M955,835 Q1030,805 1080,855 Q1110,915 1075,975 Q1020,1015 960,985 Q915,935 955,835 Z"
        fill="${t.oceanMid}" opacity="0.55"/>

  <!-- Rivers connecting Lake Leonida & Mount Kalaga to Coasts -->
  <!-- Kalaga North River into Lake Leonida -->
  <path d="M955,315 Q995,455 965,585 Q945,695 985,785"
        fill="none" stroke="${t.oceanShallow}" stroke-width="8" stroke-linecap="round"/>
  <!-- Caloosa West River from Lake Leonida to Port Gellhorn Bay -->
  <path d="M885,920 Q765,940 695,910 Q635,895 595,915"
        fill="none" stroke="${t.oceanShallow}" stroke-width="10" stroke-linecap="round"/>
  <!-- St. Lucie East Canal from Lake Leonida to Atlantic -->
  <path d="M1135,895 Q1315,875 1565,860"
        fill="none" stroke="${t.oceanShallow}" stroke-width="7" stroke-linecap="round"/>

  <!-- URBAN ZONE 1: PORT GELLHORN (West Coast Bay: x=475..695, svgY=910..1155 -> mapY=845..1090) -->
  <path d="M478,965 L530,912 L605,942 L685,935 L695,1125 L555,1158 L482,1085 Z"
        fill="${t.urbanFill}"/>
  ${gellhornBlocks}
  <!-- Port Gellhorn Cargo Piers -->
  <path d="M465,1010 L505,1010 L505,1026 L465,1026 Z M462,1042 L505,1042 L505,1058 L462,1058 Z M468,1074 L508,1074 L508,1090 L468,1090 Z"
        fill="${t.runway}"/>
  <!-- Port Gellhorn Airfield & Raceway -->
  <rect x="625" y="1085" width="75" height="12" rx="2" fill="${t.runway}" transform="rotate(-12 660 1090)"/>
  <ellipse cx="665" cy="905" rx="28" ry="15" fill="none" stroke="${t.runway}" stroke-width="6"/>

  <!-- URBAN ZONE 2: AMBROSIA TOWN -->
  <rect x="1062" y="838" width="106" height="96" rx="8" fill="${t.urbanFill}"/>
  ${ambrosiaBlocks}
  <!-- Ambrosia Cropduster Strip -->
  <rect x="1195" y="880" width="62" height="9" rx="2" fill="${t.runway}"/>

  <!-- URBAN ZONE 3: VICE CITY METROPOLITAN AREA (SE Mainland + Islands + Vice Beach) -->
  <!-- Mainland Vice City (Downtown, Little Cuba, Viceport, VCIA) -->
  <path d="M1285,1125 L1480,1125 L1468,1310 L1455,1455 L1355,1530 L1285,1465 Z"
        fill="${t.urbanFill}"/>
  ${viceDowntownBlocks}

  <!-- VCIA (Vice City International Airport: x=1235..1315, svgY=1255..1335 -> mapY=665..745) -->
  <rect x="1225" y="1248" width="92" height="86" rx="6" fill="${t.urbanBlock}"/>
  <line x1="1235" y1="1268" x2="1308" y2="1268" stroke="${t.runway}" stroke-width="8"/>
  <line x1="1235" y1="1312" x2="1308" y2="1312" stroke="${t.runway}" stroke-width="8"/>
  <line x1="1248" y1="1260" x2="1298" y2="1322" stroke="${t.runway}" stroke-width="7"/>

  <!-- Viceport Container Docks -->
  <path d="M1458,1365 L1498,1365 L1498,1385 L1458,1385 Z M1455,1398 L1502,1398 L1502,1418 L1455,1418 Z"
        fill="${t.runway}"/>

  <!-- VICE BAY ISLANDS (Prawn Island, Venetian Islands, Starfish Island) -->
  <!-- Prawn Island (North Bay: x=1498, svgY=1185 -> mapY=815) -->
  <ellipse cx="1500" cy="1185" rx="18" ry="14" fill="${t.urbanFill}" stroke="${t.coastStroke}" stroke-width="1.5"/>
  <!-- Venetian Chain (Mid Bay: svgY=1255 -> mapY=745) -->
  <ellipse cx="1490" cy="1255" rx="12" ry="9" fill="${t.parkGreen}" stroke="${t.coastStroke}" stroke-width="1.2"/>
  <ellipse cx="1515" cy="1255" rx="13" ry="9" fill="${t.urbanFill}" stroke="${t.coastStroke}" stroke-width="1.2"/>
  <!-- Starfish Island (South Bay Mansions: x=1502, svgY=1315 -> mapY=685) -->
  <ellipse cx="1502" cy="1315" rx="22" ry="15" fill="${t.parkGreen}" stroke="${t.coastStroke}" stroke-width="1.5"/>

  <!-- VICE BEACH BARRIER ISLAND (North Beach, Mid Beach, Ocean Beach, South Pointe: x=1532..1602, svgY=1095..1455 -> mapY=545..905) -->
  <!-- Golden Sand Strip -->
  <path d="M1552,1085 Q1608,1185 1602,1325 Q1596,1415 1575,1462 L1556,1458 L1562,1090 Z"
        fill="${t.sandBeach}"/>
  <!-- Barrier Island Urban Land -->
  <path d="M1536,1095 L1578,1095 Q1592,1245 1584,1445 L1555,1460 L1534,1435 Q1540,1275 1536,1095 Z"
        fill="${t.urbanFill}" stroke="${t.coastStroke}" stroke-width="2"/>
  ${viceBeachBlocks}
  <!-- East Coast Sandy Beaches North of Vice City -->
  <path d="M1555,480 L1595,780 L1552,1040 L1538,1035 L1576,780 L1542,485 Z"
        fill="${t.sandBeach}" opacity="0.85"/>

  <!-- LEONIDA KEYS ARCHIPELAGO (6 Islands curving SW from svgY=1555 to svgY=1870 -> mapY=130..445) -->
  <!-- Key Largo / Gator Key (x=1295..1345, svgY=1565..1635 -> mapY=365..435) -->
  <path d="M1335,1558 Q1352,1595 1305,1642 Q1278,1648 1272,1625 Q1298,1582 1335,1558 Z"
        fill="${t.parkGreen}" stroke="${t.coastStroke}" stroke-width="2"/>
  <!-- Islamorada / Coral Key (x=1175..1235, svgY=1660..1710 -> mapY=290..340) -->
  <path d="M1238,1658 Q1215,1698 1168,1715 Q1152,1702 1172,1678 Q1208,1655 1238,1658 Z"
        fill="${t.sandBeach}" stroke="${t.coastStroke}" stroke-width="2"/>
  <!-- MarathonKey (x=1020..1105, svgY=1730..1775 -> mapY=225..270) -->
  <path d="M1108,1728 Q1065,1768 1008,1778 Q998,1760 1025,1742 Q1072,1722 1108,1728 Z"
        fill="${t.urbanFill}" stroke="${t.coastStroke}" stroke-width="2"/>
  <!-- Big Pine / Bahia Key (x=835..905, svgY=1795..1835 -> mapY=165..205) -->
  <path d="M908,1792 Q878,1832 828,1838 Q815,1818 842,1798 Q878,1785 908,1792 Z"
        fill="${t.parkGreen}" stroke="${t.coastStroke}" stroke-width="2"/>
  <!-- Boca Chica Naval Key (x=695..755, svgY=1830..1860 -> mapY=140..170) -->
  <ellipse cx="725" cy="1845" rx="32" ry="15" fill="${t.landBase}" stroke="${t.coastStroke}" stroke-width="2"/>
  <!-- Sunset Key / Key West Hub (x=535..635, svgY=1835..1882 -> mapY=118..165) -->
  <path d="M638,1838 Q605,1882 538,1878 Q518,1858 542,1835 Q592,1822 638,1838 Z"
        fill="${t.urbanFill}" stroke="${t.coastStroke}" stroke-width="2.2"/>

  <!-- BRIDGES & CAUSEWAYS -->
  <!-- Vice Bay Bridges (North Causeway, Venetian Causeway, MacArthur / Starfish Causeway, Rickenbacker) -->
  <line x1="1472" y1="1185" x2="1540" y2="1185" stroke="${t.bridgeDeck}" stroke-width="6"/>
  <line x1="1468" y1="1255" x2="1540" y2="1255" stroke="${t.bridgeDeck}" stroke-width="5"/>
  <line x1="1465" y1="1315" x2="1542" y2="1315" stroke="${t.bridgeDeck}" stroke-width="7"/>
  <line x1="1452" y1="1425" x2="1552" y2="1445" stroke="${t.bridgeDeck}" stroke-width="5"/>

  <!-- US-1 Overseas Highway Bridges connecting Leonida Keys (incl. Seven Mile Bridge!) -->
  <path d="M1345,1530 L1315,1585 L1280,1638 L1225,1668 L1172,1708 L1098,1738 L1012,1770 L898,1802 L832,1825 L752,1844 L695,1848 L628,1852 L555,1860"
        fill="none" stroke="${t.bridgeDeck}" stroke-width="6.5" stroke-linecap="round"/>

  <!-- SECONDARY ARTERIAL ROADS -->
  <g fill="none" stroke="${t.arterialCase}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round">
    <!-- Route 27 Heartland Loop around Lake Leonida -->
    <path d="M960,515 L885,785 L845,965 L935,1095 L1295,1215"/>
    <path d="M960,515 L1145,765 L1185,965 L1115,1095"/>
    <!-- Kalaga Scenic Mountain Pass -->
    <path d="M445,355 Q745,275 1035,345 Q1285,285 1475,385"/>
    <!-- Port Gellhorn to Ambrosia Crossroad -->
    <path d="M585,985 L855,965 L1185,945 L1535,965"/>
    <!-- Grassrivers Tamiami Trail -->
    <path d="M795,1255 Q1045,1375 1335,1385"/>
  </g>
  <g fill="none" stroke="${t.arterialStroke}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
    <path d="M960,515 L885,785 L845,965 L935,1095 L1295,1215"/>
    <path d="M960,515 L1145,765 L1185,965 L1115,1095"/>
    <path d="M445,355 Q745,275 1035,345 Q1285,285 1475,385"/>
    <path d="M585,985 L855,965 L1185,945 L1535,965"/>
    <path d="M795,1255 Q1045,1375 1335,1385"/>
  </g>

  <!-- INTERSTATE HIGHWAYS (I-95 East Coast, I-75 West Coast & Alligator Alley, SR-836 VCIA Expy) -->
  <g fill="none" stroke="${t.highwayCase}" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round">
    <!-- I-95 Atlantic Corridor -->
    <path d="M1435,235 L1505,535 L1525,845 L1445,1095 L1415,1285 L1365,1495"/>
    <!-- I-75 West Coast & Crosstown Alligator Alley -->
    <path d="M495,255 L545,545 L565,785 L595,985 L645,1135 L845,1235 L1145,1255 L1415,1285"/>
    <!-- Vice Beach Ocean Drive / Collins Ave -->
    <path d="M1558,1110 Q1568,1275 1560,1445"/>
  </g>
  <g fill="none" stroke="${t.highwayStroke}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M1435,235 L1505,535 L1525,845 L1445,1095 L1415,1285 L1365,1495"/>
    <path d="M495,255 L545,545 L565,785 L595,985 L645,1135 L845,1235 L1145,1255 L1415,1285"/>
    <path d="M1558,1110 Q1568,1275 1560,1445"/>
  </g>

  <!-- CARTOGRAPHIC TYPOGRAPHY & HIGHWAY SHIELDS -->
  <g font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" text-anchor="middle" pointer-events="none">
    <!-- Ocean & Water Labels -->
    <text x="1790" y="920" fill="${t.waterLabel}" font-size="28" font-style="italic" font-weight="600" letter-spacing="6" opacity="0.72">ATLANTIC OCEAN</text>
    <text x="235" y="1280" fill="${t.waterLabel}" font-size="28" font-style="italic" font-weight="600" letter-spacing="6" opacity="0.72">GULF OF LEONIDA</text>
    <text x="1005" y="915" fill="${t.waterLabel}" font-size="17" font-style="italic" font-weight="700" letter-spacing="2">LAKE LEONIDA</text>
    <text x="1502" y="1380" fill="${t.waterLabel}" font-size="11" font-style="italic" font-weight="600">VICE BAY</text>
    <text x="980" y="1690" fill="${t.waterLabel}" font-size="16" font-style="italic" font-weight="600" letter-spacing="3" opacity="0.75">FLORIDA STRAITS</text>

    <!-- Major Region Labels -->
    <text x="955" y="385" fill="${t.regionLabel}" font-size="24" font-weight="800" letter-spacing="5" opacity="0.88">MOUNT KALAGA</text>
    <text x="955" y="410" fill="${t.subLabel}" font-size="13" font-weight="700" letter-spacing="3" opacity="0.8">NATIONAL PARK</text>

    <text x="1145" y="725" fill="${t.regionLabel}" font-size="23" font-weight="800" letter-spacing="5" opacity="0.88">AMBROSIA</text>
    <text x="1145" y="748" fill="${t.subLabel}" font-size="12" font-weight="600" letter-spacing="2.5" opacity="0.78">HEARTLAND COUNTY</text>

    <text x="590" y="1035" fill="${t.regionLabel}" font-size="21" font-weight="800" letter-spacing="3.5" opacity="0.92">PORT GELLHORN</text>

    <text x="1045" y="1415" fill="${t.regionLabel}" font-size="22" font-weight="800" letter-spacing="5" opacity="0.88">GRASSRIVERS</text>
    <text x="1045" y="1438" fill="${t.subLabel}" font-size="12" font-weight="600" letter-spacing="2.5" opacity="0.78">EVERGLADE WETLANDS</text>

    <text x="1395" y="1235" fill="${t.regionLabel}" font-size="25" font-weight="800" letter-spacing="4" opacity="0.95">VICE CITY</text>
    <text x="1638" y="1285" fill="${t.subLabel}" font-size="13" font-weight="700" letter-spacing="2">VICE BEACH</text>
    <text x="1638" y="1415" fill="${t.subLabel}" font-size="12" font-weight="700" letter-spacing="1.5">OCEAN BEACH</text>
    <text x="1350" y="1355" fill="${t.subLabel}" font-size="12" font-weight="700" letter-spacing="1.5">LITTLE CUBA</text>
    <text x="1268" y="1238" fill="${t.subLabel}" font-size="11" font-weight="700" letter-spacing="1.5">VCIA AIRPORT</text>
    <text x="1410" y="1445" fill="${t.subLabel}" font-size="11" font-weight="700" letter-spacing="1.5">VICEPORT</text>

    <text x="895" y="1755" fill="${t.regionLabel}" font-size="20" font-weight="800" letter-spacing="4" opacity="0.9">LEONIDA KEYS</text>
    <text x="585" y="1905" fill="${t.subLabel}" font-size="12" font-weight="700" letter-spacing="2">SUNSET KEY</text>
    <text x="1355" y="1625" fill="${t.subLabel}" font-size="12" font-weight="700" letter-spacing="1.5">GATOR KEY</text>

    <!-- Highway Badges -->
    <g transform="translate(1512,690)">
      <rect x="-20" y="-11" width="40" height="22" rx="5" fill="#1d4ed8" stroke="#ffffff" stroke-width="1.5"/>
      <text y="4" fill="#ffffff" font-size="11" font-weight="800">I-95</text>
    </g>
    <g transform="translate(556,670)">
      <rect x="-20" y="-11" width="40" height="22" rx="5" fill="#1d4ed8" stroke="#ffffff" stroke-width="1.5"/>
      <text y="4" fill="#ffffff" font-size="11" font-weight="800">I-75</text>
    </g>
    <g transform="translate(1015,1248)">
      <rect x="-20" y="-11" width="40" height="22" rx="5" fill="#1d4ed8" stroke="#ffffff" stroke-width="1.5"/>
      <text y="4" fill="#ffffff" font-size="11" font-weight="800">I-75</text>
    </g>
    <g transform="translate(955,1788)">
      <rect x="-22" y="-11" width="44" height="22" rx="5" fill="#f8fafc" stroke="#0f172a" stroke-width="1.5"/>
      <text y="4" fill="#0f172a" font-size="11" font-weight="800">US-1</text>
    </g>
    <g transform="translate(865,865)">
      <rect x="-22" y="-11" width="44" height="22" rx="5" fill="#f8fafc" stroke="#0f172a" stroke-width="1.5"/>
      <text y="4" fill="#0f172a" font-size="11" font-weight="800">RT 27</text>
    </g>
  </g>
</svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
