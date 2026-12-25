import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function PageHeader({ title, description, children, backTo = '/dashboard' }) {
  return <header className="page-header">
    <div className="flex min-w-0 items-start gap-3">
      <Link to={backTo} aria-label={backTo === '/assistant' ? 'Back to assistant' : 'Back to dashboard'} className="page-back"><ArrowLeft className="h-4 w-4" /></Link>
      <div className="min-w-0"><h1 className="text-xl sm:text-2xl font-semibold tracking-tight">{title}</h1>{description && <p className="mt-1.5 text-sm leading-relaxed text-aura-text-secondary">{description}</p>}</div>
    </div>
    {children && <div className="page-header-actions">{children}</div>}
  </header>;
}
