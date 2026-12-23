import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  FilePlus2,
  KeyRound,
  LayoutTemplate,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import { CRMProfile, Project } from '../types/schema';
import {
  AiArchitectureProposal,
  AiProjectContext,
  AiStatusResponse,
} from '../types/ai';
import { PROFILE_META } from '../catalog/elements';
import { STARTER_TEMPLATES } from '../templates/starterTemplates';
import { useBlueprintStore } from '../store/useBlueprintStore';
import {
  AiClientError,
  AiGenerateResponse,
  clearAiSession,
  generateArchitecture,
  getAiStatus,
  unlockAiSession,
} from '../services/aiClient';
import { AiProposalPreview } from './AiProposalPreview';

interface ProjectModalProps {
  open: boolean;
  onClose: () => void;
}

const DEFAULT_AI_CONTEXT: AiProjectContext = {
  projectName: '',
  industry: '',
  businessModel: '',
  profile: 'hubspot',
  crmLicensingContext: '',
  locationsOrUnits: '',
  stateTag: 'current_state',
};

export const ProjectModal: React.FC<ProjectModalProps> = ({ open, onClose }) => {
  const createBlankProjectAction = useBlueprintStore((s) => s.createBlankProjectAction);
  const createProjectFromTemplate = useBlueprintStore((s) => s.createProjectFromTemplate);
  const applyGeneratedProject = useBlueprintStore((s) => s.applyGeneratedProject);

  const [tab, setTab] = useState<'templates' | 'blank' | 'ai'>('templates');
  const [projectName, setProjectName] = useState('');
  const [profile, setProfile] = useState<CRMProfile>('hubspot');

  // AI Documentarian state (local to modal; never mutates workspace until accepted)
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [aiStatusLoading, setAiStatusLoading] = useState(false);
  const [aiContext, setAiContext] = useState<AiProjectContext>(DEFAULT_AI_CONTEXT);
  const [aiDescription, setAiDescription] = useState('');
  // Ephemeral access code input — exchanged for an HttpOnly cookie, NEVER persisted in browser storage
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [unlockingSession, setUnlockingSession] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<{ message: string; details?: string[] } | null>(null);
  const [proposalState, setProposalState] = useState<{
    proposal: AiArchitectureProposal;
    context: AiProjectContext;
    meta?: AiGenerateResponse['meta'];
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open || tab !== 'ai') return;
    let active = true;
    setAiStatusLoading(true);
    const controller = new AbortController();
    getAiStatus(controller.signal)
      .then((status) => {
        if (active) setAiStatus(status);
      })
      .finally(() => {
        if (active) setAiStatusLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [open, tab]);

  useEffect(() => {
    if (!open && abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setAiGenerating(false);
    }
  }, [open]);

  if (!open) return null;

  const handleClose = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setAiGenerating(false);
    setAccessCodeInput('');
    onClose();
  };

  const handleCreateBlank = (e: React.FormEvent) => {
    e.preventDefault();
    createBlankProjectAction(projectName.trim() || 'Untitled RevOps Blueprint', profile);
    setProjectName('');
    handleClose();
  };

  const handleUnlockSession = async () => {
    const code = accessCodeInput.trim();
    if (!code) {
      setAiError({ message: 'Enter your consultant access code to unlock an AI session.' });
      return;
    }

    setUnlockingSession(true);
    setAiError(null);
    try {
      const session = await unlockAiSession(code);
      // Immediately wipe raw access code from component memory
      setAccessCodeInput('');
      setAiStatus((prev) =>
        prev
          ? {
              ...prev,
              authenticated: session.authenticated,
              sessionExpiresAt: session.expiresAt,
            }
          : prev
      );
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code === 'ABORTED') return;
        setAiError({ message: err.message });
      } else {
        setAiError({ message: 'Unexpected error while unlocking AI session.' });
      }
    } finally {
      setUnlockingSession(false);
    }
  };

  const handleLockSession = async () => {
    await clearAiSession();
    setAiStatus((prev) =>
      prev ? { ...prev, authenticated: false, sessionExpiresAt: undefined } : prev
    );
  };

  const runAiGeneration = async () => {
    const trimmedDescription = aiDescription.trim();
    if (trimmedDescription.length < 10) {
      setAiError({
        message: 'Please describe the business process in at least 10 characters.',
      });
      return;
    }

    if (aiStatus?.requiresAccessToken && !aiStatus.authenticated) {
      setAiError({
        message: 'Unlock your AI session with your consultant access code before generating.',
      });
      return;
    }

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setAiGenerating(true);
    setAiError(null);

    const requestContext: AiProjectContext = {
      ...aiContext,
      projectName: aiContext.projectName.trim(),
      industry: aiContext.industry.trim(),
      businessModel: aiContext.businessModel.trim(),
      crmLicensingContext: aiContext.crmLicensingContext.trim(),
      locationsOrUnits: aiContext.locationsOrUnits.trim(),
    };

    try {
      const response = await generateArchitecture(
        { context: requestContext, description: trimmedDescription },
        controller.signal
      );
      setProposalState({
        proposal: response.proposal,
        context: requestContext,
        meta: response.meta,
      });
    } catch (err) {
      if (err instanceof AiClientError) {
        if (err.code === 'ABORTED') return;
        if (err.status === 401) {
          setAiStatus((prev) =>
            prev ? { ...prev, authenticated: false, sessionExpiresAt: undefined } : prev
          );
        }
        setAiError({ message: err.message, details: err.details });
      } else {
        setAiError({
          message: 'Unexpected error while generating blueprint proposal.',
        });
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setAiGenerating(false);
    }
  };

  const handleAcceptProposal = (generatedProject: Project) => {
    const ok = applyGeneratedProject(generatedProject);
    if (ok) {
      setProposalState(null);
      setAiDescription('');
      setAiContext(DEFAULT_AI_CONTEXT);
      setAiError(null);
      handleClose();
    }
  };

  const handleRejectProposal = () => {
    // Non-destructive: discards only modal preview state; never touches workspace projects
    setProposalState(null);
    setAiError(null);
  };

  const isWideModal = tab === 'ai' && Boolean(proposalState);
  const isAiAvailable = Boolean(aiStatus && aiStatus.enabled && aiStatus.configured);
  const needsSessionUnlock = Boolean(
    isAiAvailable && aiStatus?.requiresAccessToken && !aiStatus.authenticated
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]"
      onClick={handleClose}
    >
      <div
        className={`w-full ${
          isWideModal ? 'max-w-5xl' : tab === 'ai' ? 'max-w-3xl' : 'max-w-2xl'
        } rounded-xl border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#181B20] shadow-2xl overflow-hidden transition-[max-width] duration-150`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#262B35] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Create New RevOps Blueprint Project
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Start from a reference architecture, an empty canvas, or describe your business with AI Documentarian.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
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
          <button
            type="button"
            onClick={() => setTab('ai')}
            className={`inline-flex items-center gap-1.5 pb-2.5 border-b-2 transition-colors ${
              tab === 'ai'
                ? 'border-[#F97316] text-[#F97316]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Describe with AI
          </button>
        </div>

        {tab === 'templates' && (
          <div className="max-h-[420px] overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STARTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  createProjectFromTemplate(tpl.id);
                  handleClose();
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
        )}

        {tab === 'blank' && (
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
                onClick={handleClose}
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

        {tab === 'ai' &&
          (proposalState ? (
            <AiProposalPreview
              proposal={proposalState.proposal}
              context={proposalState.context}
              meta={proposalState.meta}
              regenerating={aiGenerating}
              onAccept={handleAcceptProposal}
              onRegenerate={runAiGeneration}
              onReject={handleRejectProposal}
            />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAiGeneration();
              }}
              className="max-h-[75vh] overflow-y-auto p-5 space-y-4"
            >
              {/* Status banner when unavailable or loading */}
              {aiStatusLoading && !aiStatus && (
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#14171D] px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F97316]" />
                  Checking AI Documentarian availability...
                </div>
              )}

              {aiStatus && (!aiStatus.enabled || !aiStatus.configured) && (
                <div
                  data-testid="ai-unavailable-banner"
                  className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 space-y-1"
                >
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    AI Documentarian is not currently available
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    {aiStatus.reason ||
                      'AI generation is not configured on this server. You can continue using Starter Templates or Blank Project manually.'}
                  </p>
                </div>
              )}

              {/* HttpOnly Session Cookie Exchange Banner */}
              {isAiAvailable && aiStatus?.requiresAccessToken && (
                <div
                  data-testid="ai-session-panel"
                  className="rounded-lg border border-slate-200 dark:border-[#2C323D] bg-slate-50/80 dark:bg-[#14171D] px-3.5 py-2.5 space-y-2"
                >
                  {aiStatus.authenticated ? (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                        <Unlock className="w-3.5 h-3.5" />
                        AI session unlocked (short-lived HttpOnly cookie)
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleLockSession()}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-[#2C323D] px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                      >
                        <Lock className="w-3 h-3" />
                        Lock Session
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <KeyRound className="w-3 h-3 text-[#F97316]" />
                        Consultant Access Code{' '}
                        <span className="font-normal normal-case">
                          (exchanged server-side for an HttpOnly session cookie; never stored in browser storage)
                        </span>
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="password"
                          autoComplete="off"
                          value={accessCodeInput}
                          onChange={(e) => setAccessCodeInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleUnlockSession();
                            }
                          }}
                          placeholder="Enter consultant access code"
                          className="flex-1 rounded-md border border-slate-200 dark:border-[#2C323D] bg-white dark:bg-[#111317] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-[#F97316]"
                        />
                        <button
                          type="button"
                          disabled={unlockingSession}
                          onClick={() => void handleUnlockSession()}
                          className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 dark:bg-[#262B35] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-[#313846] disabled:opacity-50"
                        >
                          {unlockingSession ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5" />
                          )}
                          Unlock AI Session
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Context Grid (all fields optional/unknown-friendly) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Project Name <span className="font-normal normal-case">(optional)</span>
                  </label>
                  <input
                    value={aiContext.projectName}
                    onChange={(e) =>
                      setAiContext((prev) => ({ ...prev, projectName: e.target.value }))
                    }
                    placeholder="e.g., Northstar Health — Lead-to-Deal"
                    className="w-full rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-[#F97316]"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    CRM Platform
                  </label>
                  <select
                    value={aiContext.profile}
                    onChange={(e) =>
                      setAiContext((prev) => ({
                        ...prev,
                        profile: e.target.value as CRMProfile,
                      }))
                    }
                    className="w-full rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-[#F97316]"
                  >
                    {(Object.keys(PROFILE_META) as CRMProfile[]).map((p) => (
                      <option key={p} value={p}>
                        {PROFILE_META[p].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Industry <span className="font-normal normal-case">(optional)</span>
                  </label>
                  <input
                    value={aiContext.industry}
                    onChange={(e) =>
                      setAiContext((prev) => ({ ...prev, industry: e.target.value }))
                    }
                    placeholder="e.g., B2B SaaS, Multi-Location Dental, Manufacturing"
                    className="w-full rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-[#F97316]"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Business Model <span className="font-normal normal-case">(optional)</span>
                  </label>
                  <input
                    value={aiContext.businessModel}
                    onChange={(e) =>
                      setAiContext((prev) => ({ ...prev, businessModel: e.target.value }))
                    }
                    placeholder="e.g., B2B Direct Sales, Franchise, B2C High-Velocity"
                    className="w-full rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-[#F97316]"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    CRM Subscription Level{' '}
                    <span className="font-normal normal-case">(if known)</span>
                  </label>
                  <input
                    value={aiContext.crmLicensingContext}
                    onChange={(e) =>
                      setAiContext((prev) => ({
                        ...prev,
                        crmLicensingContext: e.target.value,
                      }))
                    }
                    placeholder="e.g., HubSpot Sales Pro + Marketing Starter (or Unknown)"
                    className="w-full rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-[#F97316]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Locations / Units
                    </label>
                    <input
                      value={aiContext.locationsOrUnits}
                      onChange={(e) =>
                        setAiContext((prev) => ({
                          ...prev,
                          locationsOrUnits: e.target.value,
                        }))
                      }
                      placeholder="e.g., 12 clinics"
                      className="w-full rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-[#F97316]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Architecture State
                    </label>
                    <select
                      value={aiContext.stateTag}
                      onChange={(e) =>
                        setAiContext((prev) => ({
                          ...prev,
                          stateTag: e.target.value as 'current_state' | 'future_state',
                        }))
                      }
                      className="w-full rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-[#F97316]"
                    >
                      <option value="current_state">Current State</option>
                      <option value="future_state">Future State</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Natural-Language Description */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Business Description or Discovery Notes
                  </label>
                  <span className="text-[10px] text-slate-400">
                    {aiDescription.length}/12000
                  </span>
                </div>
                <textarea
                  rows={5}
                  value={aiDescription}
                  onChange={(e) => setAiDescription(e.target.value)}
                  maxLength={12000}
                  placeholder="Describe lead sources, CRM objects, lifecycle and pipeline stages, automations, manual handoffs, external integrations, exceptions, and any open questions..."
                  className="w-full rounded-md border border-slate-200 dark:border-[#2C323D] bg-slate-50 dark:bg-[#111317] px-3 py-2 text-xs leading-relaxed text-slate-900 dark:text-slate-100 outline-none focus:border-[#F97316] resize-y"
                />
              </div>

              {/* Privacy disclosure */}
              <div className="flex items-start gap-2 rounded-lg border border-slate-200 dark:border-[#262B35] bg-slate-50/70 dark:bg-[#14171D] px-3 py-2 text-[11px] text-slate-600 dark:text-slate-400">
                <ShieldCheck className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Only the context and description entered above will be sent to the configured AI provider ({aiStatus?.provider || 'gemini'}). Avoid pasting sensitive customer PII or credentials. You will review a read-only visual preview before anything is added to your workspace.
                </p>
              </div>

              {/* Error banner */}
              {aiError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300 space-y-1"
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {aiError.message}
                  </div>
                  {aiError.details && aiError.details.length > 0 && (
                    <ul className="list-disc pl-5 text-[11px] space-y-0.5">
                      {aiError.details.map((d, idx) => (
                        <li key={idx}>{d}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#262B35]">
                <button
                  type="button"
                  onClick={handleClose}
                  className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#22262F]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={aiGenerating || !isAiAvailable || needsSessionUnlock}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#F97316] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#EA580C] disabled:opacity-50"
                >
                  {aiGenerating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Generating Proposal...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      Generate Preview
                    </>
                  )}
                </button>
              </div>
            </form>
          ))}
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
