// Badge dont la couleur vient de la config des listes (fallback si pas de couleur attribuée)
import { textOnColor } from "../../utils/color";

interface Props {
    value: string;
    colors?: Record<string, string>;
    fallback?: string; // couleur de fond si l'élément n'a pas de couleur attribuée
}

export default function ColorBadge({ value, colors, fallback = "var(--surface-2)" }: Props): JSX.Element {
    const c = colors?.[value] ?? null;
    return (
        <span className="badge"
            style={c !== null
                ? { backgroundColor: c, color: textOnColor(c) }
                : { backgroundColor: fallback, color: "white" }}>
            {value}
        </span>
    );
}
