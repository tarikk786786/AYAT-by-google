import { Factory, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, Panel, PanelHeader, SelectInput, StatusToneText, TextInput } from '../components/ui/Primitives.tsx';
import {
  createFactoryProposal,
  decideFactoryProposal,
  decideFactoryRelease,
  fetchFactoryProposals,
  prepareFactoryIsolatedBuild,
  type FactoryProposalRecord,
} from '../lib/ayatClient.ts';

export function FactoryScreen() {
  const [proposals, setProposals] = useState<FactoryProposalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [kind, setKind] = useState<'application' | 'capability'>('application');
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [summary, setSummary] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchFactoryProposals();
      if (!res.ok) {
        setProposals([]);
        setError(res.error ?? 'Factory registry is unavailable.');
        return;
      }
      setProposals(res.proposals ?? []);
    } catch (err) {
      setProposals([]);
      setError(err instanceof Error ? err.message : 'Factory registry request failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return proposals;
    return proposals.filter((item) =>
      [item.title, item.objective, item.status, item.kind].some((value) => String(value ?? '').toLowerCase().includes(q)),
    );
  }, [filter, proposals]);

  const createProposal = async () => {
    setBusyId('create');
    setStatusBanner(null);
    try {
      const res = await createFactoryProposal({
        kind,
        title,
        objective,
        summary,
        category: 'general',
        requirements: objective.trim() ? [objective.trim()] : [],
        requestedPermissions: ['read_only'],
      });
      if (!res.ok || !res.proposal) {
        setStatusBanner(res.error ?? 'Proposal was not stored.');
        return;
      }
      setTitle('');
      setObjective('');
      setSummary('');
      setStatusBanner(`Proposal ${res.proposal.id} stored as ${res.proposal.status}. Execution remains disabled.`);
      await refresh();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Proposal create failed.');
    } finally {
      setBusyId(null);
    }
  };

  const runAction = async (id: string, action: () => Promise<{ ok: boolean; proposal?: FactoryProposalRecord; error?: string }>) => {
    setBusyId(id);
    setStatusBanner(null);
    try {
      const res = await action();
      if (!res.ok) {
        setStatusBanner(res.error ?? 'Factory action failed.');
        return;
      }
      setStatusBanner(
        res.proposal
          ? `${res.proposal.title}: ${res.proposal.status}. Execution allowed: ${res.proposal.executionAllowed ? 'yes' : 'no'}.`
          : 'Factory action completed.',
      );
      await refresh();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Factory action failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Factory className="h-4 w-4 text-[#C5A46D]" />
              Application & Capability Factory
            </span>
          }
          subtitle="Live proposal registry. Approval prepares an isolated artifact only. Generated code is not executed."
          action={
            <Button size="sm" variant="outline" onClick={() => void refresh()}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          }
        />
        <p className="px-4 pb-3 text-xs leading-5 text-[#9AA5B1]">
          Creating a proposal never installs packages, writes generated source, or starts a process. Owner approval only permits a later isolated build artifact. Release approval still leaves execution disabled until a separate release gate exists.
        </p>
      </Panel>

      <Panel>
        <PanelHeader title="Create proposal" subtitle="Stored in the Python runtime registry through the Studio gateway." />
        <div className="grid gap-3 p-4 md:grid-cols-2">
          <SelectInput value={kind} onChange={(event) => setKind(event.target.value as 'application' | 'capability')}>
            <option value="application">Application</option>
            <option value="capability">Capability</option>
          </SelectInput>
          <TextInput value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Proposal title" />
          <TextInput
            className="md:col-span-2"
            value={objective}
            onChange={(event) => setObjective(event.target.value)}
            placeholder="Objective"
          />
          <TextInput
            className="md:col-span-2"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            placeholder="Short summary"
          />
          <div>
            <Button disabled={!title.trim() || !objective.trim() || busyId === 'create'} onClick={() => void createProposal()}>
              Save proposal
            </Button>
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Proposal registry" subtitle="Records come from /api/factory/proposals. Empty means the runtime has no stored proposals." />
        <div className="px-4 pb-3">
          <TextInput value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter proposals" />
        </div>
        {loading && <p className="px-4 pb-4 text-xs text-[#9AA5B1]">Loading factory proposals…</p>}
        {error && <p className="px-4 pb-4 text-xs text-rose-200">{error}</p>}
        {!loading && !error && visible.length === 0 && (
          <div className="px-4 pb-4">
            <EmptyState title="No factory proposals" description="Create a proposal to start the review lifecycle. Sample records are not shown." />
          </div>
        )}
        <div className="space-y-3 px-4 pb-4">
          {visible.map((proposal) => (
            <div key={proposal.id} className="rounded-xl border border-[#F7F2E7]/[0.08] bg-[#101618] p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm text-[#F7F2E7]">{proposal.title}</p>
                  <p className="mt-1 text-xs text-[#9AA5B1]">{proposal.objective}</p>
                </div>
                <StatusToneText tone={proposal.executionAllowed ? 'warning' : 'muted'}>
                  {proposal.status} · execution {proposal.executionAllowed ? 'allowed' : 'disabled'}
                </StatusToneText>
              </div>
              <p className="mt-2 font-mono text-[11px] text-[#7E8B97]">{proposal.id}</p>
              {proposal.isolatedBuild?.workspace && (
                <p className="mt-1 text-[11px] text-[#9AA5B1]">Isolated workspace: {proposal.isolatedBuild.workspace}</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {proposal.status === 'pending_review' && (
                  <>
                    <Button
                      size="sm"
                      disabled={busyId === proposal.id}
                      onClick={() => void runAction(proposal.id, () => decideFactoryProposal(proposal.id, 'approve_for_isolated_build'))}
                    >
                      Approve isolated build
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === proposal.id}
                      onClick={() => void runAction(proposal.id, () => decideFactoryProposal(proposal.id, 'reject'))}
                    >
                      Reject
                    </Button>
                  </>
                )}
                {proposal.status === 'approved_for_isolated_build' && (
                  <Button
                    size="sm"
                    disabled={busyId === proposal.id}
                    onClick={() => void runAction(proposal.id, () => prepareFactoryIsolatedBuild(proposal.id))}
                  >
                    Prepare isolated artifact
                  </Button>
                )}
                {proposal.status === 'isolated_build_prepared' && (
                  <>
                    <Button
                      size="sm"
                      disabled={busyId === proposal.id}
                      onClick={() => void runAction(proposal.id, () => decideFactoryRelease(proposal.id, 'approve_release'))}
                    >
                      Approve release review
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === proposal.id}
                      onClick={() => void runAction(proposal.id, () => decideFactoryRelease(proposal.id, 'reject_release'))}
                    >
                      Reject release
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        {statusBanner && <p className="px-4 pb-4 text-xs text-[#C5A46D]">{statusBanner}</p>}
      </Panel>
    </div>
  );
}
