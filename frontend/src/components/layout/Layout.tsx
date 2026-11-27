// Layout - sidebar FIXE (bordure = bouton rétracter) + command palette, canva plein hauteur sans top bar
import { ReactNode, useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { FiChevronsLeft, FiChevronsRight } from "react-icons/fi";
import { useAuth } from "../../context/AppContext";
import { useTranslation } from "../../i18n/I18nContext";
import Sidebar from "./Sidebar";
import CommandPalette from "../ui/CommandPalette";

const SIDEBAR_W = 240;
const SIDEBAR_W_COLLAPSED = 64;
const SIDEBAR_KEY = "entrepot_sidebar";

function CollapseButton({ collapsed, left, onToggle }: { collapsed: boolean; left: number; onToggle: () => void }): JSX.Element {
    const { t } = useTranslation();
    return (
        <button onClick={onToggle} title={collapsed ? t("nav.expand") : t("nav.collapse")}
            aria-label={collapsed ? t("nav.expand") : t("nav.collapse")}
            style={{
                position: "fixed", left: `${left - 5}px`, top: "50%", transform: "translateY(-50%)", zIndex: 400, /* au milieu, décalé à droite de la bordure */
                width: "30px", height: "30px", padding: 0, display: "flex", alignItems: "center", justifyContent: "center",
                background: "var(--surface)", border: "2px solid var(--ink)", boxShadow: "3px 3px 0 var(--ink)",
                cursor: "pointer", color: "var(--text)",
            }}>
            {collapsed ? <FiChevronsRight size={14} /> : <FiChevronsLeft size={14} />}
        </button>
    );
}

export default function Layout({ children }: { children: ReactNode }): JSX.Element {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [collapsed, setCollapsed] = useState<boolean>(() => localStorage.getItem(SIDEBAR_KEY) === "1");

    const toggleSidebar = (): void => {
        setCollapsed((c) => {
            const next = !c;
            localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
            return next;
        });
    };
    const sidebarW = collapsed ? SIDEBAR_W_COLLAPSED : SIDEBAR_W;

    useEffect(() => {
        const onKey = (e: KeyboardEvent): void => {
            if ((e.metaKey || e.ctrlKey) && e.key === "k") {
                e.preventDefault();
                setPaletteOpen((o) => !o);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    const handleLogout = async (): Promise<void> => {
        await logout();
        navigate("/login");
    };

    if (user === null) return <>{children}</>;

    return (
        <div style={{ height: "100vh", overflow: "hidden" }}>
            {/* Sidebar fixe : toujours visible, ne scrolle pas avec le canva (rétractable) */}
            <div style={{
                position: "fixed", left: 0, top: 0, bottom: 0,
                width: `${sidebarW}px`, height: "100vh", zIndex: 300, // au-dessus du canva pour que le volet notif passe par-dessus
                transition: "width var(--dur-old) var(--ease-old)",
            }}>
                <Sidebar user={user} collapsed={collapsed} onLogout={handleLogout} onOpenPalette={() => setPaletteOpen(true)} />
            </div>
            {/* Bouton rétracter chevauchant la bordure droite de la sidebar */}
            <CollapseButton collapsed={collapsed} left={sidebarW} onToggle={toggleSidebar} />
            {/* Canva principal : toute la hauteur, scroll interne uniquement */}
            <div style={{ marginLeft: `${sidebarW}px`, transition: "margin-left var(--dur-old) var(--ease-old)", display: "flex", flexDirection: "column", height: "100vh" }}>
                <main className="fade-up" style={{ flex: "0 1 auto", minHeight: 0, overflowY: "auto", padding: "1.75rem 2rem", width: "100%" }}>
                    {children}
                </main>
            </div>
            <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
        </div>
    );
}
