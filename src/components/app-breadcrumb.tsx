"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

// Etiquetas de segmentos estáticos conocidos (ruta completa → label). Una
// clave de un solo segmento («/editar») vale además como sufijo de cualquier
// ruta: así /movimientos/[id]/editar se lee «Editar». Los formularios cortos
// son drawers, no rutas: aquí no hay «/x/nueva».
const STATIC_LABELS: Record<string, string> = {
  "/cuentas": "Cuentas",
  "/cuentas/archivadas": "Archivadas",
  "/movimientos": "Movimientos",
  "/deudas": "Deudas",
  "/mensualidades": "Mensualidades",
  "/facturas": "Facturas",
  "/comprobantes": "Comprobantes",
  "/contactos": "Contactos",
  "/conteo": "Conteo de efectivo",
  "/calculadora": "Calculadora de efectivo",
  "/tasas": "Tasas de cambio",
  "/categorias": "Categorías",
  "/monedas": "Monedas",
  "/registrar": "Registrar",
  "/perfil": "Mi perfil",
  "/mas": "Más",
  "/editar": "Editar",
};

// Nombre del detalle ([id]) de cada sección, por su primer segmento. El
// breadcrumb no conoce el nombre real (cuenta, contacto…): dice QUÉ es, y el
// <h1> de la página dice cuál. Antes solo tres secciones tenían nombre y el
// resto caía en un «Detalle» genérico.
const DETAIL_LABELS: Record<string, string> = {
  cuentas: "Cuenta",
  movimientos: "Movimiento",
  deudas: "Deuda",
  mensualidades: "Mensualidad",
  facturas: "Factura",
  comprobantes: "Comprobante",
  contactos: "Contacto",
  conteo: "Arqueo",
  monedas: "Moneda",
};

export interface Crumb {
  href: string;
  label: string;
}

const upper = (segment: string) => decodeURIComponent(segment).toUpperCase();

/**
 * Migas de una ruta: siempre empiezan en «Inicio» y añaden una por segmento.
 * Pura (sin hooks) para poder testearla sin montar el componente.
 */
export function buildCrumbs(pathname: string): Crumb[] {
  const crumbs: Crumb[] = [{ href: "/", label: "Inicio" }];
  if (pathname === "/") return crumbs;

  const segments = pathname.split("/").filter(Boolean);
  let path = "";
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    path += `/${segment}`;
    // La etiqueta estática gana: /cuentas/archivadas es «Archivadas», no el
    // detalle de una cuenta.
    let label = STATIC_LABELS[path] ?? STATIC_LABELS[`/${segment}`];
    if (!label) {
      // Segmento dinámico. /tasas/[from]/[to] es el único detalle de dos
      // niveles: sus códigos se funden en una sola miga con el par.
      if (segments[0] === "tasas" && i === 2) {
        crumbs.pop(); // quita la miga del [from], que no tiene página propia
        label = `${upper(segments[1])} → ${upper(segment)}`;
      } else if (segments[0] === "tasas" && i === 1) {
        label = upper(segment);
      } else {
        label = (i === 1 && DETAIL_LABELS[segments[0]]) || "Detalle";
      }
    }
    crumbs.push({ href: path, label });
  }
  return crumbs;
}

// Breadcrumb del header de escritorio: se deriva de la ruta actual.
// Los ids dinámicos se muestran con el nombre de lo que son (Cuenta, Deuda…).
export function AppBreadcrumb() {
  const pathname = usePathname();
  const crumbs = buildCrumbs(pathname);
  const last = crumbs.length - 1;

  return (
    <Breadcrumb>
      <BreadcrumbList className="flex-nowrap gap-1.5 text-sm sm:gap-1.5">
        {crumbs.map((crumb, i) => (
          <Fragment key={crumb.href}>
            {i > 0 && <BreadcrumbSeparator />}
            <BreadcrumbItem className="whitespace-nowrap">
              {i === last ? (
                <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
              ) : (
                <BreadcrumbLink asChild>
                  <Link href={crumb.href}>{crumb.label}</Link>
                </BreadcrumbLink>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
