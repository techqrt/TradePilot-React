// Route names whose content comes from the server. Every other screen still shows sample data and is
// marked with a visible "Demo data" badge, so nobody mistakes it for real data. Add a name here in
// the same change that binds the screen and removes its sample data.
export const BOUND_PAGES = new Set(['companies', 'settings']);

export const DEMO_BADGE_HTML = '<div class="alert alert-warning py-2 small d-flex align-items-center gap-2 mb-3" role="note"><i class="bi bi-info-circle"></i><span><b>Demo data.</b> This screen is not connected to the server yet; the names and figures below are samples.</span></div>';
