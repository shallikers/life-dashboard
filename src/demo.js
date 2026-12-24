// Made-up people for trying the app. Dates move with today, so there is always something to see.
function demoData(today) {
  var d = function (n) { return Core.iso(today + n); }, m = d(0).slice(0, 7), last = Core.iso(Core.num(m + '-01') - 1).slice(0, 7), before = Core.iso(Core.num(last + '-01') - 1).slice(0, 7), y = +d(0).slice(0, 4);
  var CA = 'Canada', VN = 'Vietnam', JP = 'Japan', line = function (id, name, where, amount, currency, per) { return { id: id, name: name, where: where, amount: String(amount), currency: currency, per: per, from: '', to: '', part: '', group: id === 'b3' ? 'Bills' : id === 'b4' ? 'Health cover' : '' }; };
  return {
    Settings: [['home', CA], ['live', VN], ['first', d(-120)], ['homeMoney', 'CAD'], ['liveMoney', 'VND'], ['rate', '18500'], ['budget', 'Yes'], ['statementsFrom', before], ['warn', '14'], ['me', 'alex'], ['wealth', 'Yes'], ['fitness', 'Yes'], ['stepsAim', '9000'], ['runsAim', '2'], ['runKmAim', '10'], ['swimsAim', '1'], ['swimMAim', '1000']].map(function (x) { return { id: x[0], value: x[1] }; }),
    People: [{ id: 'alex', name: 'Alex', start: CA, stay: '90', leaveBy: '', report: 'No', reportBy: '', leaveFor: '', reportFor: '', extend: '', visaBy: '' }, { id: 'priya', name: 'Priya', start: CA, stay: '90', leaveBy: '', report: 'No', reportBy: '', leaveFor: '', reportFor: '', extend: '', visaBy: '' }],
    Checklist: [], House: [], 'Pay and Interest': [{ id: 'pay1', date: last + '-25', kind: 'Pay', amount: '4100', tax: '820', note: '', net: '3080', ni: '', nest: '200', basic: '4100', extra: '', allow: '', many: '' }], 'Days Worked': [], 'Key Dates': [],
    'Runs and Swims': (function () { var l = [], k = 0; for (var n = -100; n < 0; n++) { if ((n * 7 + 700) % 3 === 1 && n % 5) l.push({ id: 'r' + ++k, date: d(n), kind: 'Run', metres: String(4200 + (k * 737) % 3900), seconds: String(1500 + (k * 311) % 1300), heart: String(138 + k % 14) }); if (n % 7 === -3) l.push({ id: 'r' + ++k, date: d(n), kind: 'Swim', metres: String(700 + (k * 97) % 600), seconds: String(1500 + (k * 53) % 500), heart: '' }); } return l; })(),
    Segments: [{ id: 'river', name: 'River Loop', metres: '2100', start: '', end: '' }],
    'Segment Times': [[-60, 702], [-41, 688], [-22, 671], [-6, 683]].map(function (x, i) { return { id: 't' + i, segment: 'river', run: '', date: d(x[0]), seconds: String(x[1]) }; }),
    Daily: (function () { var l = []; for (var n = -100; n < 0; n++) l.push({ id: 'day' + d(n), date: d(n), steps: String(6500 + Math.abs(n * 1931) % 5200), sleep: (6.2 + Math.abs(n * 7) % 19 / 10).toFixed(1), rest: String(58 - Math.floor((n + 100) / 25)), vo2: String(41 + Math.floor((n + 100) / 50)) }); return l; })(),
    Limits: [{ id: 'l1', person: 'alex', country: CA, from: y + '-01-01', to: y + '-12-31', kind: 'No more than', days: '182', count: 'Every day' }, { id: 'l2', person: 'priya', country: VN, from: y + '-01-01', to: y + '-12-31', kind: 'At least', days: '30', count: 'Every day' }],
    Accounts: [{ id: 'maple', name: 'Maple Bank', owner: 'alex', where: 'Outside', currency: 'CAD', statements: 'Every month', due: '1' }, { id: 'lotus', name: 'Lotus Card', owner: '', where: 'Inside', currency: 'VND', statements: 'Every month', due: '1' }],
    'Budget Lines': [line('b1', 'Day to day', 'Inside', 900000, 'VND', 'Day'), line('b2', 'Flat', 'Inside', 14000000, 'VND', 'Month'), line('b3', 'Storage unit', 'Outside', 120, 'CAD', 'Month'), line('b4', 'Health cover', 'Outside', 2400, 'CAD', 'Year')],
    Flights: [
      { id: 'f1', leave: d(-60), arrive: d(-59), from: CA, to: VN, people: 'alex, priya', flight: 'MP 101', status: 'Caught it' },
      { id: 'f2', leave: d(-9), arrive: d(-9), from: VN, to: JP, people: 'priya', flight: 'MP 220', status: 'Caught it' },
      { id: 'f3', leave: d(-1), arrive: d(-1), from: JP, to: VN, people: 'priya', flight: 'MP 221', status: 'Booked' },
      { id: 'f4', leave: d(24), arrive: d(24), from: VN, to: JP, people: 'alex, priya', flight: 'MP 224', status: 'Booked', leaveAt: '09:40', leaveFrom: '1', arriveAt: '16:55', arriveTo: '3' },
      { id: 'f5', leave: d(38), arrive: d(38), from: JP, to: VN, people: 'alex, priya', flight: 'MP 225', status: 'Booked', leaveAt: '18:20', leaveFrom: '3', arriveAt: '22:10', arriveTo: '1' }],
    Statements: [{ id: 's1', account: 'maple', month: before, added: d(-30) }, { id: 's2', account: 'lotus', month: before, added: d(-30) }, { id: 's3', account: 'maple', month: last, added: d(-1) }],
    Spending: (function () {
      var i = 0, p = function (day, name, amt, group, kind, where, cur, acc) { return { id: 'p' + ++i, date: last + '-' + ('0' + day).slice(-2), name: name, amount: String(amt), currency: cur || 'VND', where: where || 'Inside', group: group, kind: kind || 'Everyday', account: acc || 'lotus' }; };
      return [p(2, 'Green Market', 820000, 'Food shopping'), p(5, 'Noodle House', 410000, 'Eating out'), p(6, 'City Cabs', 180000, 'Transport'), p(9, 'Green Market', 1150000, 'Food shopping'), p(11, 'Harbour Grill', 1320000, 'Eating out'), p(13, 'Corner Pharmacy', 260000, 'Health'), p(16, 'Green Market', 940000, 'Food shopping'), p(19, 'City Cabs', 210000, 'Transport'), p(23, 'Lantern Cafe', 530000, 'Eating out'), p(1, 'Flat', 14000000, 'Rent', 'Regular'), p(8, 'Office chair', 5200000, 'Home', 'One-off'), p(20, 'Metro Electronics', 3900000, 'Other', 'Ask me'), p(3, 'Storage unit', 120, 'Bills', 'Regular', 'Outside', 'CAD', 'maple'), p(14, 'Cloud Photos', 4.99, 'Fun', 'Everyday', 'Outside', 'CAD', 'maple')];
    })(),
    'Regular Payments': [{ id: 'r1', name: 'Storage unit', amount: '120', currency: 'CAD', per: 'Month', account: 'maple', status: 'Yes', seen: '', how: 'Direct Debit', starts: '', next: 'Stays' }, { id: 'r2', name: 'Example Insurance', amount: '24.50', currency: 'CAD', per: 'Month', account: 'maple', status: 'Ask me', seen: last + '-24' }],
    Cash: [{ id: 'c1', date: d(-30), amount: '6000000', account: 'lotus', spread: '' }, { id: 'c2', date: d(-18), amount: '6000000', account: 'lotus', spread: '' }, { id: 'c3', date: d(-7), amount: '6000000', account: 'lotus', spread: '' }]
  };
}
function demoWealth(today) {
  var d = function (n) { return Core.iso(today + n); }, y = +Core.iso(today).slice(0, 4), v = function (holding, date, amount) { return { id: holding + date, holding: holding, date: date, amount: String(amount) }; }, hold = function (id, name, kind, ask, note) { return { id: id, name: name, kind: kind, ask: ask || 'No', note: note || '' }; };
  return {
    Holdings: [hold('pen', 'Workplace pension', 'Pension', 'Every quarter'), hold('isa', 'Shares account', 'ISA', 'Every quarter'), hold('cash', 'Savings', 'Savings'), hold('home', 'House in Canada', 'House', 'No', 'Estimate'), hold('loan', 'Mortgage', 'Mortgage'), hold('biz', 'Company shares', 'Not counted')],
    Values: [v('pen', d(-95), 402000), v('isa', d(-95), 88000), v('cash', d(-95), 30000), v('home', d(-95), 500000), v('loan', d(-95), 64000), v('pen', d(-9), 410000), v('isa', d(-9), 91500), v('cash', d(-9), 31000), v('loan', d(-9), 61000)],
    Funds: [{ id: 'f1', holding: 'isa', date: d(-9), name: 'World shares', paid: '52000', amount: '66500' }, { id: 'f2', holding: 'isa', date: d(-9), name: 'Bonds', paid: '26000', amount: '25000' }],
    'Yearly Spending': [['rent', 'Flat', 21600, 'About 1,800 a month'], ['day', 'Day to day', 24000, 'About 2,000 a month'], ['health', 'Health cover', 4800, 'Likely to rise with age'], ['let', 'Rent from the house', -9000, 'After costs']].map(function (r) { return { id: r[0], name: r[1], amount: String(r[2]), note: r[3] }; }),
    Plan: [['born', (y - 58) + '-03-12'], ['retire', (y + 3) + '-04'], ['state', 9000], ['stateFrom', (y + 7) + '-04'], ['payIn', 1200], ['payUntil', (y + 1) + '-03'], ['payThen', 800], ['mortPay', 1500], ['mortRate', 4.5], ['inherit', 150000], ['inheritOn', (y + 10) + '-12'], ['liveTax', 3000]].map(function (r) { return { id: r[0], value: String(r[1]) }; }),
    Assumptions: [{ id: 'a1', name: 'The house is kept, and its value only keeps up with inflation' }]
  };
}
if (typeof module !== 'undefined') module.exports = demoData;
