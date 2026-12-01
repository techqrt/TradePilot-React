import { useSession } from '../auth/session.js';

// "Good morning, <name>" for the signed-in user, by the browser's own clock. No name is shown until the server has given it.
export default function DashboardGreeting() {
  const { user } = useSession();
  const hour = new Date().getHours();
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  return <h1 id="dashboardGreeting" className="text-break">Good {part}{user?.name ? `, ${user.name}` : ''} ✦</h1>;
}
