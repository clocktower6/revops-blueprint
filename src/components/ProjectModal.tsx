import React, { useState } from 'react';
import { AlertTriangle, FilePlus2, LayoutTemplate, X } from 'lucide-react';
import { CRMProfile } from '../types/schema';
import { PROFILE_META } from '../catalog/elements';
import { STARTER_TEMPLATES } from '../templates/starterTemplates';
import { useBlueprintStore } from '../store/useBlueprintStore';

interface ProjectModalProps {
  open: boolean;
  onClose: () => void;
}

export const ProjectModal: React.FC<ProjectModalProps> = ({ open, onClose }) => {
  const createBlankProjectAction = useBlueprintStore((s) => s.createBlankProjectAction);
  const createProjectFromTemplate = useBlueprintStore((s) => s.createProjectFromTemplate);

  const [tab, setTab] = useState<'templates' | 'blank'>('templates');
  const [projectName, setProjectName] = useState('');
  const [profile, setProfile] = useState<CRMProfile>('hubspot');

  if (!open) return null;

  const handleCreateBlank = (e: React.FormEvent) => {
    e.preventDefault();
    createBlankProjectAction(projectName.trim() || 'Untitled RevOps Blueprint', profile);
    setProjectName('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#262B35] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Create New RevOps Blueprint Project
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Start from a realistic RevOps reference architecture or an empty canvas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#22262F]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex border-b border-slate-200 dark:border-[#262B35] px-5 pt-2.5 gap-5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('templates')}
            className={`inline-flex items-center gap-1.5 pb-2.5 border-b-2 transition-colors ${
              tab === 'templates'
                ? 'border-[#F97316] text-[#F97316]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            Starter Templates ({STARTER_TEMPLATES.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('blank')}
            className={`inline-flex items-center gap-1.5 pb-2.5 border-b-2 transition-colors ${
              tab === 'blank'
                ? 'border-[#F97316] text-[#F97316]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Blank Project
          </button>
        </div>

        {tab === 'templates' ? (
          <div className="max-h-[420px] overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STARTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  createProjectFromTemplate(tpl.id);
                  onClose();
                }}
                className="group flex flex-col justify-between rounded-lg border border-slate-200 dark:border-[#2C323D] bg-slate-50/70 dark:bg-[#14171D] p-3.5 text-left hover:border-[#F97316] hover:bg-orange-500/5 transition-all"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-[#F97316]">
                      {tpl.name}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {tpl.summary}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-[#252A34]">
                  <span className="rounded bg-slate-200/70 dark:bg-[#242934] px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                    {PROFILE_META[tpl.profile].label}
                  </span>
                  <span className="text-[11px] font-semibold text-[#F97316]">
                    Use Template →
                  </span>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <form onSubmit={handleCreateBlank} className="p-5 space-y-4">
            <div>
              <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Project Name
              </label>
              <input
                autoFocus
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g., Acme Corp — HubSpot RevOps Discovery"
                className="w-full rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-[#F97316]"
              />
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                CRM Project Profile
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {(Object.keys(PROFILE_META) as CRMProfile[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setProfile(p)}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      profile === p
                        ? 'border-[#F97316] bg-[#F97316]/10'
                        : 'border-slate-200 dark:border-[#2C323D] hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {PROFILE_META[p].label}
                    </div>
                    <div className="mt-1 text-[10.5px] leading-snug text-slate-500 dark:text-slate-400">
                      {PROFILE_META[p].description}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#262B35]">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#22262F]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#F97316] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#EA580C]"
              >
                Create Project
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

interface ConfirmModalProps {
  config: {
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null;
  onClose: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({ config, onClose }) => {
  if (!config) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] shadow-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-500/15 text-red-500">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {config.title}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {config.message}
            </p>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#22262F]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              config.onConfirm();
              onClose();
            }}
            className="rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
          >
            {config.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
