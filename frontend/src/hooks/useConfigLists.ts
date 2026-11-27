// Hook : listes modifiables (GET /api/config) avec cache module-level (une seule requête)
import { useEffect, useState } from "react";
import { api } from "../services/api";

let cache: Record<string, string[]> | null = null;
let pending: Promise<void> | null = null;

function loadCache(): Promise<void> {
    if (pending === null) {
        pending = api.get<Record<string, string[]>>("/api/config").then((r) => {
            if (r.success) cache = r.data;
        });
    }
    return pending;
}

// Invalide le cache (appelé après modification d'une liste dans settings/listes)
export function refreshConfigLists(): void {
    cache = null;
    pending = null;
}

// Couleurs attribuées aux éléments d'une liste (stockées dans la config "<key>__colors")
export function listColors(configs: Record<string, string[]>, key: string): Record<string, string> {
    const raw = configs[key + "__colors"]?.[0];
    if (!raw) return {};
    try {
        const v: unknown = JSON.parse(raw);
        return typeof v === "object" && v !== null ? (v as Record<string, string>) : {};
    } catch {
        return {};
    }
}

export function useConfigLists(): Record<string, string[]> {
    const [configs, setConfigs] = useState<Record<string, string[]>>(cache ?? {});
    useEffect(() => {
        if (cache !== null) { setConfigs(cache); return; }
        void loadCache().then(() => {
            if (cache !== null) setConfigs(cache);
        });
    }, []);
    return configs;
}
