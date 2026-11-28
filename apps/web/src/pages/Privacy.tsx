import { Link } from 'react-router-dom';
import { Card } from '../components/ui';

export default function Privacy() {
  return (
    <div className="space-y-4 text-sm leading-relaxed">
      <Link to="/" className="inline-flex min-h-11 items-center font-semibold text-accent">
        ← Retour
      </Link>
      <h1 className="text-2xl font-black">Confidentialité et conditions</h1>
      <Card className="space-y-3">
        <h2 className="font-bold">Données collectées</h2>
        <p>Uniquement votre numéro de téléphone (au format international) et votre pseudo. Ni e-mail, ni date de naissance, ni adresse.</p>
        <p>Les numéros ne sont jamais affichés aux autres participants. Seul l'organisateur d'une compétition voit les numéros qu'il a lui-même inscrits.</p>
        <p>L'organisateur s'engage à avoir l'accord des joueurs avant d'enregistrer leur numéro.</p>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-bold">Connexion sans code</h2>
        <p>
          La connexion se fait avec le seul numéro : toute personne qui connaît votre numéro peut consulter ce que vous voyez, mais ne peut rien modifier. Les actions
          d'organisateur sont protégées par un code personnel, et chaque modification de résultat est enregistrée dans un journal.
        </p>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-bold">Vos droits</h2>
        <p>Vous pouvez supprimer votre compte à tout moment depuis votre profil. Vos résultats restent visibles sous « Joueur supprimé » pour préserver les classements.</p>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-bold">Conditions d'utilisation</h2>
        <p>eFoot Cup est un outil d'organisation de compétitions entre amis. Pas de paris d'argent. Application non affiliée à Konami ; eFootball est une marque de son propriétaire.</p>
      </Card>
    </div>
  );
}
