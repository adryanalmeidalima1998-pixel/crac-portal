"use client";

import { useRef, useState } from "react";
import { ActionForm, SubmitButton } from "@/scouting/ds/form";
import { uploadTenantScouting } from "../import-actions";
import { SEASON_PATTERN, TENANT_XLSX_MAX } from "../import-fields";

type Competition = { id: string; name: string; country: string; kind: string };

export function ImportScoutingForm({ youth, leagues, leagueId, year }: {
  youth: boolean;
  leagues: Competition[];
  leagueId: string;
  year: number;
}) {
  const [mode, setMode] = useState("append");
  const [fileError, setFileError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <ActionForm action={uploadTenantScouting}>
      <input type="hidden" name="type" value={youth ? "youth" : "league"} />
      <div className="form-row">
        {youth ? (
          <>
            <label>Região<input name="region" required defaultValue="América do Sul" maxLength={60} /></label>
            <label>País ou abrangência<input name="country" required defaultValue="Vários países" maxLength={60} /></label>
          </>
        ) : (
          <label>Competição
            <select name="leagueId" required defaultValue={leagueId}>
              <option value="" disabled>Escolha</option>
              {leagues.map((l) => <option key={l.id} value={l.id}>{l.name} · {l.country}{l.kind === "base" ? " · Base" : ""}</option>)}
            </select>
          </label>
        )}
        <label>Temporada<input name="season" required defaultValue={String(year)} pattern={SEASON_PATTERN} /></label>
      </div>
      <label>Planilha do Wyscout (.xlsx)
        <input
          ref={fileInput}
          name="file"
          type="file"
          required
          accept=".xlsx"
          onChange={() => {
            const input = fileInput.current;
            if (!input) return;
            const oversized = (input.files?.[0]?.size ?? 0) > TENANT_XLSX_MAX;
            if (oversized) input.value = "";
            setFileError(oversized ? "Até 4 MB por envio. Divida a planilha e use Somar à base." : "");
          }}
        />
      </label>
      {fileError && <p className="alert alert-error" role="alert">{fileError}</p>}
      <label>Atualização
        <select name="mode" value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="append">Somar à base</option>
          <option value="replace">Substituir a base da temporada</option>
        </select>
      </label>
      {mode === "replace" && (
        <label style={{ flexDirection: "row", alignItems: "center" }}>
          <input type="checkbox" name="confirmReplace" value="yes" required />
          Confirmo a substituição dos atletas das competições deste arquivo na temporada informada.
        </label>
      )}
      <p className="small muted" style={{ margin: 0 }}>
        Colunas obrigatórias: Jogador, Equipa, Posição, Partidas jogadas e Minutos jogados. Inclua Idade quando disponível.
      </p>
      <div><SubmitButton>{youth ? "Importar jovens" : "Importar competição"}</SubmitButton></div>
    </ActionForm>
  );
}
