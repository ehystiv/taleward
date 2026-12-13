import { useLingui } from '@lingui/react/macro';
import { UserPlus, Users, X } from 'lucide-react';
import { useState } from 'react';
import { sectionOfType } from '../../app/sections';
import type { Member_Serialize as Member } from '../../bindings';
import { EntityForm } from '../../components/section/EntityForm';
import { EntityImage } from '../../components/section/EntityImage';
import { SheetTitle } from '../../components/section/SheetParts';
import { ghostButton, iconButton, textInput } from '../../components/styles';
import { useOpenEntity } from '../entities/useOpenEntity';
import { emptyNpcData } from '../npcs/npcData';
import { useNpcForm } from '../npcs/useNpcForm';
import {
  useCreateFactionMember,
  useFactionMembers,
  useRemoveFactionMember,
  useSetMemberRole,
} from './api';
import { MemberPicker } from './MemberPicker';

const color = sectionOfType('npc')?.color ?? 'var(--cat-npc)';

function MemberCard({ factionId, member }: { factionId: string; member: Member }) {
  const { t } = useLingui();
  const open = useOpenEntity();
  const remove = useRemoveFactionMember(factionId);
  const setRole = useSetMemberRole(factionId);
  const { npc } = member;
  const [role, setRoleText] = useState(member.role);
  // A refetch can bring a newer role (e.g. a save that landed after the sheet reopened).
  const [savedRole, setSavedRole] = useState(member.role);
  if (member.role !== savedRole) {
    setSavedRole(member.role);
    setRoleText(member.role);
  }

  const commit = () => {
    if (role !== member.role) setRole.mutate({ npcId: npc.id, role });
  };

  return (
    <li className="relative flex flex-col gap-1 rounded-md border border-border-faint bg-surface p-2">
      <button
        type="button"
        className={`${iconButton} absolute right-3 top-3 z-10 !size-6 bg-surface-deep/70`}
        aria-label={t`Remove ${npc.name} from the faction`}
        title={t`Remove ${npc.name} from the faction`}
        onClick={() => remove.mutate(npc.id)}
      >
        <X aria-hidden="true" size={14} />
      </button>
      <EntityImage assetId={npc.imageAssetId} color={color} className="aspect-[4/3]" />
      <button
        type="button"
        title={npc.name}
        className="truncate text-left font-display text-text hover:text-gold-light"
        onClick={() => open(npc)}
      >
        {npc.name}
      </button>
      <input
        className={`${textInput} !py-1 text-sm`}
        aria-label={t`Role of ${npc.name}`}
        placeholder={t`Role`}
        value={role}
        autoComplete="off"
        onChange={(e) => setRoleText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </li>
  );
}

export function MembersPanel({ factionId }: { factionId: string }) {
  const { t } = useLingui();
  const members = useFactionMembers(factionId).data ?? [];
  const createMember = useCreateFactionMember(factionId);
  const [picking, setPicking] = useState(false);
  const [creating, setCreating] = useState(false);

  return (
    <section aria-label={t`Members`} className="flex min-w-0 flex-col gap-3">
      <SheetTitle>{t`Members · ${members.length}`}</SheetTitle>
      {members.length === 0 && <p className="italic text-text-muted">{t`No members yet.`}</p>}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
        {members.map((member) => (
          <MemberCard key={member.npc.id} factionId={factionId} member={member} />
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={ghostButton} onClick={() => setPicking(true)}>
          <Users aria-hidden="true" size={16} />
          {t`Add existing NPCs`}
        </button>
        <button type="button" className={ghostButton} onClick={() => setCreating(true)}>
          <UserPlus aria-hidden="true" size={16} />
          {t`New NPC in faction`}
        </button>
      </div>
      {picking && (
        <MemberPicker
          factionId={factionId}
          memberIds={new Set(members.map((m) => m.npc.id))}
          onClose={() => setPicking(false)}
        />
      )}
      {creating && (
        <EntityForm
          type="npc"
          singular={t`NPC`}
          color={color}
          entityId={null}
          folderId={null}
          data={{ type: 'npc', ...emptyNpcData }}
          useTypeForm={useNpcForm}
          onSave={(input) => createMember.mutateAsync(input)}
          onClose={() => setCreating(false)}
        />
      )}
    </section>
  );
}
