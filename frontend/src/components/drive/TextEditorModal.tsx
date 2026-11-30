// Éditeur de texte du drive (markdown / script / texte) - split view édition + aperçu, sauvegarde PUT (Power of 10 R4)
import { useEffect, useState } from "react";
import { useTranslation } from "../../i18n/I18nContext";
import { Attachment } from "../../types";
import { editorModeFor, EditorMode } from "../../utils/textFiles";
import { useTextContent } from "../../hooks/useTextContent";
import { useFileLock } from "../../hooks/useFileLock";
import { useEditorInsert } from "../../hooks/useEditorInsert";
import { useDebounce } from "../../hooks/useDebounce";
import Modal from "../ui/Modal";
import EditorMenuBar from "./EditorMenuBar";
import ScriptPreview from "./ScriptPreview";
import MarkdownPreview from "./MarkdownPreview";
import { FiSave, FiEye, FiMaximize2, FiMinimize2 } from "react-icons/fi";

interface Props {
    attachment: Attachment;
    canEdit: boolean;
    onClose: () => void;
    onSaved: () => void;
}

function PreviewPane(p: { mode: EditorMode; src: string }): JSX.Element {
    const { t } = useTranslation();
    if (p.mode === "script") return <ScriptPreview src={p.src} />;
    if (p.mode === "markdown") return <MarkdownPreview src={p.src} />;
    return (
        <pre style={{ margin: 0, padding: "1rem 1.25rem", overflowY: "auto", height: "100%", boxSizing: "border-box", fontFamily: "var(--font-mono)", fontSize: "0.85rem", whiteSpace: "pre-wrap" }}>
            {p.src || t("editor.emptyDoc")}
        </pre>
    );
}

function EditorFooter(p: {
    tc: ReturnType<typeof useTextContent>; canEdit: boolean; onSave: () => void;
    draft: string; dirty: boolean;
}): JSX.Element {
    const { t } = useTranslation();
    const { tc, canEdit, onSave, draft, dirty } = p;
    return (
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginTop: "0.75rem" }}>
            {tc.error !== null && <span style={{ color: "var(--danger)", fontSize: "0.8rem" }}>{tc.error}</span>}
            {!canEdit && <span className="badge" style={{ background: "var(--muted)", color: "#fff" }}>{t("editor.readOnly")}</span>}
            {dirty && canEdit && <span className="mono" style={{ fontSize: "0.72rem", color: "var(--accent)" }}>{t("editor.dirty")}</span>}
            <span className="mono" style={{ marginLeft: "auto", fontSize: "0.72rem", color: "var(--muted)" }}>
                {draft.length} {t("editor.chars")}
            </span>
            {canEdit && (
                <button className="btn" onClick={onSave} disabled={tc.saving || !dirty || tc.loading}>
                    <FiSave /> {tc.saving ? "..." : t("editor.save")}
                </button>
            )}
        </div>
    );
}

function EditorArea(p: {
    fs: boolean; canEdit: boolean; loading: boolean; draft: string; previewSrc: string; mode: EditorMode;
    ed: ReturnType<typeof useEditorInsert>; tc: ReturnType<typeof useTextContent>; dirty: boolean; save: () => void; setDraft: (v: string) => void;
}): JSX.Element {
    const { t } = useTranslation();
    const { fs, canEdit, draft, previewSrc, mode, ed, tc, dirty, save, setDraft } = p;
    return (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", border: "2px solid var(--ink)", marginTop: "1rem", ...(fs ? { flex: 1 as const, minHeight: 0 } : { height: "55vh" }) }}>
                <textarea
                    ref={(el) => { ed.areaRef.current = el; }}
                    className="input"
                    readOnly={!canEdit || tc.loading}
                    value={tc.loading ? t("editor.loading") : draft}
                    onChange={(e) => { tc.history.noteChange(draft); setDraft(e.target.value); tc.setContent(e.target.value); }}
                    onKeyDown={(e) => ed.onKeyDown(e, { canEdit, mode, dirty, saving: tc.saving, save, history: tc.history })}
                    spellCheck={false}
                    style={{
                        border: "none", borderRadius: 0, boxShadow: "none", resize: "none",
                        fontFamily: "var(--font-mono)", fontSize: "0.85rem", lineHeight: 1.6,
                        height: "100%", borderRight: "2px solid var(--ink)", background: "var(--bg)",
                    }}
                />
                <div style={{ overflow: "hidden", background: "var(--surface)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", padding: "0.3rem 0.6rem", borderBottom: "1px solid var(--ink)", fontSize: "0.7rem", fontWeight: 700, textTransform: "uppercase", color: "var(--muted)" }}>
                        <FiEye size={12} /> {t("editor.preview")}
                    </div>
                    <div style={{ height: "calc(100% - 28px)" }}>
                        <PreviewPane mode={mode} src={previewSrc} />
                    </div>
                </div>
            </div>

    );
}

export default function TextEditorModal({ attachment, canEdit, onClose, onSaved }: Props): JSX.Element {
    const { t } = useTranslation();
    const [fs, setFs] = useState(false); // plein écran
    const tc = useTextContent(attachment.id);
    const lock = useFileLock(attachment.id, canEdit);
    const effectiveCanEdit = canEdit && !lock.isLockedByOther; // verrou d'édition d'un autre utilisateur -> lecture seule
    const mode = editorModeFor(attachment.fileName);
    // Brouillon local : l'aperçu suit exactement ce qui est tapé, indépendamment du chargement/sauvegarde
    const [draft, setDraft] = useState("");
    useEffect(() => { if (!tc.loading) setDraft(tc.content); }, [tc.loading, tc.content]);
    const previewSrc = useDebounce(draft, 120);
    const dirty = draft !== tc.original; // vrai "modifié" = écart au dernier contenu chargé/sauvegardé
    const ed = useEditorInsert(draft, (v) => { tc.history.noteChange(draft); setDraft(v); tc.setContent(v); });
    const save = (): void => { void tc.save().then((ok) => { if (ok) onSaved(); }); };

    return (
        <Modal title={`${t("editor.title")} — ${attachment.fileName}`} onClose={onClose} maxWidth="1100px" fullscreen={fs}
            actions={(
                <button className="btn-ghost" onClick={() => setFs(!fs)} title={t(fs ? "editor.menuExitFullscreen" : "editor.menuFullscreen")}>
                    {fs ? <FiMinimize2 /> : <FiMaximize2 />}
                </button>
            )}>
            {lock.isLockedByOther && (
                <div className="badge" style={{ background: "var(--danger)", color: "#fff", marginBottom: "0.5rem", alignSelf: "flex-start" }}>
                    {t("editor.lockedBy").replace("{name}", lock.lockedByName ?? "?")}
                </div>
            )}
            <EditorMenuBar mode={mode} disabled={!effectiveCanEdit || tc.loading}
                canUndo={tc.history.canUndo} canRedo={tc.history.canRedo}
                onInsert={ed.insert} onTab={() => ed.tab(false)} onUndo={tc.history.undo} onRedo={tc.history.redo}
                onSave={save} onClose={onClose} />
            <EditorArea fs={fs} canEdit={effectiveCanEdit} loading={tc.loading} draft={draft} previewSrc={previewSrc} mode={mode} ed={ed} tc={tc} dirty={dirty} save={save} setDraft={setDraft} />
            <EditorFooter tc={tc} canEdit={effectiveCanEdit} onSave={save} draft={draft} dirty={dirty} />
        </Modal>
    );
}
