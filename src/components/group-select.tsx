"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { assignAccountGroup } from "@/app/actions/group-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

const NONE = "__none__";

interface GroupOption {
  id: string;
  name: string;
}

export function GroupSelect({
  accountId,
  groups,
  currentGroupId,
}: {
  accountId: string;
  groups: GroupOption[];
  currentGroupId: string | null;
}) {
  const router = useRouter();
  const { showToast } = useUI();
  const [saving, setSaving] = useState(false);
  // El selector muestra el grupo que llega del servidor: sigue deshabilitado
  // hasta que la página refrescada lo trae, para no elegir sobre uno viejo.
  const [refreshing, startRefresh] = useTransition();

  const assign = async (value: string) => {
    setSaving(true);
    // runAction: sin red el selector se reactiva y se ve el error (antes se
    // quedaba deshabilitado hasta recargar).
    const result = await runAction(() =>
      assignAccountGroup({
        accountId,
        groupId: value === NONE ? null : value,
      })
    );
    if (result.success) {
      showToast("Grupo actualizado");
      startRefresh(() => router.refresh());
    } else {
      showToast(result.error);
    }
    setSaving(false);
  };

  return (
    <Select
      value={currentGroupId ?? NONE}
      onValueChange={(value) => void assign(value)}
      disabled={saving || refreshing}
    >
      {/* min-w-0 + truncate: un nombre de grupo largo no desborda la fila
          estrecha de los ajustes de la cuenta. El alto es el del primitivo
          (44 px en táctil, 36 px con ratón), como cualquier otro campo. */}
      <SelectTrigger variant="form" aria-label="Grupo" className="min-w-0">
        <span className="truncate">
          <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>Sin grupo</SelectItem>
        {groups.map((group) => (
          <SelectItem key={group.id} value={group.id}>
            {group.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
