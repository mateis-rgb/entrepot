import { FiX } from "react-icons/fi";
import { createPortal } from "react-dom";
// Modale générique néo-brutaliste (Power of 10 R4)
import { ReactNode } from "react";
import { useTranslation } from "../../i18n/I18nContext";

interface Props {
    title: ReactNode; // peut contenir des contrôles (ex: checkbox colorisable)
    onClose: () => void;
    maxWidth?: string;
    wide?: boolean; // formulaire en 2 colonnes (grands formulaires)
    actions?: ReactNode; // boutons supplémentaires à côté de la fermeture (ex: plein écran)
    fullscreen?: boolean; // modale plein écran
    children: ReactNode;
}

export default function Modal({ title, onClose, maxWidth, wide = false, actions, fullscreen = false, children }: Props): JSX.Element {
    const { t } = useTranslation();
    // Portal sur body : un ancestor transformé (animation du main) rendrait le fixed relatif au canva
    return createPortal(
        <div className={fullscreen ? "modal-backdrop fs" : "modal-backdrop"} onClick={onClose}>
            <div className={"modal" + (wide ? " modal-wide" : "") + (fullscreen ? " modal-fs" : "")} style={wide || fullscreen ? undefined : { maxWidth: maxWidth ?? "560px" }} onClick={(e) => e.stopPropagation()}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", gap: "1rem" }}>
                    <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, textTransform: "uppercase" }}>{title}</h3>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                        {actions}
                        <button className="btn-ghost" onClick={onClose} aria-label={t("common.close")}><FiX /></button>
                    </div>
                </div>
                {children}
            </div>
        </div>,
        document.body
    );
}
