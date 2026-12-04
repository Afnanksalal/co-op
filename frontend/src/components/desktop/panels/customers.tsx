'use client';

import { useState } from 'react';
import { EnvelopeSimple, MagnifyingGlass, PencilSimple, Plus, Sparkle, Trash, UsersThree, X } from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  createCampaign,
  createLead,
  deleteLead,
  discoverLeads,
  generateCampaignEmails,
  sendCampaignEmails,
  sendSingleCampaignEmail,
  updateCampaignEmail,
  updateLead,
  type Campaign,
  type CampaignEmail,
  type DesktopState,
  type Lead,
} from '@/lib/desktop/runtime';
import {
  blankCampaign,
  blankLead,
  campaignStatusLabels,
  emailStatusLabels,
  optionLabels,
} from '../constants';
import {
  DesktopPage,
  EmptyState,
  Field,
  PanelTitle,
  SegmentedControl,
  SelectField,
  TextArea,
} from '../shared';
import { leadName, looksLikeEmail } from '../utils';
import { FunnelBar } from '../viz/funnel-bar';
import { CampaignList } from './customers-campaign-list';
import { EmailDraftsTab } from './customers-email-tab';

export function OutreachPanel({
  state,
  busyAction,
  runWithState,
}: {
  state: DesktopState;
  busyAction: string;
  runWithState: (
    label: string,
    action: () => Promise<DesktopState>,
    success: string
  ) => Promise<boolean>;
}) {
  const [activeTab, setActiveTab] = useState('leads');
  const [discovery, setDiscovery] = useState({ query: '', leadType: 'company', maxLeads: 5 });
  const [lead, setLead] = useState(blankLead);
  const [campaign, setCampaign] = useState(blankCampaign);
  const webSearchReady =
    state.modelSettings.researchProvider === 'firecrawl' &&
    state.modelSettings.firecrawlApiKeySaved;
  const leadsWithEmail = state.leads.filter(
    (l) => l.email.trim() && looksLikeEmail(l.email)
  );
  const leadsWithoutEmail = state.leads.length - leadsWithEmail.length;
  const tabs = [
    { id: 'leads', label: `Prospects (${state.leads.length})` },
    { id: 'campaigns', label: `Outreach plans (${state.campaigns.length})` },
    { id: 'emails', label: `Email drafts (${state.campaignEmails.length})` },
  ];

  const [editingLeadId, setEditingLeadId] = useState<string | null>(null);
  const [editingLeadEmail, setEditingLeadEmail] = useState('');
  const [pipelineStage, setPipelineStage] = useState<string>('all');
  const [leadDrawer, setLeadDrawer] = useState<'none' | 'find' | 'add'>('none');

  const withEmailCount = state.leads.filter((l) => l.email.trim().length > 0).length;
  const highFitCount = state.leads.filter((l) => l.leadScore >= 70).length;
  const draftedCount = state.campaignEmails.length;
  const sentCount = state.campaignEmails.filter((e) => e.status === 'sent').length;

  const draftedEmails = new Set(
    state.campaignEmails.map((e) => e.to.trim().toLowerCase()).filter(Boolean)
  );
  const draftedLeadIds = new Set(state.campaignEmails.map((e) => e.leadId).filter(Boolean));
  const sentEmails = new Set(
    state.campaignEmails
      .filter((e) => e.status === 'sent')
      .map((e) => e.to.trim().toLowerCase())
      .filter(Boolean)
  );
  const sentLeadIds = new Set(
    state.campaignEmails
      .filter((e) => e.status === 'sent')
      .map((e) => e.leadId)
      .filter(Boolean)
  );

  const filteredLeads = state.leads.filter((item) => {
    if (pipelineStage === 'email') return item.email.trim().length > 0;
    if (pipelineStage === 'high_fit') return item.leadScore >= 70;
    if (pipelineStage === 'drafted') {
      return (
        draftedLeadIds.has(item.id) ||
        (item.email.trim().length > 0 && draftedEmails.has(item.email.trim().toLowerCase()))
      );
    }
    if (pipelineStage === 'sent') {
      return (
        sentLeadIds.has(item.id) ||
        (item.email.trim().length > 0 && sentEmails.has(item.email.trim().toLowerCase()))
      );
    }
    return true;
  });

  async function saveLeadEmail(item: Lead) {
    const ok = await runWithState(
      'lead-update',
      () =>
        updateLead(item.id, {
          leadType: item.leadType,
          name: item.name,
          companyName: item.companyName,
          email: editingLeadEmail.trim(),
          website: item.website,
          profileUrl: item.profileUrl,
          platform: item.platform,
          niche: item.niche,
          location: item.location,
          description: item.description,
          leadScore: item.leadScore,
          status: item.status,
          source: item.source,
        }),
      'Prospect email updated.'
    );
    if (ok) {
      setEditingLeadId(null);
      setEditingLeadEmail('');
    }
  }

  return (
    <DesktopPage>
      <div className="sticky top-0 z-20 -mx-1 bg-background/95 px-1 pb-3 backdrop-blur">
        <SegmentedControl value={activeTab} onChange={setActiveTab} options={tabs} />
      </div>

      {activeTab === 'leads' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">Click any stage to filter prospects</p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 px-3 text-xs"
                onClick={() => setLeadDrawer((d) => (d === 'find' ? 'none' : 'find'))}
              >
                {leadDrawer === 'find' ? <X className="h-3.5 w-3.5" /> : <MagnifyingGlass className="h-3.5 w-3.5" />}
                {leadDrawer === 'find' ? 'Close' : 'Find'}
              </Button>
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs"
                onClick={() => setLeadDrawer((d) => (d === 'add' ? 'none' : 'add'))}
              >
                {leadDrawer === 'add' ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {leadDrawer === 'add' ? 'Close' : 'Add'}
              </Button>
            </div>
          </div>

          {leadDrawer === 'find' && (
            <form
              className="coop-surface rounded-xl p-5"
              onSubmit={(event) => {
                event.preventDefault();
                void runWithState('discover', () => discoverLeads(discovery), 'Prospects found.');
              }}
            >
              <PanelTitle icon={Sparkle} title="Find prospects" />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-background p-3">
                <p className="text-sm leading-6 text-muted-foreground">
                  Searches the web for matching people or companies, then saves results locally.
                </p>
                <Badge variant={webSearchReady ? 'secondary' : 'outline'}>
                  {webSearchReady ? 'Ready' : 'Needs setup'}
                </Badge>
              </div>
              <TextArea
                label="Search brief"
                value={discovery.query}
                onChange={(query) => setDiscovery({ ...discovery, query })}
                minHeight="min-h-28"
                placeholder="Example: US finance leaders at B2B SaaS companies that need better reporting"
              />
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <SelectField
                  label="Type"
                  value={discovery.leadType}
                  onChange={(leadType) => setDiscovery({ ...discovery, leadType })}
                  options={['company', 'person']}
                />
                <Field
                  label="Max leads"
                  type="number"
                  value={String(discovery.maxLeads)}
                  onChange={(maxLeads) => {
                    const parsed = Number(maxLeads);
                    setDiscovery({
                      ...discovery,
                      maxLeads: Number.isFinite(parsed) ? Math.max(1, Math.min(25, parsed)) : 5,
                    });
                  }}
                />
              </div>
              {!webSearchReady && (
                <p className="mt-3 text-xs leading-5 text-muted-foreground">
                  Open Account, choose Settings, and save a web research key first.
                </p>
              )}
              <Button
                className="mt-5"
                type="submit"
                disabled={busyAction === 'discover' || !webSearchReady || !discovery.query.trim()}
              >
                Find prospects
              </Button>
            </form>
          )}
          {leadDrawer === 'add' && (
            <form
              className="coop-surface rounded-xl p-5"
              onSubmit={(event) => {
                event.preventDefault();
                void runWithState('lead', () => createLead(lead), 'Prospect saved.').then((ok) => {
                  if (ok) {
                    setLead(blankLead);
                    setLeadDrawer('none');
                  }
                });
              }}
            >
              <PanelTitle icon={UsersThree} title="Add a prospect" />
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  label="Prospect type"
                  value={lead.leadType}
                  onChange={(leadType) => setLead({ ...lead, leadType })}
                  options={['company', 'person']}
                />
                <Field
                  label="Email"
                  value={lead.email}
                  onChange={(email) => setLead({ ...lead, email })}
                />
                <Field
                  label="Name"
                  value={lead.name}
                  onChange={(name) => setLead({ ...lead, name })}
                />
                <Field
                  label="Company"
                  value={lead.companyName}
                  onChange={(companyName) => setLead({ ...lead, companyName })}
                />
                <Field
                  label="Website"
                  value={lead.website}
                  onChange={(website) => setLead({ ...lead, website })}
                />
                <Field
                  label="Niche"
                  value={lead.niche}
                  onChange={(niche) => setLead({ ...lead, niche })}
                />
              </div>
              <Button className="mt-4 h-8 px-4 text-xs" size="sm" type="submit">
                Save
              </Button>
            </form>
          )}
          <section className="coop-surface min-w-0 rounded-xl p-5">
            <PanelTitle icon={UsersThree} title="Prospects" />
            <div className="mb-4">
              <FunnelBar
                activeStageId={pipelineStage}
                onSelectStage={(id) =>
                  setPipelineStage((cur) => (cur === id ? 'all' : id))
                }
                stages={[
                  { id: 'all', label: 'Discovered', count: state.leads.length, accent: '#18181b' },
                  { id: 'email', label: 'Has Email', count: withEmailCount, accent: '#2563eb' },
                  { id: 'high_fit', label: 'High Fit ≥70%', count: highFitCount, accent: '#059669' },
                  { id: 'drafted', label: 'Drafted', count: draftedCount, accent: '#d97706' },
                  { id: 'sent', label: 'Sent', count: sentCount, accent: '#7c3aed' },
                ]}
              />
            </div>
            {state.leads.length > 0 && leadsWithoutEmail > 0 && (
              <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm leading-6 text-muted-foreground">
                <strong className="text-foreground">{leadsWithoutEmail}</strong> of{' '}
                {state.leads.length} prospects have no email address. Web discovery finds
                candidates from public sources — add email addresses to each prospect before
                generating outreach emails.
              </div>
            )}
            <div className="grid gap-3">
              {filteredLeads.map((item) => (
                <article
                  key={item.id}
                  className="rounded-lg border border-border/50 bg-background p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate font-medium">{leadName(item)}</h3>
                      <p className="mt-1 break-all text-sm text-muted-foreground">
                        {item.email || item.website || item.profileUrl || 'No contact yet'}
                      </p>
                      <p className="mt-2 break-words text-xs text-muted-foreground">
                        {[item.platform, item.niche, item.location].filter(Boolean).join(' - ')}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline">{item.status}</Badge>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Edit prospect email"
                          onClick={() => {
                            setEditingLeadId(editingLeadId === item.id ? null : item.id);
                            setEditingLeadEmail(item.email);
                          }}
                        >
                          <PencilSimple className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Delete prospect"
                          disabled={busyAction === 'lead-delete'}
                          onClick={() =>
                            void runWithState(
                              'lead-delete',
                              () => deleteLead(item.id),
                              'Prospect deleted.'
                            )
                          }
                        >
                          <Trash className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      {item.email.trim() ? (
                        <Badge variant={item.leadScore >= 70 ? 'success' : 'secondary'}>
                          {item.leadScore === 0 ? 'Unscored' : `${item.leadScore}% fit`}
                        </Badge>
                      ) : (
                        <Badge variant="outline">No email</Badge>
                      )}
                    </div>
                  </div>
                  {editingLeadId === item.id && (
                    <div className="mt-3 flex gap-2 border-t border-border/50 pt-3">
                      <Input
                        value={editingLeadEmail}
                        onChange={(e) => setEditingLeadEmail(e.target.value)}
                        placeholder="name@company.com"
                        type="email"
                      />
                      <Button
                        size="sm"
                        disabled={busyAction === 'lead-update'}
                        onClick={() => void saveLeadEmail(item)}
                      >
                        Save
                      </Button>
                    </div>
                  )}
                </article>
              ))}
              {state.leads.length === 0 && (
                <EmptyState
                  icon={UsersThree}
                  title="No prospects yet"
                  text="Find or add prospects locally, then turn them into outreach emails."
                />
              )}
            </div>
          </section>
        </div>
      )}

      {activeTab === 'campaigns' && (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
          <form
            className="rounded-lg border border-border/50 bg-card p-5"
            onSubmit={(event) => {
              event.preventDefault();
              void runWithState(
                'campaign',
                () => createCampaign(campaign),
                'Outreach plan saved.'
              ).then(() => setCampaign(blankCampaign));
            }}
          >
            <PanelTitle icon={EnvelopeSimple} title="Outreach plan" />
            <div className="grid gap-4 lg:grid-cols-2">
              <Field
                label="Name"
                value={campaign.name}
                onChange={(name) => setCampaign({ ...campaign, name })}
              />
              <SelectField
                label="Draft style"
                value={campaign.mode}
                onChange={(mode) => setCampaign({ ...campaign, mode })}
                options={['ai_personalized', 'single_template']}
              />
              <SelectField
                label="Send to"
                value={campaign.targetLeadType}
                onChange={(targetLeadType) => setCampaign({ ...campaign, targetLeadType })}
                options={['company', 'person']}
              />
              <Field
                label="Tone"
                value={campaign.tone}
                onChange={(tone) => setCampaign({ ...campaign, tone })}
              />
              <Field
                label="Goal"
                value={campaign.campaignGoal}
                onChange={(campaignGoal) => setCampaign({ ...campaign, campaignGoal })}
              />
              <Field
                label="Call to action"
                value={campaign.callToAction}
                onChange={(callToAction) => setCampaign({ ...campaign, callToAction })}
              />
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <TextArea
                label="Subject template"
                value={campaign.subjectTemplate}
                onChange={(subjectTemplate) => setCampaign({ ...campaign, subjectTemplate })}
              />
              <TextArea
                label="Body template"
                value={campaign.bodyTemplate}
                onChange={(bodyTemplate) => setCampaign({ ...campaign, bodyTemplate })}
              />
            </div>
            <Button className="mt-5" type="submit">
              Create outreach plan
            </Button>
          </form>
          <CampaignList
            campaigns={state.campaigns}
            leads={state.leads}
            busyAction={busyAction}
            runWithState={runWithState}
          />
        </div>
      )}

      {activeTab === 'emails' && (
        <EmailDraftsTab
          emails={state.campaignEmails}
          busyAction={busyAction}
          runWithState={runWithState}
        />
      )}
    </DesktopPage>
  );
}


