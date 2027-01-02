// Things you can carry, and the errands people ask of you. Plain data, so the tests can check it in Node.
export const ITEMS = {
  bread: { name: 'Seed loaf', kind: 'use', cost: 8, text: 'Every hero recovers a third of their health.' },
  oil: { name: 'Kiln oil', kind: 'use', cost: 16, text: 'Your blows burn for 40 seconds.' },
  smoke: { name: 'Smoke jar', kind: 'use', cost: 14, text: 'Nearby Hushed lose sight of you.' },
  candle: { name: 'Shrine candle', kind: 'use', cost: 20, text: 'Fills half of your Resonance.' },
  otter: { name: 'Otter-tooth cord', kind: 'charm', cost: 60, text: '30 more health.' },
  glass: { name: 'Smoked lamp-glass', kind: 'charm', cost: 55, text: 'The Hushed notice you from a third less distance.' },
  brick: { name: 'Kiln-brick pendant', kind: 'charm', cost: 80, text: 'Deals 15% more damage.' },
  reed: { name: 'Plaited reed band', kind: 'charm', cost: 50, text: 'Stamina returns faster.' },
  thimble: { name: 'Ringer’s thimble', kind: 'charm', cost: 70, text: 'Resonance fills 30% faster.' },
  wool: { name: 'Hart-wool wrap', kind: 'charm', cost: 65, text: 'Takes 15% less damage.' },
};
const tinker = (x, z, yaw, idle) => ({ id: 'tinker', name: 'Tobb the Tinker', x, z, yaw, cast: 'tinker', shop: true, idle: [idle] });

