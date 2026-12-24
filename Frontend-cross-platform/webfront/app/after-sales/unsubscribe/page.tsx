"use client";

import { useEffect, useState } from "react";
import { afterSalesService } from "../../../services/after-sales.service";

export default function AfterSalesUnsubscribePage() {
  const [status, setStatus] = useState<"loading" | "done" | "error">("loading");
  const [message, setMessage] = useState("Traitement de votre demande…");

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    window.history.replaceState({}, "", window.location.pathname);
    afterSalesService.unsubscribe(token)
      .then(() => {
        setStatus("done");
        setMessage("Vous ne recevrez plus ces rappels par e-mail.");
      })
      .catch(() => {
        setStatus("error");
        setMessage("La demande de désabonnement n’a pas pu être traitée. Réessayez ou contactez votre boutique.");
      });
  }, []);

  return (
    <main className="center-page">
      <section className="opt-card opt-onboarding-card">
        <p className="eyebrow">LUNETTY</p>
        <h1>Désabonnement des rappels</h1>
        <p role={status === "error" ? "alert" : "status"}>{message}</p>
      </section>
    </main>
  );
}
