// Search shortcuts follow the app's existing navigation capabilities.
export function helpAccess({ role, admin, leadership, dashboard, refill, programs, specialty, research, specialties = [] }) {
  if (role === 'resident') {
    return { role, views: ['queue', 'formulary', 'chart'], admin, leadership, specialties: [] };
  }
  const exclusive = ['lab', 'pharmacy', 'social_work', 'physical_therapy'].includes(role);
  const views = [
    dashboard && !exclusive && 'dashboard',
    !['lab', 'pharmacy', 'physical_therapy'].includes(role) && 'queue',
    (leadership || role === 'undergraduate') && 'registration',
    (leadership || role === 'undergraduate') && 'undergrad-intake',
    (role === 'pharmacy' || (!exclusive && (leadership || role === 'undergraduate' || refill))) && 'pharmacy-queue',
    (role === 'lab' || (!exclusive && role !== 'undergraduate')) && 'board',
    (role === 'pharmacy' || (!exclusive && role !== 'undergraduate')) && 'formulary',
    (leadership || role === 'lab') && 'lab-import',
    role === 'lab' && 'lab-queue',
    programs && !['lab', 'pharmacy', 'social_work'].includes(role) && 'programs',
    specialty && !['lab', 'pharmacy', 'social_work'].includes(role) && 'specialty-queue',
    research && 'research',
    leadership && 'pap', leadership && 'summary', leadership && 'users',
    role !== 'lab' && 'chart',
  ].filter(Boolean);
  return { role, views, admin, leadership, specialties };
}
