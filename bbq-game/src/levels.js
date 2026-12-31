// The nights of the campaign, guest types and shop upgrades.

export const GUESTS = {
  friend: { names: ['Itai', 'Noa', 'Omer', 'Maya', 'Yonatan', 'Shira', 'Guy', 'Tamar'], patience: 1, size: [1, 3], tip: 1 },
  hungry: { names: ['Dudi', 'Big Moshe', 'Gal from the army'], patience: 0.9, size: [3, 4], tip: 1.1, scale: 1.12 },
  savta:  { names: ['Savta Rachel', 'Savta Miriam'], patience: 1.25, size: [1, 2], tip: 1.5, doneness: 'well', scale: 0.9 },
  critic: { names: ['The food critic', 'The butcher'], patience: 0.95, size: [2, 2], tip: 2.2, picky: true },
  kid:    { names: ['Ben', 'Lia', 'Adam'], patience: 0.8, size: [1, 2], tip: 0.8, scale: 0.72, only: ['kebab', 'chorizo', 'pita', 'drink'] },
};

// `gap` is the time between arrivals at the start and at the end of the night, in seconds.
export const NIGHTS = [
  { title: 'Thursday warm-up', text: 'Two friends said they would drop by. Kebabs and chorizo, nothing fancy.',
    time: 90, gap: [13, 9], patience: 62, meats: ['kebab', 'chorizo'], sides: ['pita'],
    types: { friend: 1 }, strikes: 3, goals: [180, 320, 450] },
  { title: 'Friends from work', text: 'Pargit joins the grill. Chicken must be cooked through, so give it time.',
    time: 105, gap: [11, 8], patience: 58, meats: ['kebab', 'chorizo', 'pargit'], sides: ['pita', 'drink'],
    types: { friend: 4, hungry: 1 }, strikes: 3, goals: [280, 480, 680], dog: true },
  { title: 'Friday family dinner', text: 'Savta wants everything well done. Picanha drips fat, so watch for flare-ups.',
    time: 120, gap: [10.5, 7.5], patience: 56, meats: ['kebab', 'pargit', 'picanha'], sides: ['pita', 'salad', 'drink'],
    types: { friend: 3, savta: 2, kid: 2 }, strikes: 3, goals: [340, 600, 820], dog: true, flares: true },
  { title: 'Derby night', text: 'The match is on and everybody is starving. New York steaks are on the menu.',
    time: 125, gap: [9, 5.8], patience: 51, meats: ['kebab', 'chorizo', 'pargit', 'picanha', 'newyork'], sides: ['pita', 'salad', 'drink'],
    types: { friend: 3, hungry: 3, kid: 1 }, strikes: 3, goals: [420, 780, 1080], dog: true, flares: true, doneness: true },
  { title: 'Independence Day', text: 'The biggest mangal day of the year. The whole city is grilling, and there are fireworks.',
    time: 135, gap: [8.4, 5.4], patience: 49, meats: ['kebab', 'chorizo', 'pargit', 'picanha', 'butcher'], sides: ['pita', 'salad', 'drink'],
    types: { friend: 3, hungry: 2, savta: 1, kid: 2, critic: 1 }, strikes: 3, goals: [480, 880, 1250], dog: true, flares: true, doneness: true, fireworks: true },
  { title: "New Year's Eve", text: 'The full menu, a full balcony and a food critic. Finish before midnight.',
    time: 150, gap: [8, 4.8], patience: 47, meats: ['kebab', 'chorizo', 'pargit', 'picanha', 'newyork', 'butcher'], sides: ['pita', 'salad', 'drink'],
    types: { friend: 3, hungry: 3, savta: 2, kid: 2, critic: 2 }, strikes: 3, goals: [600, 1150, 1650], dog: true, flares: true, doneness: true, fireworks: true },
];

export const ENDLESS = {
  title: 'Endless mangal', text: 'Guests keep coming, faster and faster. How long can you keep the balcony happy?',
  time: Infinity, gap: [9, 2.4], ramp: 260, patience: 50, meats: ['kebab', 'chorizo', 'pargit', 'picanha', 'newyork', 'butcher'],
  sides: ['pita', 'salad', 'drink'], types: { friend: 3, hungry: 2, savta: 1, kid: 1, critic: 1 },
  strikes: 3, goals: [], dog: true, flares: true, doneness: true, endless: true,
};

export const UPGRADES = [
  { id: 'lights',  name: 'String lights',     cost: 180, text: 'A cosier balcony. Guests lose patience 12% slower.' },
  { id: 'thermo',  name: 'Meat thermometer',  cost: 260, text: 'The perfect zone is a third wider on every piece.' },
  { id: 'board',   name: 'Bigger board',      cost: 320, text: 'Room for 8 things on the serving board, up from 6.' },
  { id: 'rack',    name: 'Warming rack',      cost: 380, text: 'Meat on the board stays hot twice as long.' },
  { id: 'bowl',    name: 'Dog bowl',          cost: 420, text: 'A fed dog steals far less often.' },
  { id: 'speaker', name: 'Speaker',           cost: 520, text: 'Good music. Every delivery wins back more patience.' },
];
