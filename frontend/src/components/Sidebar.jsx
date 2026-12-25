import React from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { 
  Home, 
  Mic, 
  MessageSquare, 
  Bell, 
  FileText, 
  CheckSquare, 
  Search, 
  BarChart2, 
  Settings,
  LogOut,
  Calculator,
  CircleDollarSign,
  Ruler,
  CloudSun,
  Clock3,
  Languages,
  Sparkles
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const Sidebar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const isUtilityActive = (path) => location.pathname === '/utilities' && (new URLSearchParams(location.search).get('tool') || 'calculator') === new URLSearchParams(path.split('?')[1]).get('tool');
  const { logout } = useAuth();

  const menuItems = [
    { name: 'Home', path: '/dashboard', icon: Home },
    { name: 'Assistant', path: '/assistant', icon: Mic },
    { name: 'Conversations', path: '/conversations', icon: MessageSquare },
    { name: 'Memory & files', path: '/memory', icon: Sparkles },
    { name: 'AURA Vision', path: '/vision', icon: Search },
    { name: 'Live Chat', path: '/chat', icon: MessageSquare },
    { name: 'Study Rooms', path: '/study-rooms', icon: CheckSquare },
    { name: 'Reminders', path: '/reminders', icon: Bell },
    { name: 'Notes', path: '/notes', icon: FileText },
    { name: 'Tasks', path: '/tasks', icon: CheckSquare },
    { name: 'Search', path: '/search', icon: Search },
    { name: 'Analytics', path: '/analytics', icon: BarChart2 },
    { name: 'Settings', path: '/settings', icon: Settings },
  ];

  const utilityItems = [
    { name: 'Calculator', path: '/utilities?tool=calculator', icon: Calculator },
    { name: 'Currency Converter', path: '/utilities?tool=currency', icon: CircleDollarSign },
    { name: 'Unit Converter', path: '/utilities?tool=unit', icon: Ruler },
    { name: 'Weather', path: '/utilities?tool=weather', icon: CloudSun },
    { name: 'World Time', path: '/utilities?tool=time', icon: Clock3 },
    { name: 'Translator', path: '/utilities?tool=translator', icon: Languages },
    { name: 'Web Search', path: '/utilities?tool=search', icon: Search },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <aside className="hidden lg:flex flex-col shrink-0 w-[232px] xl:w-[260px] h-[calc(100dvh-4rem)] sticky top-4 left-4 glass-card rounded-[30px] p-4 xl:p-5 shadow-glass-card border border-white/60 select-none my-4">
      {/* Brand Header */}
      <div className="flex items-center gap-3 mb-8 px-2">
        <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#9B5DE5] to-[#C58AF2] shadow-sm animate-breath" />
        <span className="text-xl font-bold tracking-wider text-gradient-purple uppercase">AURA</span>
      </div>

      {/* Nav Menu */}
      <nav aria-label="Desktop navigation" className="flex-1 min-h-0 space-y-1 overflow-y-auto pr-1">
        {menuItems.map((item) => (
          <NavLink
            key={item.name}
            to={item.path}
            className={({ isActive }) => 
              `flex items-center gap-3.5 px-4.5 py-3 rounded-2xl text-sm font-medium transition-all duration-300 ${
                isActive 
                  ? 'bg-aura-soft-purple/20 text-aura-deep-purple shadow-sm border-l-4 border-aura-primary-purple' 
                  : 'text-aura-text-secondary hover:text-aura-primary-purple hover:bg-white/40'
              }`
            }
          >
            <item.icon className="w-[18px] h-[18px]" />
            <span>{item.name}</span>
          </NavLink>
        ))}

        <div className="pt-4">
          <div className="mb-2 flex items-center gap-2 px-3">
            <Sparkles className="h-3.5 w-3.5 text-aura-primary-purple" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-aura-text-muted">Utilities</span>
          </div>

          {utilityItems.map((item) => (
            <Link
              key={item.name}
              to={item.path}
              aria-current={isUtilityActive(item.path) ? 'page' : undefined}
              className={`flex items-center gap-3.5 px-4.5 py-2.5 rounded-2xl text-sm font-medium transition-all duration-300 ${
                  isUtilityActive(item.path)
                    ? 'bg-aura-soft-purple/20 text-aura-deep-purple shadow-sm border-l-4 border-aura-primary-purple'
                    : 'text-aura-text-secondary hover:text-aura-primary-purple hover:bg-white/40'
                }`}
            >
              <item.icon className="w-[17px] h-[17px]" />
              <span>{item.name}</span>
            </Link>
          ))}
        </div>
      </nav>

      {/* Footer Info */}
      <div className="mt-auto pt-4 border-t border-aura-lavender/30">
        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl text-[11px] font-semibold tracking-[0.16em] uppercase text-aura-text-secondary hover:bg-white/40 hover:text-aura-primary-purple transition-all"
        >
          <LogOut className="w-3.5 h-3.5" />
          Log Out
        </button>
        <div className="mt-3 text-center">
          <span className="text-[10px] text-aura-text-muted font-medium tracking-widest uppercase">
            AURA v1.0.0
          </span>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
