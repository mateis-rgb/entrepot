import { FiBell } from "react-icons/fi";
// Cloche de notifications (Power of 10 R4)
import { ReactNode, useState, useRef, useEffect, CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useNotifications } from "../../context/NotificationContext";
import NotifDropdown from "./NotifDropdown";

interface Props {
    children?: ReactNode; // contenu custom du bouton (ex: logo) — sinon cloche FiBell
    buttonStyle?: React.CSSProperties; // style du bouton quand children est fourni
    dropSide?: "left" | "right"; // côté d'ouverture du volet (sidebar = "left" pour ouvrir à droite)
}

export default function NotificationBell({ children, buttonStyle, dropSide = "right" }: Props): JSX.Element {
    const { unreadCount } = useNotifications();
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState<CSSProperties>({});
    const ref = useRef<HTMLDivElement>(null);
    const btnRef = useRef<HTMLButtonElement>(null);
    const { notifications, markRead, markAllRead, removeNotif, clearAll } = useNotifications();

    useEffect(() => {
        const onClick = (e: MouseEvent): void => {
            const t2 = e.target as Element | null;
            if (t2 !== null && t2.closest("[data-notif-dropdown]") !== null) return; // clic dans le volet (portal)
            if (ref.current !== null && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener("mousedown", onClick);
        return () => document.removeEventListener("mousedown", onClick);
    }, []);

    const toggle = (): void => {
        const el = btnRef.current;
        if (el !== null) {
            const r = el.getBoundingClientRect();
            setPos(dropSide === "left"
                ? { left: `${r.right + 10}px`, top: `${r.top}px` }
                : { right: `${window.innerWidth - r.right}px`, top: `${r.bottom + 8}px` });
        }
        setOpen(!open);
    };

    const goTo = (link: string | null, id: string): void => {
        markRead(id);
        setOpen(false);
        if (link !== null) navigate(link);
    };

    return (
        <div ref={ref} style={{ position: "relative" }}>
            <button ref={btnRef} className={children === undefined ? "btn-ghost" : undefined} onClick={toggle} aria-label="Notifications"
                style={children === undefined ? {
                    position: "relative", width: "40px", height: "40px", padding: 0,
                    boxSizing: "border-box", display: "inline-flex", alignItems: "center", justifyContent: "center",
                } : { position: "relative", padding: 0, border: "none", background: "transparent", cursor: "pointer", ...buttonStyle }}>
                {children ?? <FiBell style={{ width: "18px", height: "18px" }} />}
                {unreadCount > 0 && (
                    <span className="mono" style={{
                        position: "absolute", top: "-8px", right: "-8px",
                        background: "var(--danger)", color: "#fff", border: "2px solid var(--ink)",
                        fontSize: "0.65rem", fontWeight: 700, padding: "1px 6px",
                    }}>
                        {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                )}
            </button>
            {open && createPortal(
                <NotifDropdown notifications={notifications} unreadCount={unreadCount} onMarkAll={markAllRead}
                    onClearAll={() => void clearAll()} onDismiss={(id) => void removeNotif(id)} onGo={goTo} posStyle={pos} />,
                document.body
            )}
        </div>
    );
}
