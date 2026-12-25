import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Home, Mic, History, FileText, Sparkles, Menu, X, Bell, CheckSquare, Search, Settings, BarChart2, ScanEye, Brain, MessageCircle, Users } from 'lucide-react';

const MobileNavigation = () => {
  const [open, setOpen] = useState(false);
  const dialog = useRef(null);
  const location = useLocation();
  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  useEffect(() => {
    const desktop = matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => { if (desktop.matches) setOpen(false); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);
  const tabs = [
    { name: 'Home', path: '/dashboard', icon: Home },
    { name: 'Assistant', path: '/assistant', icon: Mic },
    { name: 'Utilities', path: '/utilities', icon: Sparkles },
    { name: 'History', path: '/conversations', icon: History },
  ];
  const moreTabs = [
    { name: 'Live Chat', path: '/chat', icon: MessageCircle },
    { name: 'Study Rooms', path: '/study-rooms', icon: Users },
    { name: 'Notes', path: '/notes', icon: FileText },
    { name: 'Tasks', path: '/tasks', icon: CheckSquare },
    { name: 'Reminders', path: '/reminders', icon: Bell },
    { name: 'AURA Vision', path: '/vision', icon: ScanEye },
    { name: 'Memory & files', path: '/memory', icon: Brain },
    { name: 'Search', path: '/search', icon: Search },
    { name: 'Analytics', path: '/analytics', icon: BarChart2 },
    { name: 'Settings', path: '/settings', icon: Settings },
  ];

  return (
    <><nav aria-label="Main navigation" style={{ height: 'calc(5rem + env(safe-area-inset-bottom))', paddingBottom: 'env(safe-area-inset-bottom)' }} className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/90 backdrop-blur-glass border-t border-white/60 grid grid-cols-5 items-center px-2 z-50 shadow-[0_-5px_25px_rgba(120,80,160,0.05)] rounded-t-[24px]">
      {menuTabs(tabs)}
      <button type="button" aria-label="More pages" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} className={`flex flex-col items-center justify-center gap-1.5 h-14 rounded-2xl ${moreTabs.some(tab => tab.path === location.pathname) ? 'text-aura-primary-purple bg-aura-lavender/30' : 'text-aura-text-secondary'}`}><Menu className="h-5 w-5" /><span className="text-[10px] font-medium">More</span></button>
    </nav>
    <dialog ref={dialog} aria-labelledby="more-pages-title" onClose={() => setOpen(false)} onClick={event => { if (event.target === event.currentTarget) setOpen(false); }} className="mobile-page-menu">
      <div className="flex items-center justify-between mb-5"><div><h2 id="more-pages-title" className="text-lg font-semibold">Explore AURA</h2><p className="text-xs text-aura-text-secondary mt-1">Your workspace, all in one place.</p></div><button type="button" aria-label="Close more pages" onClick={() => setOpen(false)} className="p-3 rounded-full bg-white/70"><X className="h-5 w-5" /></button></div>
      <nav aria-label="More pages" className="grid grid-cols-2 gap-2">{moreTabs.map(tab => <NavLink onClick={() => setOpen(false)} key={tab.path} to={tab.path} className={({isActive}) => `flex items-center gap-3 rounded-2xl p-3 text-sm ${isActive ? 'bg-aura-lavender/50 text-aura-deep-purple' : 'bg-white/60 text-aura-text-secondary hover:bg-white'}`}><tab.icon className="h-5 w-5 shrink-0" />{tab.name}</NavLink>)}</nav>
    </dialog></>
  );
};

const menuTabs = (tabs) => {
  return tabs.map((tab) => (
    <NavLink
      key={tab.name}
      to={tab.path}
      className={({ isActive }) =>
        `flex flex-col items-center justify-center gap-1.5 min-w-0 h-14 rounded-2xl transition-all duration-300 ${
          isActive
            ? 'text-aura-primary-purple scale-105'
            : 'text-aura-text-secondary hover:text-aura-primary-purple'
        }`
      }
    >
      <tab.icon className="w-5 h-5" />
      <span className="text-[10px] font-medium tracking-wide">
        {tab.name}
      </span>
    </NavLink>
  ));
};

export default MobileNavigation;