/** people: extra folk for the chapter. errands: after = the main quest that must be done first. */
export const SIDE = {
  tallowmere: {
    people: [tinker(15, 51, -2.2, 'Everything on this cart was somebody’s. I keep a list, in case they remember.')],
    errands: [
      { id: 'tally', npc: 'pell', title: 'The Cooper’s Tally', ask: [['Pell', 'I chalk a mark on every barrel I make. Name and day. There are three out there I can’t put a face to.'], ['Pell', 'Read me the chalk, would you? If I hear the names I might still have them.']], steps: [{ type: 'find', look: 'chalk', text: 'Read the chalk on Pell’s three lost barrels', label: 'Read the chalk', at: [[-24, 50], [25, 66], [2, 82]] }], done: [['Maren', 'Arl. Dunmore. And the last one only says “for the baby”.'], ['Pell', 'The baby. …That one was ours. Thank you. I’m going to go and sit down with my wife.']], reward: { coin: 20, item: 'otter', xp: 60 } },
      { id: 'traps', npc: 'ina', after: 'q4', title: 'Oil for the Eel-lamps', ask: [['Ina', 'They took my lamp oil. Carried it up past the jars and now they stand round it like cows round a gate.'], ['Ina', 'They hardly look about them. Go low and go slow and you could lift it from under their noses.']], steps: [{ type: 'steal', look: 'flask', text: 'Take back the lamp oil from the Hushed by the north shore', label: 'Take the lamp oil', at: [[-52, 77]], guards: ['husk', 'husk', 'wickling'] }], done: [['Ina', 'That’s it. That’s the one he used to fill every night. Here. He’d rather you had this than the lake did.']], reward: { coin: 30, item: 'glass', xp: 80 } }],
  },
  sedgewater: {
    people: [tinker(-4, 108, 2, 'I sell candles, oil and bread. I don’t sell directions. Nobody who bought one came back to complain.')],
    errands: [
      { id: 'knots', npc: 'eelwife', title: 'Tam’s Knots', ask: [['Brakka', 'Tam tied a knot for every year he rang. Hung them along the path so he could count himself home.'], ['Brakka', 'Three are down. I’d like them back before the water gets them.']], steps: [{ type: 'find', look: 'rope', text: 'Gather Tam’s three fallen knots', label: 'Take the knot', at: [[-18, 80], [-52, 44], [40, -28]] }], done: [['Brakka', 'Nineteen, twenty-six, thirty. He was thirty when he married me. I’d lost that one.']], reward: { coin: 30, item: 'reed', xp: 90 } },
      { id: 'quern', npc: 'eelwife', after: 'q3', needs: 'knots', title: 'The Handbell of the Fen', ask: [['Brakka', 'There was a little bell for the children’s boat. The hounds dragged it off to the middle of the ruins.'], ['Brakka', 'They sleep round it. Do not run. Whatever you do, do not run.']], steps: [{ type: 'steal', look: 'bell', text: 'Take the children’s bell from the sleeping pack', label: 'Take the small bell', at: [[-5, -14]], guards: ['hound', 'hound', 'hound'] }], done: [['Brakka', 'Listen to that. Like a spoon on a cup. It never took anything from anyone, that one.']], reward: { coin: 45, item: 'thimble', xp: 120 } }],
  },
  greywhistle: {
    people: [tinker(-48, 101, 2.6, 'Cold? This is nothing. I once sold a man his own hat up here.'), { id: 'wren', name: 'Wren', x: 46, z: 38, yaw: -0.6, cast: 'child', idle: ['I can whistle the whole road. Listen. …No, I had it a minute ago.'] }],
    errands: [
      { id: 'letters', npc: 'joss', after: 'q2', title: 'Dead Letters', ask: [['Joss', 'My bag split on the climb. Four letters went down the wind.'], ['Joss', 'I swore an oath about letters. Would you look, on your way?']], steps: [{ type: 'find', look: 'letter', text: 'Find the four letters the wind took', label: 'Pick up the letter', at: [[20, 55], [52, 22], [38, -12], [-12, -30]] }], done: [['Joss', 'All four. This one’s to me. I wrote it to myself, in case. …I’ll read it when it’s quieter.']], reward: { coin: 45, item: 'wool', xp: 140 } },
      { id: 'whistle', npc: 'wren', title: 'Whatever Is on the Stair', ask: [['Wren', 'There’s three of them on the bend above. They killed the goat. I’m supposed to be looking after the goat.']], steps: [{ type: 'kill', text: 'Clear the bend above Wren’s camp', at: [[61, 20]], guards: ['hound', 'rimehusk', 'hound'] }], done: [['Wren', 'You did all of them? I’m going to tell everyone it was me. Here, goat money.']], reward: { coin: 70, item: 'candle', xp: 140 } }],
  },
  undercroft: {
    people: [tinker(-4, 93, 0.4, 'Warm enough to sell lemonade. Sadly I sell oil.'), { id: 'mott', name: 'Mott the Bellows-hand', x: 5, z: 92, yaw: -0.5, cast: 'villager1', idle: ['I went for my dinner a hundred years ago, or Tuesday. All the fires were out when I left.'] }],
    errands: [
      { id: 'marks', npc: 'mott', title: 'Makers’ Marks', ask: [['Mott', 'Every founder stamped a wall when they finished here. My mother’s is one of them.'], ['Mott', 'I can’t go in past the fires. Would you find the three old stamps and tell me which has a wren on it?']], steps: [{ type: 'find', look: 'stamp', text: 'Find three founders’ stamps', label: 'Look at the stamp', at: [[-10, 48], [-58, 60], [58, 64]] }], done: [['Mott', 'By the west sluice. Of course. She hated the heat.']], reward: { coin: 55, item: 'brick', xp: 180 } },
      { id: 'leather', npc: 'mott', needs: 'marks', title: 'A New Skin for the Bellows', ask: [['Mott', 'With the good leather I could get one bellows breathing. Ember husks have it, out on the west gallery.'], ['Mott', 'They face the fire. They always face the fire.']], steps: [{ type: 'steal', look: 'hide', text: 'Take the bellows leather from the west gallery', label: 'Take the leather', at: [[-31, 57]], guards: ['emberhusk', 'emberhusk'] }], done: [['Mott', 'Hear that? In, and out. It sounds like somebody asleep. I’d forgotten this place could be kind.']], reward: { coin: 80, item: 'candle', xp: 200 } }],
  },
  lowlamp: {
    people: [tinker(-4, 90, 0.3, 'Salt. Everyone down here sells me salt. I have so much salt.')],
    errands: [
      { id: 'uncounted', npc: 'mab', title: 'Three Dark Lamps', ask: [['Mab', 'I keep getting to six hundred and losing my place. There are three little lamps out there that somebody has let go cold.'], ['Mab', 'They’re only small. But I can’t count a thing that isn’t lit.']], steps: [{ type: 'find', look: 'lamp', text: 'Trim and light three small lamps', label: 'Light the small lamp', at: [[-44, 62], [-52, 8], [6, 6]] }], done: [['Mab', 'Six hundred and thirteen, fourteen, fifteen. Oh, that’s lovely. Say nothing. Let me have a minute of that.']], reward: { coin: 50, item: 'thimble', xp: 160 } },
      { id: 'board', npc: 'seld', after: 'q3', title: 'The Night-shift Board', ask: [['Seld', 'The night shift’s names are chalked on a board in the east road. Forty-one of them.'], ['Seld', 'The salted ones are standing round it. I think that they’re trying to read it. Go softly, will you? They were good people.']], steps: [{ type: 'steal', look: 'letter', text: 'Bring back the night-shift names from the east road', label: 'Take the names', at: [[62, -14]], guards: ['salthusk', 'salthusk', 'salthusk'] }], done: [['Seld', 'Anders. Bel. Corrie. Little Dunn. I’ll read them all out at supper. Every supper, until somebody answers.']], reward: { coin: 70, item: 'glass', xp: 190 } }],
  },
  tidewick: {
    people: [tinker(-14, 78, 2.4, 'A harbour! Customers! …They’ve all gone to stand in a field, you say.')],
    errands: [
      { id: 'nets', npc: 'fenna', title: 'Lines Gone Slack', ask: [['Fenna', 'When the water stopped, the mooring lines fell in heaps. Three good ones. I spliced them myself.'], ['Fenna', 'You’ll want them, if you want a ship that stays put.']], steps: [{ type: 'find', look: 'rope', text: 'Gather three mooring lines along the quays', label: 'Coil the line', at: [[-62, 22], [46, 36], [60, -12]] }], done: [['Fenna', 'Look at that splice. I don’t remember learning it, but my hands do. That’s something, isn’t it?']], reward: { coin: 75, item: 'reed', xp: 230 } },
      { id: 'whistle2', npc: 'ione', after: 'q3', title: 'The Dog’s Whistle', ask: [['Ione', 'There was a brass bell that called the harbour dog home. Some of the drowned guard have it, by the south quay.'], ['Ione', 'They were always asleep on watch. I am counting on that.']], steps: [{ type: 'steal', look: 'bell', text: 'Take the dog’s bell from the sleeping watch', label: 'Take the brass bell', at: [[34, -44]], guards: ['tidehusk', 'tidehusk', 'tidehusk'] }], done: [['Ione', 'Ansel bought this. He was nine. He wanted the dog to know that it was him.']], reward: { coin: 90, item: 'brick', xp: 260 } }],
  },
  longstair: {
    people: [tinker(-6, 112, 2.6, 'I’m not fighting. I’m selling to people who are fighting. It’s much braver.'), { id: 'joss', name: 'Joss the Courier', x: 8, z: 96, yaw: -0.8, cast: 'villager1', idle: ['I read my letter. It said “be brave, and take a hat”. I’ve got the hat.'] }],
    errands: [
      { id: 'water', npc: 'joss', title: 'Water for the Wall', ask: [['Joss', 'They’ve put me in charge of water. There are three flasks about the yard and I’ve lost every one.']], steps: [{ type: 'find', look: 'flask', text: 'Find three water flasks around the yard', label: 'Take the flask', at: [[-16, 82], [16, 54], [-8, 70]] }], done: [['Joss', 'Right. Water. I can do water. If you see my hat going over the wall, I’m under it.']], reward: { coin: 90, item: 'wool', xp: 280 } },
      { id: 'horn', npc: 'joss', needs: 'water', after: 'q5', title: 'The Courier’s Bell', ask: [['Joss', 'There was a courier on the field before the wall closed. She rang a bell so that people could find her.'], ['Joss', 'It’s out there, past the broken wall, and there are two big ones looking at it.']], steps: [{ type: 'steal', look: 'bell', text: 'Recover the courier’s bell from the field', label: 'Take the courier’s bell', at: [[22, -58]], guards: ['bulwark', 'husk', 'husk'] }], done: [['Joss', 'I’ll carry it on the long road, when there’s a road again. Every turn. So that people can find me.']], reward: { coin: 110, item: 'candle', xp: 320 } }],
  },
  spire: {
    people: [tinker(-4, 121, 2.4, 'Last stop. Everything’s half price. Nobody’s ever asked me why.'), { id: 'arl', name: 'Widow Arl', x: 6, z: 110, yaw: -0.4, cast: 'villager2', idle: ['I walked here to ask for my dog’s name back. It seemed a small thing to ask.'] }],
    errands: [
      { id: 'names', npc: 'arl', title: 'Say My Name', ask: [['Arl', 'Pilgrims scratched their names on stones so that the hill would know them. Mine is up there.'], ['Arl', 'Read them aloud as you pass. Any you find. It does them good to be said.']], steps: [{ type: 'find', look: 'stone', text: 'Read three pilgrims’ stones aloud', label: 'Say the name', at: [[-22, 72], [-52, 38], [-14, -4]] }], done: [['Maren', 'Tam Brakkason. Ysmere Vaunt. And one that says “Arl, and Button”.'], ['Arl', 'Button! Button. Oh, he was a terrible dog.']], reward: { coin: 90, item: 'wool', xp: 260 } },
      { id: 'lantern', npc: 'arl', needs: 'names', title: 'The Pilgrims’ Lantern', ask: [['Arl', 'They carried one lantern up between them. It is still lit. I can see it from here, on the second terrace.'], ['Arl', 'Two big ones stand over it. They’ve their backs to the road.']], steps: [{ type: 'steal', look: 'lamp', text: 'Lift the pilgrims’ lantern from the second terrace', label: 'Take the lantern', at: [[-44, 36]], guards: ['bulwark', 'bulwark'] }], done: [['Arl', 'I’ll hold it up. You’ll see it from the top, if you look back. Do look back.']], reward: { coin: 120, item: 'candle', xp: 300 } }],
  },
};
