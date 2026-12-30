import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ClosingScope, useApp } from './lib/app';
import Layout from './components/Layout';
import Login from './pages/Login';
import Pending from './pages/Pending';
import Home from './pages/Home';
import Checklists from './pages/Checklists';
import ChecklistDetail from './pages/ChecklistDetail';
import { ClosingPictures, SharedTable } from './pages/NightPictures';
import Waste from './pages/Waste';
import BoilOuts from './pages/BoilOuts';
import Notes from './pages/Notes';
import Handoff from './pages/Handoff';
import PositionDetail from './pages/PositionDetail';
import More from './pages/More';
import Expectations from './pages/Expectations';
import Announcements from './pages/Announcements';
import Scores from './pages/Scores';
import LeadScore from './pages/LeadScore';
import Setup from './pages/Setup';
import Schedule from './pages/Schedule';
import Coaching from './pages/Coaching';
import Report from './pages/Report';
import Kitchen from './pages/Kitchen';
import Cleaning from './pages/Cleaning';
import Closing from './pages/Closing';
import Leaderboard from './pages/Leaderboard';
import Tablet from './pages/Tablet';
import Pictures, { PictureList } from './pages/Pictures';
import PrintList from './pages/PrintList';
import Account from './pages/Account';
import ResetPassword from './pages/ResetPassword';
import OpenDayGate from './components/ClosedToday';
import SectionGate from './components/SectionGate';

export default function App() {
  const { settings, session, profile, loading, isAdmin, canSchedule, recovering, canViewScores, isGuest } = useApp();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  if (loading) {
    return <div className="center-screen"><div className="spinner" aria-label="Loading" /></div>;
  }
  if (!session) return <Login />;
  if (recovering) return <ResetPassword />;
  if (!profile || profile.role === 'pending') return <Pending />;
  // People who came in without signing in reach the sign-in screen from More → Sign in (leaders, to see their own scores).
  if (isGuest && pathname === '/sign-in') return <Login onBack={() => navigate('/')} />;

  return (
    <ClosingScope><Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/checklists" element={<SectionGate section="checklists"><Checklists /></SectionGate>} />
        <Route path="/checklists/:id" element={<SectionGate section="checklists"><ChecklistDetail /></SectionGate>} />
        <Route path="/waste" element={<SectionGate section="waste"><Waste /></SectionGate>} />
        <Route path="/closing-pictures" element={<SectionGate section="handoff"><ClosingPictures /></SectionGate>} />
        <Route path="/shared-table" element={<SectionGate section="shared"><SharedTable /></SectionGate>} />
        <Route path="/handoff" element={<SectionGate section="handoff"><Handoff /></SectionGate>} />
        <Route path="/boil-outs" element={<SectionGate section="boilout"><BoilOuts /></SectionGate>} />
        <Route path="/notes" element={<SectionGate section="issues"><Notes /></SectionGate>} />
        <Route path="/equipment" element={<Navigate to="/notes" replace />} />
        <Route path="/pictures" element={<Pictures />} />
        <Route path="/pictures/:kind/:id" element={<PictureList />} />
        <Route path="/print/:kind/:id" element={isAdmin ? <PrintList /> : <Navigate to="/checklists" replace />} />
        <Route path="/positions/:id" element={<SectionGate section="checklists"><PositionDetail /></SectionGate>} />
        <Route path="/announcements" element={<SectionGate section="announcements"><Announcements /></SectionGate>} />
        <Route path="/expectations" element={<Expectations />} />
        <Route path="/more" element={<More />} />
        <Route path="/schedule" element={<SectionGate section="schedule"><Schedule /></SectionGate>} />
        <Route path="/kitchen" element={<SectionGate section={['issues', 'boilout', 'waste', 'shared']}><Kitchen /></SectionGate>} />
        <Route path="/closing" element={<SectionGate section="closing"><OpenDayGate title={settings.closing_page.name}><Closing /></OpenDayGate></SectionGate>} />
        <Route path="/cleaning" element={<SectionGate section="cleaning"><OpenDayGate title="Cleaning Hub"><Cleaning /></OpenDayGate></SectionGate>} />
        <Route path="/leaderboard" element={<SectionGate section="leaderboard"><Leaderboard /></SectionGate>} />
        <Route path="/coaching" element={canSchedule ? <Coaching /> : <Navigate to="/" replace />} />
        <Route path="/fryers" element={<Navigate to="/kitchen" replace />} />
        <Route path="/training" element={<Navigate to="/" replace />} />
        <Route path="/report" element={canSchedule ? <Report /> : <Navigate to="/" replace />} />
        <Route path="/scores" element={canViewScores ? <Scores /> : <Navigate to="/" replace />} />
        <Route path="/scores/:id" element={canViewScores ? <LeadScore /> : <Navigate to="/" replace />} />
        <Route path="/setup" element={isAdmin ? <Setup /> : <Navigate to="/" replace />} />
        <Route path="/tablet" element={isAdmin ? <Tablet /> : <Navigate to="/" replace />} />
        <Route path="/account" element={<Account />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout></ClosingScope>
  );
}
