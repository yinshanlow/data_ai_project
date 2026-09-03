'use client';
import { SubHeader, LegalFootnote, useCarpoolGate, GateChecklist, gateComplete } from '@/components/carpoolShared';
import { GroupsBrowser } from '@/components/GroupsBrowser';

export default function GroupsPage() {
  const gate = useCarpoolGate();
  return (
    <div className="space-y-4">
      <SubHeader titleKey="carpool.launch.groups" descKey="groups.sub" />
      {gate && !gateComplete(gate) ? <GateChecklist gate={gate} /> : <GroupsBrowser />}
      <LegalFootnote />
    </div>
  );
}
