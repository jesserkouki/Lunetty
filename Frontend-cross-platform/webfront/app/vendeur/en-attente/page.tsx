'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';

export default function VendeurEnAttentePage() {
  const router = useRouter();
  const { user, status } = useAuth();
  const isRejected = user?.accountType === 'VENDEUR_REJECTED';

  useEffect(() => {
    if (status === 'guest') router.replace('/sign-in');
    else if (status === 'authenticated' && user?.accountType === 'VENDEUR') {
      router.replace('/optician/dashboard');
    } else if (status === 'authenticated' && user?.accountType === 'CLIENT') {
      router.replace('/');
    }
  }, [router, status, user?.accountType]);

  if (
    status !== 'authenticated' ||
    (user?.accountType !== 'VENDEUR_PENDING' && !isRejected)
  ) {
    return (
      <main className="grid min-h-screen place-items-center px-5 text-sm text-muted" role="status">
        Chargement de votre dossier…
      </main>
    );
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-5 py-16 text-foreground">
      <section className="w-full max-w-xl rounded-3xl border border-line bg-white/70 p-8 text-center shadow-sm dark:bg-white/[0.04] sm:p-10">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent">
          {isRejected ? 'Demande non approuvée' : 'Dossier en cours d’examen'}
        </p>
        <h1 className="mt-4 font-serif text-3xl font-semibold">
          {isRejected ? 'Votre demande a été examinée' : 'Merci pour votre inscription'}
        </h1>
        <p className="mt-4 text-sm leading-7 text-muted">
          {isRejected
            ? 'Votre demande vendeur n’a pas été approuvée. Vous ne pouvez pas accéder à l’espace vendeur.'
            : 'Votre dossier vendeur a bien été envoyé et reste en cours d’examen. L’accès à l’espace vendeur sera disponible après approbation.'}
        </p>
        {user.offre_vendeur_snapshot && (
          <div className="mt-6 rounded-2xl border border-line p-4 text-left">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">
              Offre choisie
            </p>
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
              <strong className="text-base">{user.offre_vendeur_snapshot.planName}</strong>
              <span className="text-sm text-muted">
                {user.offre_vendeur_snapshot.price} DT / {periodLabel(user.offre_vendeur_snapshot.billingPeriod)}
              </span>
            </div>
            {user.offre_vendeur_snapshot.addons.map((addon) => (
              <p key={addon.id} className="mt-2 text-sm text-muted">
                {addon.name} (+{addon.price} DT)
              </p>
            ))}
            <p className="mt-3 text-sm font-semibold">
              Total : {user.offre_vendeur_snapshot.totalPrice} DT
            </p>
          </div>
        )}
      </section>
    </main>
  );
}

function periodLabel(period: 'MENSUEL' | 'ANNUEL' | 'UNIQUE') {
  if (period === 'MENSUEL') return 'mois';
  if (period === 'ANNUEL') return 'an';
  return 'une fois';
}
