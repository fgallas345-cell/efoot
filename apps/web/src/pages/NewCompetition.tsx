import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { InfoForm } from '../components/InfoForm';
import { WizardSteps } from './Wizard';
import { PageHeader } from '../components/ui';

export default function NewCompetition() {
  const { run } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  return (
    <div>
      <PageHeader title="Nouvelle compétition" subtitle="Prête en moins de 10 minutes" />
      <WizardSteps step={1} />
      <InfoForm
        initial={{ name: '', season: String(new Date().getFullYear()), visibility: 'private', format: 'league', logoUrl: null }}
        submitLabel="Continuer"
        onSubmit={async (v) => {
          const c = await run(() => Api.createCompetition({ ...v, season: v.season || null }));
          if (c) {
            qc.invalidateQueries({ queryKey: ['me'] });
            qc.invalidateQueries({ queryKey: ['my-competitions'] });
            nav(`/c/${c.slug}/edit?step=2`, { replace: true });
          }
        }}
      />
    </div>
  );
}
