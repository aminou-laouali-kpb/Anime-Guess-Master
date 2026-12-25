import React from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="space-y-1">
    <h3 className="font-bold">{title}</h3>
    {children}
  </section>
);

// What the code really does with data, and nothing else. Keep it true when
// socket.ts, the API's stats.ts, ledger.ts, reports.ts or rate-limit.ts change.
export const PrivacyDialog: React.FC<{ open: boolean; onOpenChange: (open: boolean) => void }> = ({ open, onOpenChange }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle className="font-display text-2xl">Confidentialité</DialogTitle>
        <DialogDescription>Ce que le jeu enregistre, où, et pour quoi faire.</DialogDescription>
      </DialogHeader>
      <div className="space-y-4 text-sm leading-relaxed">
        <Section title="Pas de compte">
          <p>
            Aucun e-mail ni mot de passe n’est demandé. Le jeu n’utilise ni cookie, ni publicité, ni mesure
            d’audience sur ce site.
          </p>
        </Section>
        <Section title="Dans ton navigateur">
          <p>
            Ton pseudo, tes réglages (sons, réactions, astuces déjà vues) et deux codes secrets tirés au hasard : l’un
            te rend ta place après une coupure, l’autre relie tes parties à tes statistiques. Effacer les données de
            ce site dans ton navigateur les supprime : tu repars alors avec un profil neuf.
          </p>
        </Section>
        <Section title="Pendant une partie">
          <p>
            Ton adversaire voit ton pseudo, tes questions, tes réponses et tes réactions. La partie n’existe que dans
            la mémoire du serveur et disparaît quand les joueurs l’ont quittée.
          </p>
        </Section>
        <Section title="Statistiques et classement">
          <p>
            Quand ils sont activés, le serveur enregistre pour chaque partie terminée contre une autre personne : les
            deux joueurs, le résultat, le mode et la date. Ton profil contient ton pseudo, ton score, tes victoires et
            défaites, tes séries de victoires, et une empreinte de ton code secret, pas le code lui-même. Il a aussi un
            solde d’Éclats, la monnaie de l’application mobile : chaque partie qui en rapporte, y compris contre
            l’ordinateur, y ajoute une ligne datée. Le classement, avec les pseudos, est public.
          </p>
        </Section>
        <Section title="Signalements">
          <p>
            Un joueur de l’application mobile peut signaler son adversaire. Le pseudo et les questions libres de la
            personne signalée sont alors enregistrés pour être relus.
          </p>
        </Section>
        <Section title="Adresse IP">
          <p>
            Le serveur s’en sert pour limiter les abus (nombre de connexions par réseau) et pour ne pas classer deux
            joueurs du même réseau, ni trop souvent les mêmes réseaux entre eux : elle reste pour cela en mémoire environ
            une journée. Elle n’est pas enregistrée dans la base du jeu, mais peut figurer dans les journaux du serveur
            quand une connexion est coupée pour abus.
          </p>
        </Section>
        <Section title="Portraits des personnages">
          <p>
            Ton navigateur charge les portraits des personnages d’anime directement depuis AniList (s4.anilist.co), qui
            reçoit donc ton adresse IP. Tout le reste, polices comprises, vient de ce site.
          </p>
        </Section>
      </div>
    </DialogContent>
  </Dialog>
);
