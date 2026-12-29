"use client";

import { useState } from "react";
import { FileText, ImageIcon, Paperclip, X } from "lucide-react";
import { Field, FormError } from "@/components/form-field";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Segmented } from "@/components/ui/segmented";
import { compressImage } from "@/lib/compress-image";
import {
  fmtFileSize,
  isReceiptFileType,
  MAX_FILE_BYTES,
} from "@/lib/receipt-file";
import type { ReceiptOption } from "@/lib/receipts-core";

/** Comprobante elegido en un formulario: uno nuevo o uno ya guardado. */
export interface ReceiptDraft {
  mode: "new" | "saved";
  file: File | null;
  reference: string;
  savedId: string;
  /** Una foto se está reduciendo: todavía no se puede enviar. */
  preparing: boolean;
}

const EMPTY: ReceiptDraft = {
  mode: "new",
  file: null,
  reference: "",
  savedId: "",
  preparing: false,
};

export function useReceiptDraft() {
  const [draft, setDraft] = useState(EMPTY);
  const ready =
    draft.mode === "saved"
      ? draft.savedId !== ""
      : !draft.preparing &&
        (draft.file !== null || draft.reference.trim() !== "");
  return { draft, setDraft, ready };
}

/** FormData de las actions que admiten archivo (`data` en JSON + `file`). */
export function receiptFormData(data: object, file: File | null): FormData {
  const form = new FormData();
  form.set("data", JSON.stringify(data));
  if (file) form.set("file", file);
  return form;
}

/**
 * Archivo y referencia de un comprobante nuevo, o selector de uno guardado
 * (si `saved` trae alguno). La foto se reduce en el navegador al elegirla.
 */
export function ReceiptFields({
  draft,
  onChange,
  filesEnabled,
  saved = [],
}: {
  draft: ReceiptDraft;
  onChange: React.Dispatch<React.SetStateAction<ReceiptDraft>>;
  filesEnabled: boolean;
  saved?: ReceiptOption[];
}) {
  const [fileError, setFileError] = useState<string | null>(null);
  const patch = (next: Partial<ReceiptDraft>) =>
    onChange((current) => ({ ...current, ...next }));

  const pickFile = async (picked: File) => {
    setFileError(null);
    patch({ file: null, preparing: true });
    let file: File | null = null;
    try {
      file = await compressImage(picked);
      if (!isReceiptFileType(file.type)) {
        file = null;
        setFileError("Formato no admitido: usa una foto o un PDF.");
      } else if (file.size > MAX_FILE_BYTES) {
        file = null;
        setFileError("El archivo pesa demasiado (máximo 4 MB).");
      }
    } catch {
      setFileError("No se pudo leer la foto; prueba con otra o con un PDF.");
    }
    patch({ file, preparing: false });
  };

  const FileIcon =
    draft.file?.type === "application/pdf" ? FileText : ImageIcon;

  return (
    <>
      {saved.length > 0 && (
        <Segmented
          ariaLabel="Qué comprobante"
          layout="fill"
          options={[
            { value: "new", label: "Nuevo" },
            { value: "saved", label: "Ya guardado" },
          ]}
          value={draft.mode}
          onValueChange={(mode) => patch({ mode })}
        />
      )}

      {draft.mode === "saved" ? (
        <Field label="Comprobante">
          <Select
            value={draft.savedId}
            onValueChange={(savedId) => patch({ savedId })}
          >
            <SelectTrigger variant="form" className="w-full">
              <SelectValue placeholder="Elige uno" />
            </SelectTrigger>
            <SelectContent>
              {saved.map((receipt) => (
                <SelectItem key={receipt.id} value={receipt.id}>
                  {receipt.title} · {receipt.subtitle}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : (
        <>
          {filesEnabled ? (
            <div className="flex flex-col gap-1.5">
              {draft.file ? (
                <div className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2">
                  <FileIcon className="size-[18px] flex-none text-brand-ink" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-heading">
                      {draft.file.name}
                    </div>
                    <div className="text-xs text-muted">
                      {fmtFileSize(draft.file.size)}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Quitar el archivo"
                    onClick={() => patch({ file: null })}
                  >
                    <X />
                  </Button>
                </div>
              ) : (
                // El <input> va oculto dentro de su <label>, que hace de
                // botón: en el móvil ofrece cámara, galería o archivos.
                <label
                  className={buttonVariants({
                    variant: "outline",
                    className:
                      "w-full cursor-pointer focus-within:ring-2 focus-within:ring-ring",
                  })}
                >
                  <Paperclip className="size-4" />
                  {draft.preparing ? "Preparando…" : "Elegir foto o PDF"}
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="sr-only"
                    disabled={draft.preparing}
                    onChange={(e) => {
                      const picked = e.target.files?.[0];
                      e.target.value = "";
                      if (picked) void pickFile(picked);
                    }}
                  />
                </label>
              )}
              <FormError>{fileError}</FormError>
            </div>
          ) : (
            <p className="text-sm text-muted">
              Por ahora solo puedes guardar el número de referencia.
            </p>
          )}
          <Field
            label="Número de referencia"
            hint={
              filesEnabled
                ? "Basta con el archivo o con la referencia; puedes poner los dos."
                : undefined
            }
          >
            <Input
              value={draft.reference}
              onChange={(e) => patch({ reference: e.target.value })}
              maxLength={80}
              placeholder="Ej. número de transferencia"
              autoComplete="off"
            />
          </Field>
        </>
      )}
    </>
  );
}
