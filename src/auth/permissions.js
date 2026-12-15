// Presentation only. The backend decides what a role may do and answers 403 otherwise; hiding a
// menu entry here is a courtesy, never a security control.
const ROLE_LABELS = {
  ADMIN: 'Administrator',
  MANAGER: 'Manager',
  SALES: 'Sales',
};

export const isKnownRole = (role) => Object.hasOwn(ROLE_LABELS, role);

export const roleLabel = (role) => (isKnownRole(role) ? ROLE_LABELS[role] : 'Unknown role');

// Pages (route names) a signed-in user whose role is missing or unrecognised may still see.
// This is the "least access" set. Known roles see every page until the backend defines
// per-role restrictions; add them here when it does.
const LEAST_ACCESS_PAGES = new Set(['dashboard']);

export const canSeePage = (role, page) => isKnownRole(role) || LEAST_ACCESS_PAGES.has(page);

export const ROLE_OPTIONS = Object.keys(ROLE_LABELS);

// auth/user/create/ is ADMIN only on the server (403 otherwise); this only decides whether to show the form.
export const canCreateUsers = (role) => role === 'ADMIN';
// The user list with email and inactive accounts, edit and reset password are ADMIN only on the server too.
// tanshu/profile/update and tanshu/capability/* writes are MANAGER or ADMIN on the server (403 otherwise); everyone signed in reads.
export const canEditTanshu = (role) => role === 'ADMIN' || role === 'MANAGER';
export const canManageUsers = (role) => role === 'ADMIN';
// Activating a scoring setup (scoring/config/activate/) is for an ADMIN only.
export const canActivateScoring = (role) => role === 'ADMIN';

// companies/company/update/ is allowed to the person who created the company, its sales owner, a MANAGER or an ADMIN
// (403 otherwise). This only decides whether to enable the Edit button; the server stays the real control.
export const canEditCompany = (user, company) => Boolean(user?.userId && company
  && (user.role === 'ADMIN' || user.role === 'MANAGER' || company.createdById === user.userId || company.ownerId === user.userId));

// research/run/cancel/ is allowed to the person who asked for the run, the company's sales owner or CREATOR (since backend b072743; before it the
// creator alone got 403), a MANAGER or an ADMIN (403 otherwise). `companyOwnerId` undefined = not looked up yet.
export const canCancelRun = (user, run, companyOwnerId, companyCreatorId) => Boolean(user?.userId && run
  && (user.role === 'ADMIN' || user.role === 'MANAGER' || run.requestedById === user.userId || (companyOwnerId != null && companyOwnerId === user.userId)
    || (companyCreatorId != null && companyCreatorId === user.userId)));

// companies/company/delete/ is for a MANAGER or an ADMIN only (creating or owning the company is not enough). Only decides whether to
// enable "Delete"; the server stays the real control.
export const canDeleteCompany = (user) => Boolean(user?.userId && (user.role === 'ADMIN' || user.role === 'MANAGER'));

// companies/contact/update/ is allowed to the person who added the contact, the sales owner of its company, a MANAGER or an ADMIN
// (403 otherwise). A contact carries its creator but NOT its company's owner, so `companyOwnerId` comes from the company when the
// screen has looked it up (undefined = not looked up yet). Only decides whether to enable Edit; the server stays the real control.
export const canEditContact = (user, contact, companyOwnerId) => Boolean(user?.userId && contact
  && (user.role === 'ADMIN' || user.role === 'MANAGER' || contact.createdById === user.userId || companyOwnerId === user.userId));

// companies/contact/delete/ is narrower than update: only the person who added the contact, a MANAGER or an ADMIN (owning the company is
// not enough). Only decides whether to enable "Delete"; the server stays the real control.
export const canDeleteContact = (user, contact) => Boolean(user?.userId && contact
  && (user.role === 'ADMIN' || user.role === 'MANAGER' || contact.createdById === user.userId));

// notes-actions/action/update_status/ is allowed to the follow-up's creator, its assignee, a MANAGER or an ADMIN (403 otherwise).
// Only decides whether to enable "Change status"; the server stays the real control.
export const canChangeStatus = (user, action) => Boolean(user?.userId && action
  && (user.role === 'ADMIN' || user.role === 'MANAGER' || action.createdById === user.userId || action.assignedToId === user.userId));

// evidence/conflict/resolve/ is for a MANAGER or an ADMIN only. Only decides whether to enable "Decide"; the server stays the real
// control.
export const canResolveConflict = (user) => Boolean(user?.userId && (user.role === 'ADMIN' || user.role === 'MANAGER'));

// companies/company/merge_preview and merge are for a MANAGER or an ADMIN only. Only decides whether to show the merge section.
// Confirming a researched claim (evidence/claim/verify/): MANAGER or ADMIN; SALES gets a 403.
export const canVerifyClaim = (user) => Boolean(user?.userId && (user.role === 'ADMIN' || user.role === 'MANAGER'));

// Marking a contact verified (companies/contact/verify/): MANAGER or ADMIN; SALES gets a 403.
export const canVerifyContact = (user) => Boolean(user?.userId && (user.role === 'ADMIN' || user.role === 'MANAGER'));

export const canMergeCompanies = (user) => Boolean(user?.userId && (user.role === 'ADMIN' || user.role === 'MANAGER'));

// research/criteria/update and delete: the creator, a MANAGER or an ADMIN (403 otherwise); everyone signed in reads and uses a set.
export const canChangeCriteria = (user, set) => Boolean(user?.userId && set && (user.role === 'ADMIN' || user.role === 'MANAGER' || set.createdById === user.userId));
