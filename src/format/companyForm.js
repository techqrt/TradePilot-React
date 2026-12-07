import * as yup from 'yup';
import { personId } from './people.js';

const MAX = 'Ensure this field has no more than 255 characters.';

// Shape and length rules in the server's wording, shared by Add company and Edit company. The domain rule is a
// screen-only convenience: the server accepts any text up to 255 characters, but a pasted web address is never a
// valid primary domain.
export const rules = {
  displayName: yup.string().trim().required('This field is required.').max(255, MAX),
  primaryDomain: yup.string().trim().max(255, MAX).matches(/^[^\s/]*$/, 'Enter the domain only, for example example.com (no spaces, no http:// and no path).'),
  countryCode: yup.string().trim().matches(/^([A-Za-z]{2})?$/, 'Use the two-letter country code, for example US or DE.'),
  externalRef: yup.string().trim().max(255, MAX),
};

// Server field name -> form field name
export const SERVER_FIELDS = { display_name: 'displayName', entity_kind: 'entityKind', primary_domain: 'primaryDomain', country_code: 'countryCode', owner_id: 'owner', external_ref: 'externalRef' };


// Only the fields that differ from the loaded company. The API clears a field with null, the name and type can
// never be cleared, and an update with nothing in it is a 400, so nothing is ever sent when nothing changed.
export function changesOf(values, company, user) {
  const body = {};
  const name = (values.displayName || '').trim();
  if (name && name !== company.displayName) body.display_name = name;
  if (values.entityKind && values.entityKind !== company.entityKind) body.entity_kind = values.entityKind;
  const domain = (values.primaryDomain || '').trim();
  if (domain !== (company.primaryDomain || '')) body.primary_domain = domain || null;
  const country = (values.countryCode || '').trim().toUpperCase();
  if (country !== (company.countryCode || '')) body.country_code = country || null;
  const reference = (values.externalRef || '').trim();
  if (reference !== (company.externalRef || '')) body.external_ref = reference || null;
  const picked = personId(values.owner, user?.userId);
  if (picked && company.ownerId !== picked) body.owner_id = picked;
  if (values.owner === 'none' && company.ownerId) body.owner_id = null;
  return body;
}

