import { BUYING_ROLE, CHANNEL, DEPARTMENT, INFLUENCE, SENIORITY } from '../format/contact.js';
import { Field } from './CompanyFormParts.jsx';

function Choice({ id, label, options, name, register, errors }) {
  return (
    <Field id={id} label={label} error={errors[name]}>
      <select id={id} className={`form-select${errors[name] ? ' is-invalid' : ''}`} {...register(name)}>
        <option value="">Not set</option>
        {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </Field>
  );
}

// The person and contact-detail fields both Add contact and Edit contact show.
export default function ContactFields({ register, errors }) {
  const invalid = (name) => `form-control${errors[name] ? ' is-invalid' : ''}`;
  return (
    <>
      <div className="section-title">Person</div>
      <div className="row g-3">
        <Field id="contactFullName" label="Full name *" error={errors.fullName}>
          <input id="contactFullName" className={invalid('fullName')} autoComplete="off" aria-invalid={Boolean(errors.fullName)} {...register('fullName')} />
        </Field>
        <Field id="contactJobTitle" label="Job title" error={errors.jobTitle}>
          <input id="contactJobTitle" className={invalid('jobTitle')} placeholder="e.g. Head of Sourcing" autoComplete="off" {...register('jobTitle')} />
        </Field>
        <Choice id="contactSeniority" label="Seniority" name="seniority" options={SENIORITY} register={register} errors={errors} />
        <Choice id="contactDepartment" label="Department" name="department" options={DEPARTMENT} register={register} errors={errors} />
        <Choice id="contactBuyingRole" label="Buying role" name="buyingRole" options={BUYING_ROLE} register={register} errors={errors} />
        <Choice id="contactInfluence" label="Influence" name="influenceLevel" options={INFLUENCE} register={register} errors={errors} />
      </div>
      <hr />
      <div className="section-title">How to reach them</div>
      <div className="row g-3">
        <Field id="contactEmail" label="Email" error={errors.email} hint="Saved in lower case. Must not already belong to another contact of this company.">
          <input id="contactEmail" type="email" className={invalid('email')} autoComplete="off" aria-invalid={Boolean(errors.email)} {...register('email')} />
        </Field>
        <Field id="contactPhone" label="Phone" error={errors.phone}>
          <input id="contactPhone" className={invalid('phone')} autoComplete="off" {...register('phone')} />
        </Field>
        <Field id="contactLinkedin" label="LinkedIn URL" error={errors.linkedinUrl} hint="A full web address, for example https://www.linkedin.com/in/name.">
          <input id="contactLinkedin" className={invalid('linkedinUrl')} autoComplete="off" aria-invalid={Boolean(errors.linkedinUrl)} {...register('linkedinUrl')} />
        </Field>
        <Choice id="contactChannel" label="Preferred channel" name="preferredChannel" options={CHANNEL} register={register} errors={errors} />
        <Field id="contactExternalRef" label="External reference" error={errors.externalRef} hint="Your own id for this person, if you keep one.">
          <input id="contactExternalRef" className={invalid('externalRef')} autoComplete="off" {...register('externalRef')} />
        </Field>
        <div className="col-md-6 d-flex align-items-center">
          <div className="form-check">
            <input id="contactDoNotContact" type="checkbox" className="form-check-input" {...register('doNotContact')} />
            <label className="form-check-label" htmlFor="contactDoNotContact">Do not contact</label>
            <div className="form-text">Tick this if the person has asked not to be contacted. It is shown in red wherever they appear.</div>
          </div>
        </div>
      </div>
    </>
  );
}
