// Invented teams and players. Order is batting order; `bowls` marks the bowlers.
export const OVERS = 20;

const team = (name, short, players) => ({
  name,
  short,
  players: players.map(([player, bowls = false]) => ({ name: player, bowls })),
});

export const TEAMS = [
  team('Coastal Comets', 'COM', [
    ['Arjun Velan'],
    ['Rehan Qadri'],
    ['Dev Marwah'],
    ['Nikhil Sorab'],
    ['Kabir Thind'],
    ['Imran Lodhi', true],
    ['Tarun Bisht', true],
    ['Sameer Gokhre', true],
    ['Vikas Rautela', true],
    ['Joel Pinto', true],
    ['Manav Khurd', true],
  ]),
  team('Hilltop Hawks', 'HAW', [
    ['Pranav Iyenkar'],
    ['Zaid Mirchandani'],
    ['Aditya Bhonsle'],
    ['Farhan Contractor'],
    ['Ishaan Deol'],
    ['Lakshay Rana', true],
    ['Ravi Teja Bandla', true],
    ['Omkar Phadke', true],
    ['Sahil Bakshi', true],
    ['Chetan Murmu', true],
    ['Yusuf Darzi', true],
  ]),
];
