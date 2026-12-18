import { Country, State, City } from 'country-state-city';
import { INDIAN_STATES, getCitiesForState, findOfficialStateName } from '../data/indiaLocations.js';

let cachedCountries = null;

/**
 * Returns sorted Geo-Master Level 1 country names with India first.
 */
export function getCountryOptions() {
  if (!cachedCountries) {
    const all = Country.getAllCountries().map((c) => c.name);
    const others = all.filter((name) => name.toLowerCase() !== 'india').sort((a, b) => a.localeCompare(b));
    cachedCountries = ['India', ...others];
  }
  return cachedCountries;
}

function findCountryObj(countryName) {
  const clean = String(countryName || 'India').trim().toLowerCase();
  return Country.getAllCountries().find(
    (c) => c.name.toLowerCase() === clean || c.isoCode.toLowerCase() === clean
  );
}

/**
 * Returns Geo-Master Level 2 state/province options for a given country name.
 */
export function getStateOptions(countryName) {
  const country = findCountryObj(countryName);
  if (!country) return [];

  if (country.isoCode === 'IN') {
    const cscStates = State.getStatesOfCountry('IN').map((s) => findOfficialStateName(s.name) || s.name);
    const merged = Array.from(new Set([...INDIAN_STATES, ...cscStates]));
    return merged.sort((a, b) => a.localeCompare(b));
  }

  return State.getStatesOfCountry(country.isoCode)
    .map((s) => s.name)
    .sort((a, b) => a.localeCompare(b));
}

function findStateObj(countryIso, stateName) {
  const clean = String(stateName || '').trim().toLowerCase();
  if (!clean) return null;
  const states = State.getStatesOfCountry(countryIso);
  return (
    states.find((s) => s.name.toLowerCase() === clean || s.isoCode.toLowerCase() === clean) ||
    states.find((s) => (findOfficialStateName(s.name) || '').toLowerCase() === clean) ||
    null
  );
}

/**
 * Returns Geo-Master Level 3 district/city options filtered by country and state.
 */
export function getDistrictOptions(countryName, stateName) {
  if (!countryName || !stateName) return [];
  const country = findCountryObj(countryName);
  if (!country) return [];

  const stateObj = findStateObj(country.isoCode, stateName);
  const cscCities = stateObj
    ? City.getCitiesOfState(country.isoCode, stateObj.isoCode).map((c) => c.name)
    : [];

  if (country.isoCode === 'IN') {
    const localCities = getCitiesForState(stateName) || [];
    const merged = Array.from(new Set([...localCities, ...cscCities]));
    return merged.sort((a, b) => a.localeCompare(b));
  }

  return Array.from(new Set(cscCities)).sort((a, b) => a.localeCompare(b));
}
