import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import PageHeader from '../components/PageHeader';
import GlassCard from '../components/GlassCard';
import PrimaryButton from '../components/PrimaryButton';

export default function SearchPage() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');
  const requestRef = useRef(0);
  useEffect(() => () => { requestRef.current += 1; }, []);
  const search = async (event) => {
    event.preventDefault();
    const current = ++requestRef.current;
    setLoading(true); setError(''); setResults([]); setSearched(false);
    try {
      const { data } = await api.get('/records/search', { params: { q: query.trim() } });
      if (current === requestRef.current) { setResults(data.results || []); setSearched(true); }
    } catch (err) {
      if (current === requestRef.current) setError(err.response?.data?.message || 'Unable to search. Please try again.');
    } finally { if (current === requestRef.current) setLoading(false); }
  };
  return <div className="aura-page">
    <PageHeader title="Search your AURA" description="Find notes, tasks, reminders and conversations in one place." />
    <form onSubmit={search} className="glass-card rounded-2xl p-3 flex flex-col sm:flex-row gap-3">
      <label htmlFor="record-search" className="sr-only">Search your records</label>
      <input id="record-search" value={query} onChange={(event) => setQuery(event.target.value)} required maxLength={200} placeholder="Search your records" className="glass-input rounded-2xl p-4 flex-1 min-w-0" />
      <PrimaryButton type="submit" disabled={loading || !query.trim()}>{loading ? 'Searching...' : 'Search'}</PrimaryButton>
    </form>
    <div aria-live="polite">
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {searched && !results.length && <p>No matching records. Try another search term.</p>}
      {searched && results.length > 0 && <p className="mb-3">{results.length} matching records</p>}
      <div className="space-y-3">{results.map((result) => <Link key={`${result.type}-${result.id}`} to={result.path} className="block focus-visible:ring-2 rounded-2xl">
        <GlassCard className="p-4"><p className="text-xs uppercase text-aura-primary-purple">{result.type}</p><h2 className="font-semibold break-words">{result.title}</h2><p className="text-sm text-aura-text-secondary whitespace-pre-wrap break-words">{result.preview}</p></GlassCard>
      </Link>)}</div>
    </div>
  </div>;
}
