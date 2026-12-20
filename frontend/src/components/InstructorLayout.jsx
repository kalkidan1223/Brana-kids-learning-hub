import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  MdDashboard, MdPeople, MdMenuBook,
  MdNotifications, MdSearch,
  MdLogout, MdMenu, MdClose, MdSchool,
  MdHelp, MdChildCare,
  MdAutoStories, MdLibraryBooks, MdExtension, MdQuiz,
  MdGrading, MdTrendingUp, MdQuestionAnswer, MdSmartToy
} from 'react-icons/md';
import axiosClient from '../api/axiosClient';
import { resolveFileUrl } from '../utils/fileUrl';
import ThemeToggle from './ThemeToggle';

const NAV_GROUPS = [
  {
    title: 'Teaching Center',
    items: [
      { label: 'Dashboard', to: '/instructor/dashboard', icon: MdDashboard, end: true },
      { label: 'My Courses', to: '/instructor/subjects', matchPrefixes: ['/instructor/subjects', '/instructor/courses'], icon: MdMenuBook },
      { label: 'Lessons', to: '/instructor/lessons', icon: MdAutoStories },
    ]
  },
  {
    title: 'Learning Content',
    items: [
      { label: 'Materials & Files', to: '/instructor/materials', icon: MdLibraryBooks },
      { label: 'Activities & Practice', to: '/instructor/activities', icon: MdExtension },
      { label: 'Quizzes & Checks', to: '/instructor/quizzes', icon: MdQuiz },
    ]
  },
  {
    title: 'Students & Grading',
    items: [
      { label: 'Submissions', to: '/instructor/submissions', icon: MdGrading, hasBadge: true },
      { label: 'Student Progress', to: '/instructor/progress', icon: MdTrendingUp },
      { label: 'Student Questions', to: '/instructor/questions', icon: MdQuestionAnswer },
      { label: 'My Students', to: '/instructor/students', icon: MdPeople },
      { label: 'AI Recommendations', to: '/instructor/ai-recommendations', icon: MdSmartToy },
    ]
  },
  {
    title: 'Preview',
    items: [
      { label: 'Child Portal Preview', to: '/instructor/child-home', icon: MdChildCare },
    ]
  }
];

export const NAV_ITEMS = NAV_GROUPS.flatMap(g => g.items);

function isItemActive(item, pathname) {
  if (item.end) return pathname === item.to;
  if (item.matchPrefixes) {
    return item.matchPrefixes.some(prefix => pathname.startsWith(prefix));
  }
  return pathname.startsWith(item.to);
}

function NavItem({ item, active, onClick, badgeCount }) {
  return (
    <Link
      to={item.to}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`group flex items-center gap-3 px-3 py-2 rounded-xl text-sm transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
        active
          ? 'bg-gradient-to-r from-blue-100/95 via-blue-50 to-sky-50/70 text-blue-900 font-semibold border border-blue-200/80 shadow-[0_2px_10px_-2px_rgba(37,99,235,0.22)] dark:from-blue-950/90 dark:via-blue-900/60 dark:to-slate-800/60 dark:text-blue-100 dark:border-blue-700/60'
          : 'text-slate-600 font-medium hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
      }`}
    >
      <item.icon className={`text-xl flex-shrink-0 transition-colors ${active ? 'text-blue-700 dark:text-blue-300' : 'text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400'}`} />
      <span className="truncate">{item.label}</span>
      {item.hasBadge && badgeCount > 0 && (
        <span className={`ml-auto text-xs font-bold px-2 py-0.5 rounded-full ${active ? 'bg-blue-700 text-white' : 'bg-rose-500 text-white'}`}>
          {badgeCount}
        </span>
      )}
    </Link>
  );
}

