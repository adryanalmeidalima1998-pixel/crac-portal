"use client";
import { Printer } from "lucide-react";
export function ImprimirConsulta(){return <button type="button" className="btn btn-sm" onClick={()=>window.print()}><Printer size={16}/> Imprimir / salvar PDF</button>;}
