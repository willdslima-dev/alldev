// Complete GTA VI — State of Leonida Interactive Map Dataset (MapGenie Structure)
// Coordinate System: [mapY, mapX] in [0..2000, 0..2000], where mapY = 2000 - svgY.

export const MAP_BOUNDS = [
  [0, 0],
  [2000, 2000]
];

export const REGIONS = [
  {
    id: 'all',
    name: 'Full Leonida Map',
    subtitle: 'All 6 Counties & Regions',
    center: [920, 1060],
    zoom: 0
  },
  {
    id: 'vice-city',
    name: 'Vice City',
    subtitle: 'Ocean Beach, Downtown, Viceport & Islands',
    center: [695, 1455],
    zoom: 2
  },
  {
    id: 'leonida-keys',
    name: 'Leonida Keys',
    subtitle: 'US-1 Overseas Highway & Sunset Key',
    center: [245, 960],
    zoom: 1.5
  },
  {
    id: 'grassrivers',
    name: 'Grassrivers',
    subtitle: 'Everglade Wetlands & Airboat Channels',
    center: [615, 1045],
    zoom: 1.8
  },
  {
    id: 'port-gellhorn',
    name: 'Port Gellhorn',
    subtitle: 'West Coast Harbor, Motels & Speedway',
    center: [985, 590],
    zoom: 2
  },
  {
    id: 'ambrosia',
    name: 'Ambrosia',
    subtitle: 'Lake Leonida, Sugar Mills & Heartland',
    center: [1110, 1045],
    zoom: 1.6
  },
  {
    id: 'mount-kalaga',
    name: 'Mount Kalaga',
    subtitle: 'Northern National Park & Canyon Peaks',
    center: [1635, 955],
    zoom: 1.5
  }
];

export const CATEGORY_GROUPS = [
  {
    id: 'locations',
    title: 'LOCATIONS',
    categories: [
      { id: 'safehouse', name: 'Safehouses', color: '#22c55e', icon: 'home', trackable: true },
      { id: 'poi', name: 'Points of Interest', color: '#38bdf8', icon: 'landmark', trackable: false },
      { id: 'airport', name: 'Airports & Helipads', color: '#60a5fa', icon: 'plane', trackable: false },
      { id: 'marina', name: 'Marinas & Boat Docks', color: '#06b6d4', icon: 'anchor', trackable: false }
    ]
  },
  {
    id: 'services',
    title: 'SHOPS & SERVICES',
    categories: [
      { id: 'gun_store', name: 'Gun Stores & Pawn', color: '#ef4444', icon: 'crosshair', trackable: false },
      { id: 'mod_shop', name: 'Customs & Garages', color: '#f97316', icon: 'wrench', trackable: false },
      { id: 'clothing', name: 'Clothing Stores', color: '#ec4899', icon: 'shirt', trackable: false },
      { id: 'convenience', name: 'Gas & Convenience', color: '#eab308', icon: 'fuel', trackable: false },
      { id: 'atm', name: 'ATMs & Banks', color: '#10b981', icon: 'dollar', trackable: false },
      { id: 'hospital', name: 'Hospitals', color: '#f43f5e', icon: 'heart', trackable: false },
      { id: 'police', name: 'Police Stations', color: '#3b82f6', icon: 'shield', trackable: false }
    ]
  },
  {
    id: 'collectibles',
    title: 'COLLECTIBLES',
    categories: [
      { id: 'street_art', name: 'Ahol Street Art', color: '#d946ef', icon: 'palette', trackable: true },
      { id: 'hidden_package', name: 'Hidden Packages', color: '#a855f7', icon: 'package', trackable: true },
      { id: 'postcard', name: 'Vintage Postcards', color: '#f59e0b', icon: 'mail', trackable: true },
      { id: 'flamingo', name: 'Pink Flamingos', color: '#fb7185', icon: 'sparkles', trackable: true }
    ]
  },
  {
    id: 'activities',
    title: 'STUNTS & ACTIVITIES',
    categories: [
      { id: 'stunt_jump', name: 'Stunt Jumps', color: '#ff6b35', icon: 'zap', trackable: true },
      { id: 'bridge_flight', name: 'Under the Bridge', color: '#0ea5e9', icon: 'wind', trackable: true },
      { id: 'knife_flight', name: 'Knife Flights', color: '#6366f1', icon: 'navigation', trackable: true },
      { id: 'meditation', name: 'Meditation Spots', color: '#14b8a6', icon: 'sun', trackable: true },
      { id: 'street_race', name: 'Street & Boat Races', color: '#e11d48', icon: 'flag', trackable: true },
      { id: 'fishing', name: 'Fishing Hotspots', color: '#2dd4bf', icon: 'fish', trackable: false }
    ]
  },
  {
    id: 'missions',
    title: 'MISSIONS & EVENTS',
    categories: [
      { id: 'strangers', name: 'Strangers & Freaks', color: '#c084fc', icon: 'help', trackable: true },
      { id: 'random_event', name: 'Random Events', color: '#fbbf24', icon: 'alert', trackable: true },
      { id: 'robbery', name: 'Robbery Targets', color: '#dc2626', icon: 'target', trackable: true }
    ]
  },
  {
    id: 'loot',
    title: 'LOOT & SPAWNS',
    categories: [
      { id: 'weapon', name: 'Weapon Pickups', color: '#f87171', icon: 'flame', trackable: true },
      { id: 'armor', name: 'Body Armor', color: '#94a3b8', icon: 'shieldcheck', trackable: false },
      { id: 'vehicle', name: 'Unique Vehicles', color: '#fb923c', icon: 'car', trackable: false }
    ]
  }
];

