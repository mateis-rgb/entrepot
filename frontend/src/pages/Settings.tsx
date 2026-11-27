// Page Réglages avec onglets en routes /settings/:tab (Power of 10 R4)
import { useTranslation } from "../i18n/I18nContext";
import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AppContext";
import { useModules } from "../context/ModulesContext";
import { api } from "../services/api";
import SettingsTabs, { TabId, SETTINGS_TAB_IDS } from "../components/settings/SettingsTabs";
import AppTab from "../components/settings/AppTab";
import AppearanceSection from "../components/settings/AppearanceSection";
import ConfigListsSection, { CONFIG_KEYS, parseColors } from "../components/settings/ConfigListsSection";
import ListEditorModal from "../components/settings/ListEditorModal";
import AccessTab from "../components/settings/AccessTab";
import SecurityTab from "../components/settings/SecurityTab";
import TemplatesTab from "../components/settings/TemplatesTab";
import ModulesTab from "../components/settings/ModulesTab";
import AboutTab from "../components/settings/AboutTab";
import StatusTab from "../components/settings/StatusTab";

export default function Settings(): JSX.Element {
    const { t } = useTranslation();
    const { user } = useAuth();
    const { tab: tabParam } = useParams<{ tab?: string }>();
    const navigate = useNavigate();
    const { enabled } = useModules();
    const tab: TabId = SETTINGS_TAB_IDS.includes(tabParam as TabId) ? (tabParam as TabId) : "appearance";

    useEffect(() => {
        const valid = tabParam !== undefined && SETTINGS_TAB_IDS.includes(tabParam as TabId);
        const isAdmin = user?.role === "ADMIN";
        if (!valid || (tabParam === "templates" && !enabled("templates")) || (tabParam === "status" && !isAdmin)) {
            navigate(`/settings/appearance`, { replace: true });
        }
    }, [tabParam, navigate, enabled, user]);

    return (
        <div>
            <div style={{ marginBottom: "1.5rem" }}>
                <h1 className="page-title">{t("nav.settings")}</h1>
                <p className="page-subtitle">{t("settings.subtitle2")}</p>
            </div>
            <SettingsTabs active={tab} onChange={(t2) => navigate(`/settings/${t2}`)} isAdmin={user?.role === "ADMIN"} />
            <div style={{ maxWidth: "900px" }}>
                {tab === "app" && <AppTab />}
                {tab === "appearance" && <AppearanceSection />}
                {tab === "lists" && <ListsTab />}
                {tab === "templates" && <TemplatesTab />}
                {tab === "modules" && user?.role === "ADMIN" && <ModulesTab />}
                {tab === "access" && user?.role === "ADMIN" && <AccessTab />}
                {tab === "security" && <SecurityTab />}
                {tab === "status" && user?.role === "ADMIN" && <StatusTab />}
                {tab === "about" && <AboutTab />}
            </div>
        </div>
    );
}

function ListsTab(): JSX.Element {
    const { t } = useTranslation();
    const [configs, setConfigs] = useState<Record<string, string[]>>({});
    const [editKey, setEditKey] = useState("");

    useEffect(() => {
        api.get<Record<string, string[]>>("/api/config").then((r) => { if (r.success) setConfigs(r.data); });
    }, []);

    const entry = editKey !== "" ? Object.entries(CONFIG_KEYS).find(([k]) => k === editKey) : undefined;
    return (
        <>
        <ConfigListsSection configs={configs} onEditList={setEditKey} />
        {entry !== undefined && (
            <ListEditorModal
                listKey={entry[0]}
                label={t(entry[1])}
                values={configs[entry[0]] ?? []}
                colorizable={(configs[entry[0] + "__colorizable"]?.[0] ?? "") === "1"}
                colors={parseColors(configs[entry[0] + "__colors"]?.[0])}
                onClose={() => setEditKey("")}
                onSaved={() => {
                    setEditKey("");
                    api.get<Record<string, string[]>>("/api/config").then((r) => { if (r.success) setConfigs(r.data); });
                }}
            />
        )}
        </>
    );
}
