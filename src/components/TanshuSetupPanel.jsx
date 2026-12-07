import { canEditTanshu } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';
import TanshuCapabilities from './TanshuCapabilities.jsx';
import TanshuProfileForm from './TanshuProfileForm.jsx';

// The Tanshu Setup screen: what Tanshu sells and to whom, bound to tanshu/profile/* and tanshu/capability/*. Everyone signed in reads;
// MANAGER and ADMIN edit (the server enforces it too). There is no draft: every Save writes.
export default function TanshuSetupPanel() {
  const { user } = useSession();
  const canEdit = canEditTanshu(user?.role);
  return (
    <div className="card form-card" id="tanshuSetup">
      <TanshuProfileForm canEdit={canEdit} />
      <TanshuCapabilities canEdit={canEdit} />
    </div>
  );
}
