// The nights of the campaign, guest types and shop upgrades.

export const GUESTS = {
  friend: { names: ['Itai', 'Noa', 'Omer', 'Maya', 'Yonatan', 'Shira', 'Guy', 'Tamar'], patience: 1, size: [1, 3], tip: 1 },
  hungry: { names: ['Dudi', 'Big Moshe', 'Gal from the army'], patience: 0.9, size: [3, 4], tip: 1.1, scale: 1.12 },
  savta:  { names: ['Savta Rachel', 'Savta Miriam'], patience: 1.25, size: [1, 2], tip: 1.5, doneness: 'well', scale: 0.9 },
  critic: { names: ['The food critic', 'The butcher'], patience: 0.95, size: [2, 2], tip: 2.2, picky: true },
  kid:    { names: ['Ben', 'Lia', 'Adam'], patience: 0.8, size: [1, 2], tip: 0.8, scale: 0.72, only: ['kebab', 'chorizo', 'drink', 'tahini', 'pickles'] },
};

// `tops` are the pita fillings on the counter and `fill` is the most a guest asks for in one pita.
// `gap` is the time between arrivals at the start and at the end of the night, in seconds.
export const NIGHTS = [
  { title: 'Thursday warm-up', text: 'Two friends said they would drop by. Kebab and chorizo in a pita, with tahini or salad.',
    time: 90, gap: [14, 10], patience: 72, meats: ['kebab', 'chorizo'], sides: ['pita'], tops: ['tahini', 'salad'], fill: 1,
    types: { friend: 1 }, strikes: 3, goals: [180, 340, 500] },
  { title: 'Friends from work', text: 'Pargit joins the grill. Chicken must be cooked through, so give it time.',
    time: 105, gap: [13.5, 10.5], patience: 74, meats: ['kebab', 'chorizo', 'pargit'], sides: ['pita', 'drink'], tops: ['tahini', 'salad', 'pickles'], fill: 2,
    types: { friend: 4, hungry: 1 }, strikes: 3, goals: [260, 520, 850], dog: true },
  { title: 'Friday family dinner', text: 'Savta wants everything well done. Picanha drips fat, so watch for flare-ups.',
    time: 120, gap: [12.5, 9], patience: 70, meats: ['kebab', 'pargit', 'picanha'], sides: ['pita', 'drink'], tops: ['tahini', 'salad', 'pickles', 'onion'], fill: 2,
    types: { friend: 3, savta: 2, kid: 2 }, strikes: 3, goals: [320, 640, 950], dog: true, flares: true },
  { title: 'Derby night', text: 'The match is on and everybody is starving. New York steaks are on the menu.',
    time: 125, gap: [12, 8.4], patience: 71, meats: ['kebab', 'chorizo', 'pargit', 'picanha', 'newyork'], sides: ['pita', 'drink'], tops: ['tahini', 'salad', 'pickles', 'onion', 'matbucha'], fill: 3,
    types: { friend: 3, hungry: 3, kid: 1 }, strikes: 3, goals: [380, 760, 1150], dog: true, flares: true, doneness: true },
  { title: 'Independence Day', text: 'The biggest mangal day of the year. The whole city is grilling, and there are fireworks.',
    time: 135, gap: [11.5, 7.8], patience: 70, meats: ['kebab', 'chorizo', 'pargit', 'picanha', 'butcher'], sides: ['pita', 'drink'], tops: ['tahini', 'salad', 'pickles', 'onion', 'matbucha'], fill: 3,
    types: { friend: 3, hungry: 2, savta: 1, kid: 2, critic: 1 }, strikes: 3, goals: [460, 900, 1300], dog: true, flares: true, doneness: true, fireworks: true },
  { title: "New Year's Eve", text: 'The full menu, a full balcony and a food critic. Finish before midnight.',
    time: 150, gap: [11, 7.2], patience: 69, meats: ['kebab', 'chorizo', 'pargit', 'picanha', 'newyork', 'butcher'], sides: ['pita', 'drink'], tops: ['tahini', 'salad', 'pickles', 'onion', 'matbucha'], fill: 3,
    types: { friend: 3, hungry: 3, savta: 2, kid: 2, critic: 2 }, strikes: 3, goals: [600, 1150, 1650], dog: true, flares: true, doneness: true, fireworks: true },
];

export const ENDLESS = {
  title: 'Endless mangal', text: 'Guests keep coming, faster and faster. How long can you keep the balcony happy?',
  time: Infinity, gap: [11, 3], ramp: 260, patience: 60, meats: ['kebab', 'chorizo', 'pargit', 'picanha', 'newyork', 'butcher'],
  sides: ['pita', 'drink'], tops: ['tahini', 'salad', 'pickles', 'onion', 'matbucha'], fill: 3, types: { friend: 3, hungry: 2, savta: 1, kid: 1, critic: 1 },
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
