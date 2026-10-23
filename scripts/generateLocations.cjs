const fs = require('fs');
const path = require('path');
const { State, City } = require('../client/node_modules/country-state-city');

const states = State.getStatesOfCountry('IN');
const sortedStates = states.map(s => s.name).sort((a, b) => a.localeCompare(b));

const stateCitiesMap = {};
for (const s of states) {
  const cities = City.getCitiesOfState('IN', s.isoCode);
  const cityNames = Array.from(new Set(cities.map(c => c.name.trim()))).filter(Boolean).sort((a, b) => a.localeCompare(b));
  stateCitiesMap[s.name] = cityNames;
}

const fileContent = `// Complete list of 28 Indian States and 8 Union Territories (Total: 36)
// Sourced from country-state-city maintained dataset

export const INDIAN_STATES = ${JSON.stringify(sortedStates, null, 2)};

export const STATE_CITIES_MAP = ${JSON.stringify(stateCitiesMap, null, 2)};

const STATE_ALIASES = {
  'orissa': 'Odisha',
  'uttaranchal': 'Uttarakhand',
  'pondicherry': 'Puducherry',
  'jammu and kashmir': 'Jammu and Kashmir',
  'jammukashmir': 'Jammu and Kashmir',
  'andaman nicobar': 'Andaman and Nicobar Islands',
  'andamannicobarislands': 'Andaman and Nicobar Islands',
  'dadra and nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu',
  'daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'dadranagarhavelidamananddiu': 'Dadra and Nagar Haveli and Daman and Diu',
  'delhi': 'Delhi',
  'nct of delhi': 'Delhi',
  'nctofdelhi': 'Delhi',
  'national capital territory of delhi': 'Delhi'
};

const CITY_ALIASES = {
  'bangalore': 'Bengaluru',
  'bombay': 'Mumbai',
  'madras': 'Chennai',
  'calcutta': 'Kolkata',
  'gurgaon': 'Gurugram',
  'baroda': 'Vadodara',
  'cochin': 'Kochi',
  'trivandrum': 'Thiruvananthapuram',
  'poona': 'Pune',
  'benares': 'Varanasi',
  'banaras': 'Varanasi',
  'allahabad': 'Prayagraj',
  'pondicherry': 'Puducherry',
  'mysore': 'Mysuru',
  'mangalore': 'Mangaluru',
  'belgaum': 'Belagavi',
  'hubli': 'Hubballi',
  'gulbarga': 'Kalaburagi',
  'simla': 'Shimla',
  'gauhati': 'Guwahati'
};

export function normalizeName(name) {
  if (!name) return '';
  return String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function findOfficialStateName(input) {
  if (!input) return '';
  const trimmed = String(input).trim();
  // Exact match
  if (STATE_CITIES_MAP[trimmed]) return trimmed;
  // Normalized check
  const normInput = normalizeName(trimmed);
  if (STATE_ALIASES[normInput]) return STATE_ALIASES[normInput];
  for (const state of INDIAN_STATES) {
    if (normalizeName(state) === normInput) return state;
  }
  return '';
}

export function getCitiesForState(stateName) {
  const official = findOfficialStateName(stateName);
  if (!official) return [];
  return STATE_CITIES_MAP[official] || [];
}

export function findOfficialCityName(stateName, cityInput) {
  if (!cityInput) return '';
  const cities = getCitiesForState(stateName);
  if (!cities.length) return '';
  const trimmed = String(cityInput).trim();
  if (cities.includes(trimmed)) return trimmed;
  const normInput = normalizeName(trimmed);
  const aliasTarget = CITY_ALIASES[normInput];
  if (aliasTarget && cities.includes(aliasTarget)) return aliasTarget;
  for (const c of cities) {
    if (normalizeName(c) === normInput) return c;
  }
  return '';
}

export function isCityInState(stateName, cityInput) {
  return !!findOfficialCityName(stateName, cityInput);
}
`;

const dir = path.join(__dirname, '../client/src/data');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'indiaLocations.js'), fileContent, 'utf-8');
console.log('indiaLocations.js regenerated successfully!');
