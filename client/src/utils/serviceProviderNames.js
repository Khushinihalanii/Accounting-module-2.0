/**
 * A Service Provider Profile has one "Account Name / Service Provider Name" field and one
 * "Father's / Husband's Name" field. The record still has two columns for each; profiles saved
 * before the fields were merged may hold two different values, and those are shown together.
 */

export const PROVIDER_NAME_LABEL = 'Account Name / Service Provider Name';
export const PARENT_NAME_LABEL = "Father's / Husband's Name";

const joinDistinct = (...names) =>
  [...new Set(names.map((name) => String(name || '').trim()).filter(Boolean))].join(' / ');

/** Name used in lists and titles. */
export const providerName = (record) =>
  String(record?.serviceProviderName || '').trim() || String(record?.accountName || '').trim();

/** Both saved names when an older profile has two different ones. */
export const providerNameDetail = (record) => joinDistinct(record?.accountName, record?.serviceProviderName);

export const parentName = (record) => joinDistinct(record?.fatherName, record?.husbandName);

/**
 * Name columns to send to the server. On an edit an unchanged field is left out, so an older
 * profile keeps the two values it has.
 */
export function providerNamePayload({ name, parent }, existing = null) {
  const payload = {};
  const cleanName = String(name || '').trim();
  const cleanParent = String(parent || '').trim();
  if (!existing || cleanName !== providerName(existing)) {
    payload.accountName = cleanName;
    payload.serviceProviderName = cleanName;
  }
  if (!existing || cleanParent !== parentName(existing)) {
    payload.fatherName = cleanParent;
    payload.husbandName = '';
  }
  return payload;
}
