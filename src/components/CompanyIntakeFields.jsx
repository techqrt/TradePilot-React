import { NOTES_TYPES } from '../format/companyIntake.js';
import { Field } from './CompanyFormParts.jsx';

export default function CompanyIntakeFields({ register, errors }) {
  const invalid = (field, base = 'form-control') => `${base}${errors[field] ? ' is-invalid' : ''}`;
  const input = (id, field, props) => (
    <input id={id} className={invalid(field)} autoComplete="off" aria-invalid={Boolean(errors[field])} {...props} {...register(field)} />
  );
  return (
    <>
      <div className="section-title mt-4">Brand, contact and notes (optional)</div>
      <div className="row g-3">
        <Field id="companyBrand" label="Brand name" error={errors.brandName} hint="Kept as another name of the company. Research searches with it too.">
          {input('companyBrand', 'brandName')}
        </Field>
        <Field id="companyContactName" label="Contact name" error={errors.contactName} hint="Saved as a contact of this company.">
          {input('companyContactName', 'contactName')}
        </Field>
        <Field id="companyContactEmail" label="Contact email" error={errors.contactEmail}>
          {input('companyContactEmail', 'contactEmail', { type: 'email' })}
        </Field>
        <Field id="companyContactPhone" label="Contact phone" error={errors.contactPhone}>
          {input('companyContactPhone', 'contactPhone', { type: 'tel' })}
        </Field>
        <Field id="companyNotesType" label="Notes type" className="col-md-4" error={errors.notesType}>
          <select id="companyNotesType" className={invalid('notesType', 'form-select')} {...register('notesType')}>
            <option value="">Not set</option>
            {Object.entries(NOTES_TYPES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </Field>
        <Field id="companyNotes" label="Notes" className="col-12" error={errors.notesText} hint="Saved as a note on the company.">
          <textarea id="companyNotes" rows={4} className={invalid('notesText')} aria-invalid={Boolean(errors.notesText)} {...register('notesText')} />
        </Field>
        <Field id="companyObjective" label="Research objective" className="col-12" error={errors.researchObjective} hint="Kept for the record.">
          {input('companyObjective', 'researchObjective', { placeholder: 'e.g. Find the buyer' })}
        </Field>
      </div>
    </>
  );
}
