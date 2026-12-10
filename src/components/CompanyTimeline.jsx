import { useCompanyId } from '../hooks/useCompanySection.js';
import ContactTimeline from './ContactTimeline.jsx';

// The company page's history of every contact and of the company itself (GET notes-actions/timeline/get_all/?company_id=), read-only.
export default function CompanyTimeline() {
  const id = useCompanyId();
  if (!id) return null;
  return <ContactTimeline key={id} companyId={id} scope="company" />;
}
