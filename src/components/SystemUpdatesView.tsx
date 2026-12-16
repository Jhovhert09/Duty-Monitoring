import React, { useState, useMemo, useEffect } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Filter,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Wrench,
  FileText,
  FileImage,
  Archive,
  RefreshCw,
  Users,
  Check,
  ChevronRight,
  Info,
  Plus,
  Edit2,
  Trash2,
  Zap,
} from 'lucide-react';
import { RunningNeonCard } from './RunningNeonCard';
import {
  formatCurrentSystemDate,
  isUpdateDateToday,
  updatesService,
} from '../services/updatesService';
import { SystemRelease, SystemUpdateItem, UpdateCategory } from '../types';
import { UpdateFormModal } from './UpdateFormModal';
import { adminAuthService } from '../services/adminAuthService';

interface SystemUpdatesViewProps {
  onNavigateToTab?: (tab: 'logs' | 'scholars' | 'reports' | 'analytics' | 'adminlogs' | 'updates') => void;
}

export const SystemUpdatesView: React.FC<SystemUpdatesViewProps> = ({ onNavigateToTab }) => {
  const isViewOnly = adminAuthService.isViewOnly();
  const [releases, setReleases] = useState<SystemRelease[]>(() => updatesService.getReleases());
  const [allItems, setAllItems] = useState<SystemUpdateItem[]>(() => updatesService.getItems());
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(() => updatesService.getLastSyncedAt());
  const [selectedCategory, setSelectedCategory] = useState<UpdateCategory>('all');
  const [todayOnly, setTodayOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);

  // Modal State
  const [showFormModal, setShowFormModal] = useState(false);
  const [itemToEdit, setItemToEdit] = useState<SystemUpdateItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Subscribe to live Firestore updates
  useEffect(() => {
    const unsubscribe = updatesService.subscribe((updatedReleases, items) => {
      setReleases(updatedReleases);
      setAllItems(items);
      setLastSyncedAt(updatesService.getLastSyncedAt());
    });
    return () => unsubscribe();
  }, []);

  const handleDelete = async (id: string, title: string) => {
    if (isViewOnly) return;
    try {
      await updatesService.deleteItem(id);
      setConfirmDeleteId(null);
      setActionNotice(`System update "${title}" deleted.`);
      setTimeout(() => setActionNotice(null), 3500);
    } catch (err) {
      console.error(err);
    }
  };

  const todayUpdatesCount = useMemo(
    () => allItems.filter((item) => isUpdateDateToday(item.date)).length,
    [allItems]
  );

  // Filtered releases
  const filteredReleases = useMemo(() => {
    return releases
      .map((release) => {
        const filteredItems = release.items.filter((item) => {
          if (todayOnly && !isUpdateDateToday(item.date)) {
            return false;
          }
          // Category filter
          if (selectedCategory !== 'all' && item.category !== selectedCategory) {
            return false;
          }
          // Search filter
          if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            const matchTitle = item.title.toLowerCase().includes(q);
            const matchSummary = item.summary.toLowerCase().includes(q);
            const matchDetails = item.details.some((d) => d.toLowerCase().includes(q));
            const matchDate = item.date.toLowerCase().includes(q);
            const matchArea = item.affectedAreas.some((a) => a.toLowerCase().includes(q));
            return matchTitle || matchSummary || matchDetails || matchDate || matchArea;
          }
          return true;
        });

        return {
          ...release,
          items: filteredItems,
        };
      })
      .filter((release) => release.items.length > 0 || (!searchQuery.trim() && !todayOnly));
  }, [releases, selectedCategory, todayOnly, searchQuery]);

  const totalUpdatesCount = allItems.length;

  const getCategoryLabel = (category: SystemUpdateItem['category']) => {
    switch (category) {
      case 'feature':
        return 'Feature';
      case 'bugfix':
        return 'Bug Fix';
      case 'policy':
        return 'Policy / Clearance';
      case 'export':
        return 'Data & Export';
      default:
        return 'General';
    }
  };

  const getCategoryColor = (category: SystemUpdateItem['category']) => {
    switch (category) {
      case 'feature':
        return 'text-emerald-400 bg-emerald-950/40 border-emerald-800/60';
      case 'bugfix':
        return 'text-amber-400 bg-amber-950/40 border-amber-800/60';
      case 'policy':
        return 'text-purple-400 bg-purple-950/40 border-purple-800/60';
      case 'export':
        return 'text-blue-400 bg-blue-950/40 border-blue-800/60';
      default:
        return 'text-neutral-400 bg-neutral-900 border-neutral-800';
    }
  };

  const latestRelease = releases[0];

  return (
    <div className="space-y-[var(--zoom-section-gap)]">
      {/* Notice Banner */}
      {actionNotice && (
        <div className="p-3 rounded-2xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-200 text-xs font-mono flex items-center justify-between shadow-lg animate-in fade-in">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-emerald-400 hover:text-white px-2 py-0.5 rounded cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Banner / System Metadata Header */}
      <div className="p-5 sm:p-6 rounded-2xl bg-neutral-900 border border-neutral-800 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400 font-mono">
              <span className="text-emerald-400 font-semibold">OSC Duty Attendance Monitoring</span>
              <span aria-hidden="true">·</span>
              <span>Real-Time Changelog</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Live Sync ({new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })})
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-neutral-300">{formatCurrentSystemDate()}</span>
            </div>
            <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight mt-1">
              Dynamic System Updates &amp; Release Notes
            </h2>
            <p className="text-sm text-neutral-400 mt-1 max-w-3xl">
              Live, customizable record of updates, functional enhancements, and policy revisions applied to
              the OSC Duty Attendance Monitoring system.
            </p>
          </div>

          {/* Quick Version Badge Card & Add Update Button */}
          <div className="flex items-center gap-3 flex-wrap">
            {!isViewOnly && (
              <button
                type="button"
                onClick={() => {
                  setItemToEdit(null);
                  setShowFormModal(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-semibold flex items-center gap-2 shadow-lg transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add System Update</span>
              </button>
            )}

            <RunningNeonCard
              variant="fuchsia"
              borderThickness="1px"
              roundedClassName="rounded-xl"
              innerRoundedClassName="rounded-[11px]"
              innerClassName="p-3 bg-neutral-950 flex items-center gap-3"
            >
              <div className="w-9 h-9 rounded-lg bg-fuchsia-500/10 border border-fuchsia-500/30 flex items-center justify-center text-fuchsia-400">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="text-xs font-mono">
                <div className="text-neutral-400 text-[10px]">Latest Build</div>
                <div className="text-sm font-bold text-white">{latestRelease?.version || updatesService.getLatestVersion()}</div>
                <div className="text-fuchsia-400 text-[10px]">{latestRelease?.date || updatesService.getLatestBuildBadge().date}</div>
              </div>
            </RunningNeonCard>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="pt-4 border-t border-neutral-800/80 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Category Filter Controls */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('all');
                setTodayOnly(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'all' && !todayOnly
                  ? 'bg-neutral-800 text-white shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/40'
              }`}
            >
              All Updates ({totalUpdatesCount})
            </button>
            <button
              type="button"
              onClick={() => setTodayOnly((prev) => !prev)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                todayOnly
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-emerald-950/40 text-emerald-300 border border-emerald-700/50 hover:bg-emerald-900/50'
              }`}
            >
              <Zap className="w-3 h-3" />
              <span>Today ({todayUpdatesCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('feature')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'feature'
                  ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/60'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/40'
              }`}
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('bugfix')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'bugfix'
                  ? 'bg-amber-950/60 text-amber-300 border border-amber-800/60'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/40'
              }`}
            >
              Bug Fixes
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('policy')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'policy'
                  ? 'bg-purple-950/60 text-purple-300 border border-purple-800/60'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/40'
              }`}
            >
              Policy &amp; Clearance
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('export')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'export'
                  ? 'bg-blue-950/60 text-blue-300 border border-blue-800/60'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/40'
              }`}
            >
              Export &amp; Badges
            </button>
          </div>

          {/* Search Box */}
          <div className="relative w-full md:w-72">
            <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search updates (e.g. dynamic, PNG, lunch)..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-mono text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-emerald-500 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-300 text-xs font-mono cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Releases Timeline */}
      <div className="space-y-8">
        {filteredReleases.map((release) => (
          <section key={release.version} className="space-y-4">
            {/* Release Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-neutral-800 gap-2">
              <div className="flex items-center gap-3">
                <span className="text-base font-bold font-mono text-white bg-neutral-800 px-2.5 py-1 rounded-md border border-neutral-700">
                  {release.version}
                </span>
                <div className="flex items-center gap-2 text-xs text-neutral-400 font-mono">
                  <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-neutral-200 font-semibold">{release.date}</span>
                  {release.status === 'current' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-400 font-medium">Current Live Build</span>
                    </>
                  )}
                </div>
              </div>

              <div className="text-xs text-neutral-500 font-mono">
                {release.items.length} {release.items.length === 1 ? 'applied item' : 'applied items'}
              </div>
            </div>

            {/* Release Overview Banner with Running Neon Light Beam */}
            <RunningNeonCard
              variant="emerald"
              enabled={release.status === 'current'}
              borderThickness="2px"
              roundedClassName="rounded-2xl"
              innerRoundedClassName="rounded-[14px]"
              innerClassName="p-4 bg-neutral-900/90"
            >
              <h3 className="text-sm font-semibold text-neutral-200">{release.releaseTitle}</h3>
              <p className="text-xs text-neutral-400 mt-1 leading-relaxed">{release.summary}</p>

              {/* Release Highlights */}
              {release.highlights && release.highlights.length > 0 && (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-3 border-t border-neutral-800/60">
                  {release.highlights.map((highlight, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs text-neutral-300">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{highlight}</span>
                    </div>
                  ))}
                </div>
              )}
            </RunningNeonCard>

            {/* Individual Update Cards */}
            <div className="grid grid-cols-1 gap-3.5">
              {release.items.map((item) => {
                const isExpanded = expandedItemId === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-neutral-700 transition-colors"
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-mono font-medium border ${getCategoryColor(
                              item.category
                            )}`}
                          >
                            {getCategoryLabel(item.category)}
                          </span>

                          <h4 className="text-sm font-bold text-neutral-100">{item.title}</h4>

                          <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 font-mono ml-auto md:ml-0 flex-wrap">
                            {isUpdateDateToday(item.date) && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px] font-bold uppercase tracking-wider">
                                Today
                              </span>
                            )}
                            <span>Updated on</span>
                            <span className="text-neutral-300 font-semibold">{item.date}</span>
                            {(item.updatedAt || item.createdAt) && (
                              <span className="text-emerald-400/90">
                                {new Date(item.updatedAt || item.createdAt || '').toLocaleTimeString([], {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </span>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{item.version}</span>
                          </div>
                        </div>

                        <p className="text-xs text-neutral-300 leading-relaxed pt-0.5">{item.summary}</p>
                      </div>

                      {/* Action buttons (Edit, Delete, Expand) */}
                      <div className="flex items-center gap-1.5 self-start shrink-0">
                        {!isViewOnly && (
                          <>
                            {/* Edit button */}
                            <button
                              type="button"
                              onClick={() => {
                                setItemToEdit(item);
                                setShowFormModal(true);
                              }}
                              title="Edit this update entry"
                              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            {/* Delete button */}
                            {confirmDeleteId === item.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDelete(item.id, item.title)}
                                  className="px-2 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-mono text-[10px] font-bold cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 rounded bg-neutral-800 text-neutral-400 hover:text-white font-mono text-[10px] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                title="Delete this update record"
                                className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-red-400 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}

                        {/* Expand / Details Toggle */}
                        <button
                          type="button"
                          onClick={() => setExpandedItemId(isExpanded ? null : item.id)}
                          className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white text-xs font-mono font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <span>{isExpanded ? 'Hide' : 'Details'}</span>
                          <ChevronRight
                            className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Detailed Implementation Breakdown (collapsible) */}
                    {isExpanded && (
                      <div className="mt-4 pt-3.5 border-t border-neutral-800/80 space-y-3.5 text-xs">
                        <div>
                          <div className="font-semibold text-neutral-300 font-mono text-[11px] uppercase tracking-wider mb-1.5">
                            Detailed Changes Applied:
                          </div>
                          <ul className="space-y-1.5 pl-1">
                            {item.details.map((detail, idx) => (
                              <li key={idx} className="flex items-start gap-2 text-neutral-300 leading-relaxed">
                                <span className="text-emerald-400 font-bold shrink-0">›</span>
                                <span>{detail}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div>
                          <div className="font-semibold text-neutral-400 font-mono text-[11px] uppercase tracking-wider mb-1.5">
                            Affected System Components:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {item.affectedAreas.map((area, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded bg-neutral-950 text-neutral-400 border border-neutral-800 font-mono text-[10px]"
                              >
                                {area}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* Add / Edit Update Modal */}
      {!isViewOnly && showFormModal && (
        <UpdateFormModal
          itemToEdit={itemToEdit}
          onClose={() => {
            setShowFormModal(false);
            setItemToEdit(null);
          }}
          onSaved={() => {
            setActionNotice(itemToEdit ? 'System update saved!' : 'New system update published!');
            setTimeout(() => setActionNotice(null), 3500);
          }}
        />
      )}
    </div>
  );
};