export const CATEGORY_MAP = Object.fromEntries(
  CATEGORY_GROUPS.flatMap((g) => g.categories.map((c) => [c.id, { ...c, groupTitle: g.title }]))
);

// Curated markers aligned strictly to the SVG landmasses, street grids, bridges, lakes, and peaks
export const LOCATIONS = [
  // ==================== SAFEHOUSES ====================
  {
    id: 'sh-ocean-beach',
    title: 'Hotel Dixon — Ocean Beach Suite',
    category: 'safehouse',
    region: 'vice-city',
    coords: [595, 1562],
    description: 'Art Deco beachfront apartment overlooking Ocean Drive. Includes wardrobe, weapon locker, and 2-car alley parking.',
    reward: 'Unlocks Ocean Beach fast-save & 2 garage slots'
  },
  {
    id: 'sh-port-gellhorn-motel',
    title: 'glasshouse Motel Hideout',
    category: 'safehouse',
    region: 'port-gellhorn',
    coords: [1015, 560],
    description: 'Low-profile roadside motel room in central Port Gellhorn used by Jason & Lucia during early West Coast scores.',
    reward: 'Early-story safehouse + stash locker'
  },
  {
    id: 'sh-starfish-estate',
    title: 'Starfish Island Waterfront Villa',
    category: 'safehouse',
    region: 'vice-city',
    coords: [685, 1502],
    description: 'Luxury gated estate on Starfish Island featuring a private helipad, yacht slip, and 6-vehicle subterranean garage.',
    reward: 'High-end property + private boat dock'
  },
  {
    id: 'sh-sunset-key-bungalow',
    title: 'Sunset Key Stilts Bungalow',
    category: 'safehouse',
    region: 'leonida-keys',
    coords: [148, 590],
    description: 'Tropical wooden stilt house at the southern tip of the Leonida Keys with direct speedboat access to the Florida Straits.',
    reward: 'Keys base of operations + watercraft slip'
  },
  {
    id: 'sh-ambrosia-ranch',
    title: 'Lake Leonida Boathouse Cabin',
    category: 'safehouse',
    region: 'ambrosia',
    coords: [1120, 1110],
    description: 'Rustic lakeside cabin in Ambrosia near the eastern shore of Lake Leonida. Ideal hub for Heartland smuggling runs.',
    reward: 'Saves progress + off-road vehicle carport'
  },
  {
    id: 'sh-kalaga-lodge',
    title: 'Pinecrest Ranger Cabin',
    category: 'safehouse',
    region: 'mount-kalaga',
    coords: [1615, 865],
    description: 'Secluded timber cabin tucked beneath the ridgelines of Mount Kalaga National Park.',
    reward: 'Wilderness safehouse + ATV spawn'
  },

  // ==================== POINTS OF INTEREST ====================
  {
    id: 'poi-ocean-drive',
    title: 'Ocean Drive Neon Strip',
    category: 'poi',
    region: 'vice-city',
    coords: [625, 1572],
    description: 'Iconic pastel Art Deco boulevard lined with palm trees, classic convertibles, rooftop lounges, and vibrant street life.',
    reward: 'Landmark discovery'
  },
  {
    id: 'poi-club-space-nine',
    title: 'Club Jack of Hearts',
    category: 'poi',
    region: 'vice-city',
    coords: [765, 1395],
    description: '24-hour Downtown Vice City nightclub famous for underground DJ sets, VIP booths, and high-stakes backroom contacts.',
    reward: 'Nightlife activity venue'
  },
  {
    id: 'poi-hanks-waffles',
    title: "Hank's Waffles Diner",
    category: 'poi',
    region: 'port-gellhorn',
    coords: [970, 588],
    description: 'Classic 24/7 Leonida roadside diner in Port Gellhorn—infamous site of the twin-stick hold-up.',
    reward: 'Iconic trailer landmark & health restore'
  },
  {
    id: 'poi-gellhorn-speedway',
    title: 'Port Gellhorn Motor Speedway',
    category: 'poi',
    region: 'port-gellhorn',
    coords: [1095, 665],
    description: 'Asphalt oval track hosting demolition derbies, stock-car heats, and midnight drift meets.',
    reward: 'Unlocks Stock Car Challenge events'
  },
  {
    id: 'poi-ambrosia-sugar',
    title: 'Imperial Cane Sugar Refinery',
    category: 'poi',
    region: 'ambrosia',
    coords: [1085, 1165],
    description: 'Towering industrial sugar mill surrounded by dense cane fields east of Lake Leonida.',
    reward: 'Landmark & gang hideout location'
  },
  {
    id: 'poi-grassrivers-boardwalk',
    title: 'Gatorland Airboat Outpost',
    category: 'poi',
    region: 'grassrivers',
    coords: [635, 985],
    description: 'Wooden swamp boardwalk, alligator viewing pit, and airboat rental station deep inside the Grassrivers.',
    reward: 'Airboat tours & swamp wildlife trader'
  },
  {
    id: 'poi-kalaga-tower',
    title: 'Eagle Crag Firewatch Tower',
    category: 'poi',
    region: 'mount-kalaga',
    coords: [1735, 1112],
    description: 'Highest accessible panoramic lookout in Leonida, offering sweeping views across Mount Kalaga and Lake Leonida.',
    reward: 'Binocular overlook + parachute jump point'
  },
  {
    id: 'poi-southernmost-buoy',
    title: 'Southernmost Point Monument',
    category: 'poi',
    region: 'leonida-keys',
    coords: [126, 558],
    description: 'Painted concrete buoy marking the southernmost tip of Sunset Key overlooking the turquoise straits.',
    reward: 'Photo op & tourist landmark'
  },

  // ==================== AIRPORTS & MARINAS ====================
  {
    id: 'air-vcia',
    title: 'Vice City International Airport (VCIA)',
    category: 'airport',
    region: 'vice-city',
    coords: [708, 1272],
    description: 'Major commercial hub with twin parallel runways, executive jet hangars, and flight school challenges.',
    reward: 'Jet, commercial & helicopter spawns'
  },
  {
    id: 'air-gellhorn',
    title: 'Port Gellhorn Municipal Airfield',
    category: 'airport',
    region: 'port-gellhorn',
    coords: [910, 660],
    description: 'Coastal general-aviation airstrip used by charter seaplanes and smugglers along the Gulf of Leonida.',
    reward: 'Twin-prop & stunt plane hangar'
  },
  {
    id: 'air-ambrosia',
    title: 'Ambrosia Cropduster Strip',
    category: 'airport',
    region: 'ambrosia',
    coords: [1115, 1225],
    description: 'Packed-dirt agricultural runway servicing Heartland cropdusters and ultralights.',
    reward: 'Duster biplane & parachute rig'
  },
  {
    id: 'air-vice-helipad',
    title: 'Bayside Police & Tour Helipad',
    category: 'airport',
    region: 'vice-city',
    coords: [745, 1458],
    description: 'Waterfront helipad offering scenic Vice Beach helicopter tours during daytime hours.',
    reward: 'Maverick helicopter spawn'
  },
  {
    id: 'mar-viceport',
    title: 'Vice Beach Yacht Club Marina',
    category: 'marina',
    region: 'vice-city',
    coords: [575, 1542],
    description: 'Upscale South Pointe marina packed with superyachts, cigarette racing boats, and jet skis.',
    reward: 'Speedboat & personal watercraft slips'
  },
  {
    id: 'mar-lake-leonida',
    title: 'Clewiston Bass & Pontoon Dock',
    category: 'marina',
    region: 'ambrosia',
    coords: [1035, 920],
    description: 'Freshwater marina on the western bank of Lake Leonida.',
    reward: 'Fishing boat & airboat launch'
  },
  {
    id: 'mar-islamorada',
    title: 'Coral Key Sportfishing Marina',
    category: 'marina',
    region: 'leonida-keys',
    coords: [315, 1195],
    description: 'Deep-sea charter dock along the Overseas Highway between Gator Key and Marathon.',
    reward: 'Offshore center-console boat spawn'
  },

  // ==================== SHOPS & SERVICES ====================
  {
    id: 'gun-gellhorn-pawn',
    title: 'Port Gellhorn Pawn & Gun',
    category: 'gun_store',
    region: 'port-gellhorn',
    coords: [1042, 542],
    description: 'Combination pawn broker and firearms dealer stocking tactical rifles, suppressors, and custom optics.',
    reward: 'Weapons, ammo & fencing stolen jewelry'
  },
  {
    id: 'gun-little-cuba',
    title: 'Ammu-Nation — Little Cuba Range',
    category: 'gun_store',
    region: 'vice-city',
    coords: [655, 1368],
    description: 'Flagship Vice City Ammu-Nation complete with an indoor firing range for weapon mastery challenges.',
    reward: 'Full arsenal + Shooting Range medals'
  },
  {
    id: 'gun-ambrosia',
    title: 'Heartland Surplus & Firearms',
    category: 'gun_store',
    region: 'ambrosia',
    coords: [1142, 1085],
    description: 'Rural hunting and tactical outfitter specializing in bolt-action rifles, compound bows, and heavy shotguns.',
    reward: 'Hunting gear & heavy ammo'
  },
  {
    id: 'mod-rideout-vice',
    title: 'Rideout Customs — Viceport',
    category: 'mod_shop',
    region: 'vice-city',
    coords: [592, 1418],
    description: 'Premier hi-riser, donk, neon underglow, and performance tuning garage in industrial Viceport.',
    reward: 'Full vehicle customization & respray'
  },
  {
    id: 'mod-one-eyed-willies',
    title: "One-Eyed Willie's Chopper & Auto",
    category: 'mod_shop',
    region: 'port-gellhorn',
    coords: [955, 622],
    description: 'West Coast custom shop specializing in muscle cars, lifted mud trucks, and outlaw motorcycles.',
    reward: 'Off-road & muscle upgrades'
  },
  {
    id: 'mod-keys-garage',
    title: 'Overseas Auto & Marine Repair',
    category: 'mod_shop',
    region: 'leonida-keys',
    coords: [252, 1055],
    description: 'Open-air island garage along US-1 offering quick resprays to lose wanted levels in the Keys.',
    reward: 'Repairs, plates & custom paint'
  },
  {
    id: 'cloth-ocean-boutique',
    title: 'Didier Sachs — Collins Luxury',
    category: 'clothing',
    region: 'vice-city',
    coords: [735, 1558],
    description: 'Designer Vice Beach fashion house carrying tailored linen suits, cocktail dresses, and luxury watches.',
    reward: 'High-end outfits & accessories'
  },
  {
    id: 'cloth-downtown-street',
    title: 'Suburban Streetwear — Wynwood',
    category: 'clothing',
    region: 'vice-city',
    coords: [812, 1382],
    description: 'Trendy art-district boutique stocked with graphic tees, sneakers, chains, and snapbacks.',
    reward: 'Streetwear wardrobe items'
  },
  {
    id: 'conv-ltd-vice',
    title: 'LTD Gasoline & 24/7 Mart',
    category: 'convenience',
    region: 'vice-city',
    coords: [785, 1435],
    description: '24-hour service station off I-95. Refuel vehicles, buy snacks for health, or hit the register.',
    reward: 'Fuel, snacks & quick cash register'
  },
  {
    id: 'conv-arrow-alligator',
    title: 'Arrow Service Plaza — Alligator Alley',
    category: 'convenience',
    region: 'grassrivers',
    coords: [752, 1025],
    description: 'Isolated highway rest stop midway across I-75 in the Grassrivers.',
    reward: 'Last fuel & snacks for 40 miles'
  },
  {
    id: 'conv-keys-fuel',
    title: 'Conch Shell Gas & Bait',
    category: 'convenience',
    region: 'leonida-keys',
    coords: [195, 868],
    description: 'Island fuel pump and tackle shop on Big Pine Key.',
    reward: 'Fuel, bait & energy drinks'
  },
  {
    id: 'atm-downtown-bank',
    title: 'Fleeca Bank Plaza ATM',
    category: 'atm',
    region: 'vice-city',
    coords: [795, 1412],
    description: 'High-traffic Downtown ATM terminal with armored truck delivery spawns.',
    reward: 'Banking access & armored car event'
  },
  {
    id: 'atm-ocean-drive',
    title: 'Ocean Beach Promenade ATM',
    category: 'atm',
    region: 'vice-city',
    coords: [645, 1565],
    description: '24-hour beachfront walk-up ATM outside the neon hotel strip.',
    reward: 'Cash deposit & withdrawal'
  },
  {
    id: 'hosp-mount-zonah-vice',
    title: 'Vice-Dade General Hospital',
    category: 'hospital',
    region: 'vice-city',
    coords: [755, 1352],
    description: 'Primary trauma center serving Greater Vice City. MedEvac helicopter spawns on the roof.',
    reward: 'Respawn point & medical packs'
  },
  {
    id: 'hosp-gellhorn',
    title: 'Bayside Mercy Medical Center',
    category: 'hospital',
    region: 'port-gellhorn',
    coords: [1028, 608],
    description: 'Regional hospital serving Port Gellhorn and western Leonida.',
    reward: 'Respawn point & ambulance spawn'
  },
  {
    id: 'pol-vcpd-hq',
    title: 'VCPD Downtown Headquarters',
    category: 'police',
    region: 'vice-city',
    coords: [778, 1368],
    description: 'Heavily guarded Vice City Police Department precinct and vehicle impound garage.',
    reward: 'Recover impounded vehicles'
  },
  {
    id: 'pol-leonida-highway-patrol',
    title: 'Leonida Sheriff — Gellhorn Station',
    category: 'police',
    region: 'port-gellhorn',
    coords: [995, 545],
    description: 'County Sheriff headquarters overlooking Port Gellhorn harbor.',
    reward: 'High-speed interceptor cruiser spawn'
  },

  // ==================== COLLECTIBLES: AHOL STREET ART ====================
  {
    id: 'art-wynwood-eyes',
    title: 'Ahol Street Art #1 — Wynwood Alley',
    category: 'street_art',
    region: 'vice-city',
    coords: [825, 1365],
    description: 'Signature vibrant mural painted across a brick warehouse wall in the North Downtown arts district.',
    reward: '1/8 Ahol Street Art — Unlocks Aerosol Livery at 8/8'
  },
  {
    id: 'art-ocean-lifeguard',
    title: 'Ahol Street Art #2 — Surfside Bathhouse',
    category: 'street_art',
    region: 'vice-city',
    coords: [695, 1575],
    description: 'Sun-bleached oceanfront mural on the rear wall of the public beach showers.',
    reward: '2/8 Ahol Street Art'
  },
  {
    id: 'art-little-cuba-domino',
    title: 'Ahol Street Art #3 — Domino Park',
    category: 'street_art',
    region: 'vice-city',
    coords: [642, 1345],
    description: 'Colorful mural celebrating Little Cuba heritage beside the outdoor domino tables.',
    reward: '3/8 Ahol Street Art'
  },
  {
    id: 'art-viceport-crane',
    title: 'Ahol Street Art #4 — Container Yard Silo',
    category: 'street_art',
    region: 'vice-city',
    coords: [565, 1445],
    description: 'Massive vertical piece painted onto a decommissioned cement silo near the container cranes.',
    reward: '4/8 Ahol Street Art'
  },
  {
    id: 'art-gellhorn-skatepark',
    title: 'Ahol Street Art #5 — Underpass Bowl',
    category: 'street_art',
    region: 'port-gellhorn',
    coords: [1058, 592],
    description: 'Graffiti showcase wrapped around the concrete pillars above the I-75 skate bowl.',
    reward: '5/8 Ahol Street Art'
  },
  {
    id: 'art-ambrosia-watertower',
    title: 'Ahol Street Art #6 — Citrus Water Tower',
    category: 'street_art',
    region: 'ambrosia',
    coords: [1102, 1098],
    description: 'Climb the maintenance ladder to photograph the mural wrapping the town water tank.',
    reward: '6/8 Ahol Street Art'
  },
  {
    id: 'art-sunset-key-pier',
    title: 'Ahol Street Art #7 — Mallory Sunset Pier',
    category: 'street_art',
    region: 'leonida-keys',
    coords: [158, 548],
    description: 'Painted along the seawall boathouse at the western end of Sunset Key.',
    reward: '7/8 Ahol Street Art'
  },
  {
    id: 'art-grassrivers-shack',
    title: 'Ahol Street Art #8 — Abandoned Airboat Garage',
    category: 'street_art',
    region: 'grassrivers',
    coords: [585, 1120],
    description: 'Hidden corrugated-tin mural reachable only by airboat or shallow-draft skiff.',
    reward: '8/8 Ahol Street Art'
  },

  // ==================== COLLECTIBLES: HIDDEN PACKAGES ====================
  {
    id: 'pkg-prawn-fountain',
    title: 'Hidden Package #1 — Prawn Island Mansion',
    category: 'hidden_package',
    region: 'vice-city',
    coords: [815, 1500],
    description: 'Tucked behind the overgrown classical fountain in the courtyard of the derelict Prawn Island estate.',
    reward: '$5,000 + 100% Completion credit'
  },
  {
    id: 'pkg-vcia-radar',
    title: 'Hidden Package #2 — VCIA Radar Dome',
    category: 'hidden_package',
    region: 'vice-city',
    coords: [682, 1245],
    description: 'On the catwalk beneath the spinning Doppler radar dome at the southwest corner of VCIA.',
    reward: '$5,000 + 100% Completion credit'
  },
  {
    id: 'pkg-gator-key-wreck',
    title: 'Hidden Package #3 — Sunken Smuggler Hull',
    category: 'hidden_package',
    region: 'leonida-keys',
    coords: [395, 1318],
    description: 'Dive 4 meters into the crystal-clear lagoon off Gator Key to loot the split fiberglass hull.',
    reward: '$5,000 + 100% Completion credit'
  },
  {
    id: 'pkg-seven-mile-pylon',
    title: 'Hidden Package #4 — Old Bridge Span',
    category: 'hidden_package',
    region: 'leonida-keys',
    coords: [215, 955],
    description: 'Resting at the end of the broken historic bridge span running parallel to US-1.',
    reward: '$5,000 + 100% Completion credit'
  },
  {
    id: 'pkg-grassrivers-cypress',
    title: 'Hidden Package #5 — Cypress Hammock',
    category: 'hidden_package',
    region: 'grassrivers',
    coords: [515, 965],
    description: 'Inside a hollow giant cypress trunk guarded by two large bull alligators.',
    reward: '$5,000 + 100% Completion credit'
  },
  {
    id: 'pkg-gellhorn-crane',
    title: 'Hidden Package #6 — Drydock Shipwreck',
    category: 'hidden_package',
    region: 'port-gellhorn',
    coords: [942, 488],
    description: 'Inside the wheelhouse of the rusted trawler moored at Pier 3.',
    reward: '$5,000 + 100% Completion credit'
  },
  {
    id: 'pkg-lake-island',
    title: 'Hidden Package #7 — Observation Spit',
    category: 'hidden_package',
    region: 'ambrosia',
    coords: [995, 1015],
    description: 'Buried beside the campfire on the tiny sandbar near the center of Lake Leonida.',
    reward: '$5,000 + 100% Completion credit'
  },
  {
    id: 'pkg-kalaga-cave',
    title: 'Hidden Package #8 — Waterfall Cavern',
    category: 'hidden_package',
    region: 'mount-kalaga',
    coords: [1685, 962],
    description: 'Walk directly behind the rushing mountain waterfall feeding the Kalaga North River.',
    reward: '$5,000 + 100% Completion credit'
  },

  // ==================== COLLECTIBLES: POSTCARDS & FLAMINGOS ====================
  {
    id: 'post-vice-beach',
    title: '"Greetings from Vice Beach" Postcard',
    category: 'postcard',
    region: 'vice-city',
    coords: [865, 1558],
    description: 'On the souvenir rack at the North Beach boardwalk gift kiosk.',
    reward: 'Vintage Postcard #1'
  },
  {
    id: 'post-keys-conch',
    title: '"Conch Republic Sunset" Postcard',
    category: 'postcard',
    region: 'leonida-keys',
    coords: [145, 612],
    description: 'Pinned to the corkboard inside the Sunset Key tiki bar.',
    reward: 'Vintage Postcard #2'
  },
  {
    id: 'post-kalaga-lodge',
    title: '"Roam Wild Mount Kalaga" Postcard',
    category: 'postcard',
    region: 'mount-kalaga',
    coords: [1585, 1210],
    description: 'On the wooden check-in counter at the East Trailhead Ranger Station.',
    reward: 'Vintage Postcard #3'
  },
  {
    id: 'post-ambrosia-orange',
    title: '"Sweetest Citrus in Ambrosia" Postcard',
    category: 'postcard',
    region: 'ambrosia',
    coords: [1225, 945],
    description: 'Inside the roadside orange-juice stand along Route 27.',
    reward: 'Vintage Postcard #4'
  },
  {
    id: 'flam-starfish',
    title: 'Pink Flamingo #1 — Hedge Maze',
    category: 'flamingo',
    region: 'vice-city',
    coords: [690, 1516],
    description: 'Center of the manicured hedge maze on eastern Starfish Island. Smash or shoot to collect.',
    reward: 'Pink Flamingo collectible'
  },
  {
    id: 'flam-gellhorn-trailer',
    title: 'Pink Flamingo #2 — Sunny Palms Trailer Park',
    category: 'flamingo',
    region: 'port-gellhorn',
    coords: [885, 565],
    description: 'Surrounded by garden gnomes in front of the pink single-wide trailer.',
    reward: 'Pink Flamingo collectible'
  },
  {
    id: 'flam-ambrosia-canal',
    title: 'Pink Flamingo #3 — Canal Lockhouse',
    category: 'flamingo',
    region: 'ambrosia',
    coords: [1108, 1320],
    description: 'Standing on the concrete spillway roof of the St. Lucie East Canal.',
    reward: 'Pink Flamingo collectible'
  },
  {
    id: 'flam-marathon-key',
    title: 'Pink Flamingo #4 — RV Resort Pier',
    category: 'flamingo',
    region: 'leonida-keys',
    coords: [258, 1025],
    description: 'Perched at the end of the wooden pelican dock on Marathon Key.',
    reward: 'Pink Flamingo collectible'
  },

  // ==================== STUNTS & ACTIVITIES ====================
  {
    id: 'stunt-ocean-lighthouse',
    title: 'Stunt Jump — South Pointe Lighthouse Ramp',
    category: 'stunt_jump',
    region: 'vice-city',
    coords: [548, 1568],
    description: 'Hit the wooden boardwalk construction ramp at 85+ mph to clear the South Pointe jetty channel.',
    reward: 'Stunt Jump completion'
  },
  {
    id: 'stunt-vcia-parking',
    title: 'Stunt Jump — VCIA Top-Deck Launch',
    category: 'stunt_jump',
    region: 'vice-city',
    coords: [732, 1298],
    description: 'Spiral to the roof of the airport short-term garage and launch over the SR-836 tollbooth.',
    reward: 'Stunt Jump completion'
  },
  {
    id: 'stunt-broken-keys-bridge',
    title: 'Stunt Jump — Broken Overseas Span',
    category: 'stunt_jump',
    region: 'leonida-keys',
    coords: [222, 978],
    description: 'Use Nitrous or a superbike to leap the 45-meter gap in the historic Keys bridge!',
    reward: 'Stunt Jump completion'
  },
  {
    id: 'stunt-gellhorn-shipping',
    title: 'Stunt Jump — Port Container Ramp',
    category: 'stunt_jump',
    region: 'port-gellhorn',
    coords: [965, 502],
    description: 'Launch off the tilted flatbed trailer at Pier 2 onto the adjacent warehouse roof.',
    reward: 'Stunt Jump completion'
  },
  {
    id: 'stunt-kalaga-canyon',
    title: 'Stunt Jump — Devil’s Gorge Leap',
    category: 'stunt_jump',
    region: 'mount-kalaga',
    coords: [1665, 765],
    description: 'Dirt bike jump across the roaring whitewater gorge along the Kalaga Mountain Pass.',
    reward: 'Stunt Jump completion'
  },
  {
    id: 'bridge-venetian',
    title: 'Under the Bridge #1 — Venetian Causeway',
    category: 'bridge_flight',
    region: 'vice-city',
    coords: [745, 1502],
    description: 'Low clearance! Skim just above Vice Bay in a stunt plane or compact helicopter.',
    reward: 'Counts toward Aviation Master'
  },
  {
    id: 'bridge-macarthur',
    title: 'Under the Bridge #2 — Starfish Causeway',
    category: 'bridge_flight',
    region: 'vice-city',
    coords: [685, 1482],
    description: 'Wide center shipping channel span—watch out for passing sailboats.',
    reward: 'Counts toward Aviation Master'
  },
  {
    id: 'bridge-seven-mile',
    title: 'Under the Bridge #3 — Seven Mile High Span',
    category: 'bridge_flight',
    region: 'leonida-keys',
    coords: [208, 932],
    description: 'Fly beneath the elevated center arch of the Seven Mile Bridge along US-1.',
    reward: 'Counts toward Aviation Master'
  },
  {
    id: 'bridge-caloosa',
    title: 'Under the Bridge #4 — I-75 River Crossing',
    category: 'bridge_flight',
    region: 'port-gellhorn',
    coords: [1085, 588],
    description: 'Thread the twin concrete highway spans carrying I-75 across the Caloosa West River.',
    reward: 'Counts toward Aviation Master'
  },
  {
    id: 'knife-downtown-towers',
    title: 'Knife Flight #1 — Brickell Glass Twin Towers',
    category: 'knife_flight',
    region: 'vice-city',
    coords: [722, 1425],
    description: 'Roll your wing 90° vertically to slice through the narrow gap between the twin waterfront skyscrapers.',
    reward: 'Knife Flight challenge'
  },
  {
    id: 'knife-sugar-stacks',
    title: 'Knife Flight #2 — Ambrosia Refinery Smokestacks',
    category: 'knife_flight',
    region: 'ambrosia',
    coords: [1095, 1178],
    description: 'Bank sharply on edge between the dualindustrial smokestacks of the Imperial Cane Refinery.',
    reward: 'Knife Flight challenge'
  },
  {
    id: 'med-south-pointe-sunrise',
    title: 'Meditation Spot #1 — Atlantic Sunrise Jetty',
    category: 'meditation',
    region: 'vice-city',
    coords: [555, 1582],
    description: 'Sit on the smooth granite boulders at dawn to center focus and boost stamina recovery.',
    reward: '"Positive Mental Attitude" Trophy progress'
  },
  {
    id: 'med-kalaga-summit',
    title: 'Meditation Spot #2 — Cloudline Overlook',
    category: 'meditation',
    region: 'mount-kalaga',
    coords: [1742, 795],
    description: 'Quiet cliffside ledge overlooking misty pine valleys in western Mount Kalaga.',
    reward: '"Positive Mental Attitude" Trophy progress'
  },
  {
    id: 'med-grassrivers-lotus',
    title: 'Meditation Spot #3 — Cypress Lagoon',
    category: 'meditation',
    region: 'grassrivers',
    coords: [565, 895],
    description: 'Elevated wooden deck surrounded by water lilies androseate spoonbills.',
    reward: '"Positive Mental Attitude" Trophy progress'
  },
  {
    id: 'med-bahia-beach',
    title: 'Meditation Spot #4 — Bahia Honda Sandbar',
    category: 'meditation',
    region: 'leonida-keys',
    coords: [188, 845],
    description: 'Tranquil turquoise lagoon sandbar away from highway traffic.',
    reward: '"Positive Mental Attitude" Trophy progress'
  },
  {
    id: 'race-ocean-neon',
    title: 'Street Race — Vice Midnight Circuit',
    category: 'street_race',
    region: 'vice-city',
    coords: [798, 1548],
    description: 'High-stakes supercar sprint down Collins Ave, across the Venetian Causeway, and back (22:00 - 04:00).',
    reward: '$25,000 buy-in / $100,000 purse'
  },
  {
    id: 'race-grassrivers-airboat',
    title: 'Swamp Sprint — Airboat Slalom',
    category: 'street_race',
    region: 'grassrivers',
    coords: [675, 1095],
    description: 'Full-throttle fan-boat race weaving through mangrove tunnels and sawgrass marshes.',
    reward: '$12,000 + Custom Swamp Camo'
  },
  {
    id: 'race-kalaga-mud',
    title: 'Off-Road Rally — Kalaga Ridge Run',
    category: 'street_race',
    region: 'mount-kalaga',
    coords: [1545, 645],
    description: '4x4 mud-truck & trophy-truck hillclimb through muddy logging trails.',
    reward: '$18,000 purse'
  },
  {
    id: 'fish-tarpon-bridge',
    title: 'Fishing Spot — Seven Mile Tarpon Channel',
    category: 'fishing',
    region: 'leonida-keys',
    coords: [232, 1005],
    description: 'Trophy Silver King Tarpon and Permit congregate around the shaded bridge pilings at dusk.',
    reward: 'Legendary Tarpon habitat'
  },
  {
    id: 'fish-lake-bass',
    title: 'Fishing Spot — Lake Leonida Lily Pads',
    category: 'fishing',
    region: 'ambrosia',
    coords: [1085, 965],
    description: 'Prime freshwater cove for trophy Largemouth and Peacock Bass.',
    reward: 'Trophy Bass habitat'
  },

  // ==================== MISSIONS, STRANGERS & EVENTS ====================
  {
    id: 'sf-leonida-man',
    title: 'Strangers & Freaks — "Hold My Gator"',
    category: 'strangers',
    region: 'grassrivers',
    coords: [715, 865],
    description: 'Eccentric swamp influencer Chet needs a getaway airboat pilot while filming an illegal gator stunt.',
    reward: 'Unlocks Chet as social media contact'
  },
  {
    id: 'sf-vice-paparazzi',
    title: 'Strangers & Freaks — "Star Island Scandal"',
    category: 'strangers',
    region: 'vice-city',
    coords: [818, 1482],
    description: 'Help a washed-up Vice Beach paparazzo pilot a drone over celebrity yachts in Vice Bay.',
    reward: '$8,500 + Recon Drone upgrade'
  },
  {
    id: 'sf-kalaga-cryptid',
    title: 'Strangers & Freaks — "The Skunk Ape Trail"',
    category: 'strangers',
    region: 'mount-kalaga',
    coords: [1645, 1145],
    description: 'Cryptozoologist camping in Mount Kalaga swearsLeonida’s legendary swamp ape stole his trail cameras.',
    reward: 'Thermal Scope unlock'
  },
  {
    id: 'sf-keys-treasure',
    title: 'Strangers & Freaks — "Galleon of 1715"',
    category: 'strangers',
    region: 'leonida-keys',
    coords: [358, 1255],
    description: 'Retired salvage diver hands over half of a Spanish fleet reef chart near Coral Key.',
    reward: 'Starts Spanish Doubloon questline'
  },
  {
    id: 're-convenience-gator',
    title: 'Random Event — Gator in the Aisle!',
    category: 'random_event',
    region: 'ambrosia',
    coords: [1032, 1185],
    description: 'A 10-foot alligator wandered into a rural gas station. Lure it out safely—or let chaos unfold.',
    reward: 'Viral clip bonus + store discount'
  },
  {
    id: 're-washed-ashore',
    title: 'Random Event — Square Grouper Bale',
    category: 'random_event',
    region: 'leonida-keys',
    coords: [292, 1145],
    description: 'Contraband parcel washed onto the mangroves—rival smugglers arrive by speedboat within 60 seconds.',
    reward: '$15,000 cash drop'
  },
  {
    id: 're-broken-fanboat',
    title: 'Random Event — Stranded Tourists',
    category: 'random_event',
    region: 'grassrivers',
    coords: [535, 1045],
    description: 'Two lost tourists stood atop a sinking airboat surrounded by snapping gators.',
    reward: 'Good Samaritan reward ($3,000)'
  },
  {
    id: 'rob-gellhorn-diner',
    title: 'Robbery Target — Westside Check Cashing',
    category: 'robbery',
    region: 'port-gellhorn',
    coords: [1005, 572],
    description: 'Reinforced glass teller cage—bring sticky charges or intercept the manager before closing.',
    reward: 'Est. Take: $12,000 - $18,000'
  },
  {
    id: 'rob-vice-jewelry',
    title: 'Robbery Target — Diamond Exchange',
    category: 'robbery',
    region: 'vice-city',
    coords: [768, 1418],
    description: 'High-security Downtown jewelry showroom with silent alarm linked directly to VCPD HQ.',
    reward: 'Est. Take: $45,000 in gems'
  },
  {
    id: 'rob-keys-poker',
    title: 'Robbery Target — Backroom Marina High-Roller Game',
    category: 'robbery',
    region: 'leonida-keys',
    coords: [162, 602],
    description: 'Unlicensed cash poker game upstairs at the Sunset Key Charter House.',
    reward: 'Est. Take: $22,000'
  },

  // ==================== LOOT & SPAWNS ====================
  {
    id: 'wpn-heavy-sniper',
    title: 'Weapon Pickup — Heavy Sniper Rifle',
    category: 'weapon',
    region: 'vice-city',
    coords: [585, 1472],
    description: 'Inside an open pelican case atop the tallest gantry crane at Viceport Container Terminal.',
    reward: 'Free Heavy Sniper + 20 rounds'
  },
  {
    id: 'wpn-assault-shotgun',
    title: 'Weapon Pickup — Tactical Auto Shotgun',
    category: 'weapon',
    region: 'grassrivers',
    coords: [608, 942],
    description: 'Hidden beneath floorboards of the moonshiner stilt shack in western Grassrivers.',
    reward: 'Free Auto Shotgun'
  },
  {
    id: 'wpn-rpg-boca',
    title: 'Weapon Pickup — Guided Launcher',
    category: 'weapon',
    region: 'leonida-keys',
    coords: [155, 725],
    description: 'Locked inside the radar bunker on Boca Chica Naval Key (3-star trespassing zone!).',
    reward: 'Free Homing/RPG Launcher'
  },
  {
    id: 'arm-vcpd-parking',
    title: 'Body Armor — SWAT Garage Lockup',
    category: 'armor',
    region: 'vice-city',
    coords: [782, 1378],
    description: 'Heavy ballistic vest inside the unlocked SWAT van parked behind VCPD.',
    reward: '+100% Body Armor'
  },
  {
    id: 'arm-gellhorn-pier',
    title: 'Body Armor — Harbor Master Office',
    category: 'armor',
    region: 'port-gellhorn',
    coords: [985, 505],
    description: 'Hanging inside the security locker on the second floor of Pier 1.',
    reward: '+100% Body Armor'
  },
  {
    id: 'veh-cheetah-classic',
    title: 'Unique Spawn — Cheetah Classic (White)',
    category: 'vehicle',
    region: 'vice-city',
    coords: [688, 1510],
    description: 'Iconic white 1980s gull-wing/testarossa supercar parked in the circular driveway on Starfish Island.',
    reward: 'Rare sports classic vehicle'
  },
  {
    id: 'veh-swamp-monster',
    title: 'Unique Spawn — Custom Lifted Gator-Rig 4x4',
    category: 'vehicle',
    region: 'ambrosia',
    coords: [965, 868],
    description: 'Snorkel-equipped monster mud truck parked beside the Route 27 bog pit.',
    reward: 'Deep-water off-road truck'
  },
  {
    id: 'veh-seaplane',
    title: 'Unique Spawn — Dodo Seaplane',
    category: 'vehicle',
    region: 'leonida-keys',
    coords: [378, 1295],
    description: 'Moored to the floating timber jetty inside the sheltered cove of Gator Key.',
    reward: 'Amphibious aircraft'
  }
];
