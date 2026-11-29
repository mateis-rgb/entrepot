// Sidebar néo-brutaliste rétractable : logo+badge notifs, recherche, séparateur, nav, groupe user (Power of 10 R4)
import { NavLink } from "react-router-dom";
import { FiHome, FiFolder, FiPackage, FiCalendar, FiSettings, FiSearch, FiCommand } from "react-icons/fi";
import { IconType } from "react-icons";
import { AuthUser } from "../../types";
import { useTranslation } from "../../i18n/I18nContext";
import { useModules, ModuleId } from "../../context/ModulesContext";
import UserCard from "./UserCard";
import NotificationBell from "../notifications/NotificationBell";

const NAV: { to: string; key: string; icon: IconType; end?: boolean; module?: ModuleId }[] = [
    { to: "/", key: "nav.dashboard", icon: FiHome, end: true },
    { to: "/projects", key: "nav.projects", icon: FiFolder },
    { to: "/stock", key: "nav.stock", icon: FiPackage, module: "stock" },
    { to: "/planning", key: "nav.planning", icon: FiCalendar, module: "gantt" },
    { to: "/settings", key: "nav.settings", icon: FiSettings },
];

interface Props {
    user: AuthUser;
    collapsed: boolean;
    onLogout: () => void;
    onOpenPalette: () => void;
}

function LogoBox({ collapsed }: { collapsed: boolean }): JSX.Element {
    return (
        <div style={{
            display: "flex", alignItems: "center", gap: "0.625rem", width: "100%",
            justifyContent: collapsed ? "center" : "flex-start",
            border: "2px solid var(--ink)", padding: "0 0.75rem",
            height: "46px", boxSizing: "border-box",
            background: "var(--bg)", boxShadow: "4px 4px 0 var(--ink)",
        }}>
            <span className="rec-dot" />
            {!collapsed && (
                <span style={{ fontFamily: "var(--font-title)", fontSize: "1.05rem", textTransform: "uppercase", letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>
                    L’<span style={{ color: "var(--accent)" }}>Entrepôt</span>
                </span>
            )}
        </div>
    );
}

function SearchButton({ collapsed, onOpen }: { collapsed: boolean; onOpen: () => void }): JSX.Element {
    const { t } = useTranslation();
    return (
        <button onClick={onOpen} title={t("common.search")} aria-label={t("common.search")}
            style={{
                display: "flex", alignItems: "center", gap: "0.5rem", width: "100%", boxSizing: "border-box",
                marginTop: "0.75rem", padding: collapsed ? "0.55rem 0" : "0.55rem 0.75rem",
                justifyContent: collapsed ? "center" : "space-between",
                border: "2px solid var(--ink)", background: "var(--bg)", boxShadow: "3px 3px 0 var(--ink)",
                color: "var(--muted)", fontSize: "0.85rem", fontFamily: "inherit", cursor: "pointer",
            }}>
            {collapsed ? <FiSearch /> : (<><span>{t("common.search")}</span><span className="kbd"><FiCommand />K</span></>)}
        </button>
    );
}

export default function Sidebar({ user, collapsed, onLogout, onOpenPalette }: Props): JSX.Element {
    const { t } = useTranslation();
    const { enabled } = useModules();
    const nav = NAV.filter((item) => item.module === undefined || enabled(item.module));
    return (
        <aside style={{
            width: "100%", height: "100%", background: "var(--surface)",
            borderRight: "3px solid var(--ink)", display: "flex", flexDirection: "column",
            padding: collapsed ? "1rem 0.5rem" : "1.25rem 1rem", overflow: "hidden",
            transition: "padding var(--dur-old) var(--ease-old)",
        }}>
            {/* Logo cliquable = volet notifications (badge) */}
            {enabled("notifications") ? (
                <NotificationBell buttonStyle={{ width: "100%" }} dropSide="left">
                    <LogoBox collapsed={collapsed} />
                </NotificationBell>
            ) : (
                <LogoBox collapsed={collapsed} />
            )}
            {/* Recherche juste sous le logo */}
            <SearchButton collapsed={collapsed} onOpen={onOpenPalette} />
            {/* Séparateur entre le bloc haut et les pages */}
            <div style={{ borderTop: "3px solid var(--ink)", margin: "1rem 0" }} />
            <nav style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                {nav.map((item) => (
                    <NavLink key={item.to} to={item.to} end={item.end} title={t(item.key)}
                        className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}
                        style={{
                            display: "flex", alignItems: "center", gap: "0.6rem",
                            justifyContent: collapsed ? "center" : "flex-start",
                            padding: collapsed ? "0.65rem 0" : undefined,
                            minHeight: "42px", boxSizing: "border-box",
                        }}>
                        <item.icon />
                        {!collapsed && t(item.key)}
                    </NavLink>
                ))}
            </nav>
            <UserCard user={user} collapsed={collapsed} onLogout={onLogout} />
        </aside>
    );
}