function Sidebar({ open, onClose, pendingCount, profileImageUrl }) {
  const location = useLocation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed top-0 left-0 h-full w-64 bg-white border-r border-slate-200/90 shadow-xl z-50 flex flex-col
          transition-transform duration-300 ease-in-out
          ${open ? 'translate-x-0' : '-translate-x-full'}
          lg:translate-x-0 lg:shadow-none`}
      >
        {/* Logo */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-blue-800 flex items-center justify-center shadow-sm shadow-blue-900/20">
            <MdSchool className="text-white text-lg" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-sm text-slate-900 leading-tight">Brana Kids Hub</div>
            <div className="text-xs text-slate-500 font-medium">Instructor Portal</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="lg:hidden p-1 rounded-lg hover:bg-slate-100 text-slate-500"
          >
            <MdClose className="text-xl" />
          </button>
        </div>

        {/* User mini card */}
        <div className="px-4 py-3 border-b border-slate-100">
          <Link
            to="/instructor/profile"
            onClick={onClose}
            className="flex items-center gap-3 bg-slate-50 hover:bg-blue-50/70 border border-slate-200/70 rounded-xl px-3 py-2.5 transition-colors"
          >
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-600 to-blue-800 flex items-center justify-center text-white text-sm font-bold flex-shrink-0 shadow-sm overflow-hidden">
              {profileImageUrl ? (
                <img src={resolveFileUrl(profileImageUrl)} alt="" className="w-full h-full object-cover" />
              ) : (
                user?.full_name?.charAt(0) || 'I'
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate">{user?.full_name}</div>
              <div className="text-xs text-slate-500 font-medium">Certified Instructor</div>
            </div>
          </Link>
        </div>

        {/* Nav groups */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4" aria-label="Instructor navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="px-3 text-[11px] font-bold text-slate-500 tracking-wider uppercase">
                {group.title}
              </div>
              {group.items.map((item) => (
                <NavItem
                  key={item.to}
                  item={item}
                  badgeCount={pendingCount}
                  active={isItemActive(item, location.pathname)}
                  onClick={onClose}
                />
              ))}
            </div>
          ))}
        </nav>

        {/* Bottom actions */}
        <div className="px-3 py-3 border-t border-slate-100 space-y-0.5">
          <Link
            to="/instructor/questions"
            onClick={onClose}
            className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <MdHelp className="text-xl text-slate-400" /> Help & Guides
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50 transition-colors"
          >
            <MdLogout className="text-xl" /> Logout
          </button>
        </div>
      </aside>
    </>
  );
}

export default function InstructorLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [profileImageUrl, setProfileImageUrl] = useState('');
  const [quickSearch, setQuickSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  useEffect(() => {
    let mounted = true;
    if (user?.id) {
      axiosClient.get('/instructor/profile')
        .then(({ data }) => {
          if (mounted) setProfileImageUrl(data.profile?.profile_image_url || '');
        })
        .catch(err => {
          if (mounted) console.error('Failed to load instructor profile image:', err);
        });
    }

    const handleProfileImageUpdate = event => {
      setProfileImageUrl(event.detail || '');
    };
    window.addEventListener('instructor-profile-image-updated', handleProfileImageUpdate);
    return () => {
      mounted = false;
      window.removeEventListener('instructor-profile-image-updated', handleProfileImageUpdate);
    };
  }, [user?.id]);

  useEffect(() => {
    let mounted = true;
    axiosClient.get('/instructor/submissions?status=pending')
      .then(res => {
        if (mounted) setPendingCount(res.data.submissions?.length || 0);
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, [location.pathname]);

  const currentItem = NAV_ITEMS.find(item => isItemActive(item, location.pathname));

  const searchMatches = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return [];
    return NAV_ITEMS.filter(item => item.label.toLowerCase().includes(q)).slice(0, 5);
  }, [quickSearch]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    if (searchMatches.length > 0) {
      navigate(searchMatches[0].to);
      setQuickSearch('');
      setSearchFocused(false);
    } else if (quickSearch.trim()) {
      navigate('/instructor/students');
      setQuickSearch('');
      setSearchFocused(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        pendingCount={pendingCount}
        profileImageUrl={profileImageUrl}
      />

      {/* Main content area — offset for sidebar on desktop */}
      <div className="lg:pl-64 flex flex-col min-h-screen">
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-slate-100 text-slate-600"
              aria-label="Open menu"
            >
              <MdMenu className="text-xl" />
            </button>
            <h1 className="text-base font-bold text-slate-900 truncate">
              {currentItem?.label || 'Instructor Portal'}
            </h1>
          </div>

          {/* Center Search Bar */}
          <form onSubmit={handleSearchSubmit} className="relative hidden md:block flex-1 max-w-md mx-auto">
            <MdSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-lg pointer-events-none" />
            <input
              type="search"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setQuickSearch('');
                  setSearchFocused(false);
                }
              }}
              placeholder="Search students, courses, lessons..."
              aria-label="Search students, courses, lessons"
              className="w-full pl-10 pr-4 py-1.5 rounded-full bg-slate-100/90 border border-slate-200/80 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-400 focus:ring-2 focus:ring-blue-100 transition-all"
            />
            {searchFocused && searchMatches.length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-lg py-1.5 z-50">
                {searchMatches.map(item => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => { setQuickSearch(''); setSearchFocused(false); }}
                    className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-800 transition-colors"
                  >
                    <item.icon className="text-base text-blue-600" />
                    <span className="font-medium">{item.label}</span>
                  </Link>
                ))}
              </div>
            )}
          </form>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/instructor/notifications"
              aria-label="Notifications"
              className="relative p-2 rounded-xl hover:bg-slate-100 text-slate-600 transition-colors"
            >
              <MdNotifications className="text-xl" />
              {pendingCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
              )}
            </Link>
            <ThemeToggle />
            <Link to="/instructor/profile" className="flex items-center gap-2" aria-label="Open instructor profile">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-blue-800 flex items-center justify-center text-white text-xs font-bold overflow-hidden shadow-sm">
                {profileImageUrl ? (
                  <img src={resolveFileUrl(profileImageUrl)} alt="" className="w-full h-full object-cover" />
                ) : (
                  user?.full_name?.charAt(0) || 'I'
                )}
              </div>
            </Link>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
