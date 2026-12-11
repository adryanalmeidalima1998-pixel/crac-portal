"use client";
import { useState } from "react";
export function LinkEscalacao({
  token,
  contato,
}: {
  token: string;
  contato: string;
}) {
  const [msg, setMsg] = useState("");
  const path = "/escalacao/" + token;
  return (
    <li>
      {contato} · <a href={path}>Ver escalação</a>{" "}
      <button
        className="btn btn-ghost"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(
              new URL(path, location.origin).href,
            );
            setMsg("Copiado");
          } catch {
            setMsg("Copie o endereço em Ver escalação.");
          }
        }}
      >
        Copiar link
      </button>{" "}
      <button
        className="btn btn-ghost"
        onClick={() =>
          window.open(
            "https://wa.me/?text=" +
              encodeURIComponent(
                "Escalação oficial do CRAC " +
                  new URL(path, location.origin).href,
              ),
            "_blank",
            "noopener,noreferrer",
          )
        }
      >
        Compartilhar no WhatsApp
      </button>{" "}
      <span role="status">{msg}</span>
    </li>
  );
}
