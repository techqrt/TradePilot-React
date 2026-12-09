import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { updateContact } from '../api/contacts.js';
import { isStale, withExpected } from '../api/stale.js';
import { SERVER_FIELDS, changesOf, contactSchema, valuesOf } from '../format/contactForm.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import StaleNotice from './StaleNotice.jsx';
import ContactFields from './ContactFormParts.jsx';

// Edit contact, bound to PUT companies/contact/update/. Shown inside the contact page in place of the three cards. The company
// cannot be changed (the server ignores it), so it is shown as text only.
export default function ContactEditForm({ contact, onSaved, onCancel, onReload }) {
  const [formError, setFormError] = useState(null);
  const [stale, setStale] = useState(false);
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({ resolver: yupResolver(contactSchema), defaultValues: valuesOf(contact) });
  const values = watch();
  // A blanked name is not sendable, but it must still enable Save so the "required" message appears instead of a silent dead button.
  const changed = Object.keys(changesOf(values, contact)).length > 0 || (values.fullName || '').trim() === '';

  const onSubmit = async (submitted) => {
    setFormError(null);
    const changes = changesOf(submitted, contact);
    if (Object.keys(changes).length === 0) return;
    try {
      onSaved(await updateContact(withExpected({ contact_id: contact.contactId, ...changes }, contact)));
    } catch (error) {
      if (isStale(error)) { setStale(true); return; }
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => SERVER_FIELDS[field]);
      shown.forEach(([field, messages]) => setError(SERVER_FIELDS[field], { type: 'server', message: messages.join(' ') }));
      if (error.status === 409) setError('email', { type: 'server', message: error.message });
      else if (shown.length === 0) setFormError(error);
    }
  };

  return (
    <form className="card form-card mt-3 mb-3" id="contactEditForm" noValidate onSubmit={handleSubmit(onSubmit)}>
      <div className="section-title">Company</div>
      <p className="mb-3" id="contactEditCompany">
        {contact.companyId ? <Link to={`/company?id=${contact.companyId}`}>{contact.companyName}</Link> : 'Unknown'}
        <span className="text-secondary small"> · a contact cannot be moved to another company</span>
      </p>
      <ContactFields register={register} errors={errors} />
      {stale && <StaleNotice onReload={onReload} />}
      <ApiErrorAlert error={formError} />
      <div className="form-actions">
        <button type="button" className="btn btn-light" onClick={onCancel} disabled={isSubmitting}>Cancel</button>
        <button className="btn btn-brand text-white" type="submit" disabled={isSubmitting || !changed || stale} title={changed ? undefined : 'Nothing has been changed yet'}>
          {isSubmitting ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}
