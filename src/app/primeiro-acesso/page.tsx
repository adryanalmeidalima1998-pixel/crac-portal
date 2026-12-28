import { Cadastro } from "./cadastro";
export const metadata={title:"Primeiro acesso",referrer:"no-referrer" as const};
export default function PrimeiroAcesso(){
  return <main className="entrada"><section><div>
    <img src="/brand/crac-escudo-256.png" className="marca-acesso" alt="CRAC"/>
    <h1>Primeiro acesso</h1>
    <Cadastro/>
  </div></section></main>;
}
