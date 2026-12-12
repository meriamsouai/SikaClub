import { ChangePasswordCard } from "../components/ChangePasswordCard";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { useLanguage } from "../context/LanguageContext";

export function AdminAccountPage() {
  const { messages } = useLanguage();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={messages.admin.myAccount}
        description={messages.admin.myAccountDescription}
      />
      <div className="max-w-3xl">
        <ChangePasswordCard defaultOpen />
      </div>
    </div>
  );
}
