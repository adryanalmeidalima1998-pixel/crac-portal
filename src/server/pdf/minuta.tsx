import { Text, View } from "@react-pdf/renderer";
import { C, Documento, Pagina } from "./kit";
import type { Bloco } from "../juridico/documentos";

/** PDF da minuta com o mesmo texto do Word gerado (extraído do próprio .docx). */
export function MinutaPdf({ numero, versao, situacao, blocos, gerado, demonstracao }: {
  numero: string; versao: number; situacao: string; blocos: Bloco[]; gerado: string; demonstracao: boolean;
}) {
  return (
    <Documento titulo={`${numero} versão ${versao}`}>
      <Pagina relatorio="Contrato" periodo={`${numero} · versão ${versao}`} gerado={gerado} selo={situacao}>
        {blocos.map((b, i) => (
          <View key={i} wrap={!b.titulo} style={b.destaque ? { backgroundColor: "#fdecea", borderTopWidth: 0.8, borderBottomWidth: 0.8, borderColor: C.vermelho, padding: 6, marginBottom: 10 } : undefined}>
            <Text style={{
              fontSize: b.titulo ? 9.5 : 9, fontWeight: b.titulo || b.destaque ? 700 : 400, color: b.destaque ? C.vermelho : C.tinta,
              textAlign: b.centro || b.destaque ? "center" : "justify", marginTop: b.titulo ? 10 : 0, marginBottom: 5, lineHeight: 1.4,
            }}>{b.texto}</Text>
          </View>
        ))}
        {demonstracao && <Text style={{ fontSize: 7, color: C.cinza, marginTop: 8 }}>Gerado com o modelo de demonstração do portal. Substitua pelo modelo aprovado do jurídico em Jurídico &gt; Modelos.</Text>}
      </Pagina>
    </Documento>
  );
}
