"use client";
import { useActionState, useState, type ReactNode } from "react";
import { executar } from "@/server/actions/dossie";

export function Acao({
  op,
  id = "",
  botao,
  children,
}: {
  op: string;
  id?: string;
  botao: string;
  children: ReactNode;
}) {
  const [r, acao, ocupado] = useActionState(executar, null);
  return (
    <form action={acao} className="stack">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="op" value={op} />
      {children}
      <div className="toolbar">
        <button disabled={ocupado} className="btn btn-sm">
          {ocupado ? "Processando…" : botao}
        </button>
        {r?.erro ? (
          <span role="alert" className="alert alert-error">
            {r.erro}
          </span>
        ) : r?.ok ? (
          <span role="status">{r.ok}</span>
        ) : null}
      </div>
    </form>
  );
}
export function Arquivo({ id, uso }: { id: string; uso?: string }) {
  return (
    <Acao op="anexar" id={id} botao="Guardar arquivo">
      <div className="form-row">
        {uso ? (
          <input type="hidden" name="uso" value={uso} />
        ) : (
          <label>
            Tipo de anexo
            <select name="uso">
              <option value="original">Original fiscal</option>
              <option value="guia">Guia emitida</option>
              <option value="comprovante">Comprovante da baixa</option>
              <option value="regularidade">Regularidade</option>
              <option value="copia">Cópia digitalizada</option>
            </select>
          </label>
        )}
        <label>
          {uso ? "Proposta ou e-mail .eml" : "PDF, XML, JPEG ou PNG"} · até 3
          MiB
          <input
            type="file"
            name="arquivo"
            required
            accept={
              uso
                ? "application/pdf,application/xml,image/jpeg,image/png,message/rfc822,.eml"
                : "application/pdf,application/xml,text/xml,image/jpeg,image/png"
            }
          />
        </label>
        {!uso && (
          <label className="check56">
            <input name="ocr" type="checkbox" /> Solicitar OCR local
          </label>
        )}
      </div>
    </Acao>
  );
}
export function Digitalizar({ id }: { id: string }) {
  const [paginas, set] = useState<File[]>([]),
    [msg, avisar] = useState(""),
    [busy, espera] = useState(false);
  async function salvar() {
    espera(true);
    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF();
      for (const [i, f] of paginas.entries()) {
        avisar("Guardando página " + (i + 1));
        const form = new FormData();
        for (const [k, v] of Object.entries({
          op: "anexar",
          id,
          uso: "original",
        }))
          form.set(k, v);
        form.set("arquivo", f);
        const r = await executar(null, form);
        if (r.erro) throw Error(r.erro);
        const img = await createImageBitmap(f, {
          imageOrientation: "from-image",
        });
        const canvas = document.createElement("canvas"),
          escala = Math.min(1, 1600 / Math.max(img.width, img.height));
        canvas.width = img.width * escala;
        canvas.height = img.height * escala;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        img.close();
        if (i) pdf.addPage();
        const s = Math.min(190 / canvas.width, 262 / canvas.height);
        pdf.text("Cópia de imagem · página " + (i + 1), 10, 12);
        pdf.addImage(
          canvas.toDataURL("image/jpeg", 0.72),
          "JPEG",
          10,
          18,
          canvas.width * s,
          canvas.height * s,
        );
      }
      const fd = new FormData();
      fd.set("op", "anexar");
      fd.set("id", id);
      fd.set("uso", "copia");
      fd.set("arquivo", pdf.output("blob"), "copia.pdf");
      const r = await executar(null, fd);
      if (r.erro) throw Error(r.erro);
      set([]);
      avisar("Cópia arquivada com os originais.");
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao digitalizar.");
    } finally {
      espera(false);
    }
  }
  function incluir(files: FileList | null) {
    if (files) set((a) => [...a, ...Array.from(files)].slice(0, 10));
  }
  return (
    <details>
      <summary>Digitalizar pelo celular</summary>
      <p>
        A foto e o PDF de cópia não comprovam validade eletrônica. Os arquivos
        são enviados um a um.
      </p>
      <div className="form-row">
        <label>
          Fotografar
          <input
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            onChange={(e) => incluir(e.target.files)}
          />
        </label>
        <label>
          Galeria · até 10 páginas
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png"
            onChange={(e) => incluir(e.target.files)}
          />
        </label>
      </div>
      {paginas.map((f, i) => (
        <div key={i}>
          {i + 1}. {f.name}{" "}
          <button
            disabled={busy}
            className="btn btn-ghost btn-sm"
            onClick={() => set(paginas.filter((_, j) => i !== j))}
          >
            Remover
          </button>
        </div>
      ))}
      <button
        disabled={busy || !paginas.length}
        className="btn"
        onClick={salvar}
      >
        Guardar e criar cópia
      </button>
      <span role="status">{msg}</span>
    </details>
  );
}
type Opcao = { id: string; nome: string };
export function Tributos({
  orgaos,
  guias,
}: {
  orgaos: Opcao[];
  guias: Opcao[];
}) {
  const [n, set] = useState(1);
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <fieldset className="grupo56" key={i}>
          <legend>Avaliação {i + 1}</legend>
          <div className="form-row">
            <label>
              Tributo
              <select name="tributo" required defaultValue="">
                <option value="">Escolha</option>
                {["ISS", "INSS", "IRRF", "Contribuições", "Outro"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Resultado
              <select name="situacao" defaultValue="pendente">
                <option value="pendente">Pendente</option>
                <option value="retido">Retido</option>
                <option value="nao_retido">Não retido</option>
              </select>
            </label>
            <label>
              Obrigação
              <select name="cargo">
                <option value="outro">Sem dedução do tomador</option>
                <option value="tomador">Do tomador</option>
              </select>
            </label>
          </div>
          <div className="form-row">
            {["Base", "Aliquota", "Valor"].map((x) => (
              <label key={x}>
                {x === "Aliquota" ? "Alíquota (%)" : x + " (R$)"}
                <input
                  name={x.toLowerCase()}
                  type="number"
                  step={x === "Aliquota" ? "0.0001" : "0.01"}
                  min="0"
                  required
                />
              </label>
            ))}
          </div>
          <div className="form-row">
            <label>
              Fundamento / fonte
              <input name="fundamento" required minLength={5} />
            </label>
            <label>
              Vigência inicial
              <input name="inicio" type="date" required />
            </label>
            <label>
              Final
              <input name="fim" type="date" required />
            </label>
          </div>
          <div className="form-row">
            <label>
              Órgão arrecadador
              <select name="orgao">
                <option value="">Sem guia</option>
                {orgaos.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Guia arquivada
              <select name="guia">
                <option value="">Selecione</option>
                {guias.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Vencimento da guia
              <input name="vencimento" type="date" />
            </label>
          </div>
        </fieldset>
      ))}
      <div className="toolbar">
        <button
          type="button"
          className="btn btn-ghost"
          disabled={n >= 20}
          onClick={() => set(n + 1)}
        >
          Adicionar tributo
        </button>
        {n > 1 && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => set(n - 1)}
          >
            Remover último
          </button>
        )}
      </div>
    </>
  );
}
