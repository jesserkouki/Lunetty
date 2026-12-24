export interface OrderStatusOption {
  value: string;
  label: string;
  primary?: boolean;
}

const ORDER_STATUS_TRANSITIONS: Readonly<
  Record<string, readonly OrderStatusOption[]>
> = {
  EN_ATTENTE_PAIEMENT: [
    { value: "ANNULE", label: "Annuler" },
  ],
  PAYE: [
    { value: "CONFIRME", label: "Confirmer la commande", primary: true },
    { value: "ANNULE", label: "Annuler" },
  ],
  EN_ATTENTE_APPROVISIONNEMENT: [
    { value: "ANNULE", label: "Annuler" },
  ],
  CONFIRME: [
    {
      value: "EN_TRAITEMENT",
      label: "Passer en préparation atelier",
      primary: true,
    },
    { value: "ANNULE", label: "Annuler" },
  ],
  EN_TRAITEMENT: [
    {
      value: "PRET_A_RETIRER",
      label: "Prêt au retrait en boutique",
      primary: true,
    },
    { value: "EXPEDIE", label: "Expédier au client" },
    { value: "ANNULE", label: "Annuler" },
  ],
  PRET_A_RETIRER: [
    { value: "TERMINE", label: "Remis au client (Finaliser)", primary: true },
  ],
  EXPEDIE: [
    { value: "TERMINE", label: "Remis au client (Finaliser)", primary: true },
  ],
};

export function getOrderStatusTransitions(
  status: string,
): readonly OrderStatusOption[] {
  return ORDER_STATUS_TRANSITIONS[status] ?? [];
}
