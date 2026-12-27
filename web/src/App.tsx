import { Route, Routes } from "react-router"
import { ForgotPasswordPage } from "./features/auth/ForgotPasswordPage"
import { HomePage } from "./features/auth/HomePage"
import { InvitationPage } from "./features/auth/InvitationPage"
import { LoginPage } from "./features/auth/LoginPage"
import { ResetPasswordPage } from "./features/auth/ResetPasswordPage"
import { PlaceholderPage } from "./features/home/PlaceholderPage"
import { TopPage } from "./features/home/TopPage"
import { ItemFormPage } from "./features/masters/ItemFormPage"
import { ItemImportPage } from "./features/masters/ItemImportPage"
import { ItemsPage } from "./features/masters/ItemsPage"
import { LocationFormPage } from "./features/masters/LocationFormPage"
import { LocationsPage } from "./features/masters/LocationsPage"
import { MastersPage } from "./features/masters/MastersPage"
import { NameFormPage } from "./features/masters/NameFormPage"
import { NameListPage } from "./features/masters/NameListPage"
import { departmentMaster, purposeMaster, staffMaster } from "./features/masters/nameMasters"
import { HistoryPage } from "./features/movements/HistoryPage"
import { StocksPage } from "./features/movements/StocksPage"
import { StockReductionPage } from "./features/movements/StockReductionPage"
import { TaxRateFormPage } from "./features/tax/TaxRateFormPage"
import { TaxRatesPage } from "./features/tax/TaxRatesPage"
import { MovementPage } from "./features/movements/MovementPage"
import { AppShell } from "./features/shell/AppShell"
import { FlashProvider } from "./features/shell/flash"
import { MessageBoxProvider } from "./features/shell/messageBox"
import { AccountEditPage } from "./features/users/AccountEditPage"
import { AccountsPage } from "./features/users/AccountsPage"
import { ProfilePage } from "./features/users/ProfilePage"

export default function App() {
  return (
    <FlashProvider>
      <MessageBoxProvider>
        <Routes>
          <Route path="/" element={<TopPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/login/:companyCode" element={<LoginPage />} />
        <Route path="/invitation/accept" element={<InvitationPage />} />
        <Route path="/password/forgot" element={<ForgotPasswordPage />} />
        <Route path="/password/reset" element={<ResetPasswordPage />} />
        <Route path="/terms" element={<PlaceholderPage title="利用規約" />} />
        <Route path="/privacy" element={<PlaceholderPage title="プライバシーポリシー" />} />
        <Route element={<AppShell />}>
          <Route path="/home" element={<HomePage />} />
          <Route path="/inbound" element={<MovementPage kind="inbound" />} />
          <Route path="/outbound" element={<MovementPage kind="outbound" />} />
          <Route path="/stocks" element={<StocksPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/movements/:movementId/reduce" element={<StockReductionPage />} />
          <Route path="/masters" element={<MastersPage />} />
          <Route path="/accounts" element={<AccountsPage />} />
          <Route path="/accounts/:accountId" element={<AccountEditPage />} />
          <Route path="/items" element={<ItemsPage />} />
          <Route path="/items/new" element={<ItemFormPage />} />
          <Route path="/items/import" element={<ItemImportPage />} />
          <Route path="/items/:itemId" element={<ItemFormPage />} />
          <Route path="/storage-locations" element={<LocationsPage />} />
          <Route path="/storage-locations/new" element={<LocationFormPage />} />
          <Route path="/storage-locations/:locationId" element={<LocationFormPage />} />
          <Route path="/departments" element={<NameListPage master={departmentMaster} />} />
          <Route path="/departments/new" element={<NameFormPage master={departmentMaster} />} />
          <Route path="/departments/:recordId" element={<NameFormPage master={departmentMaster} />} />
          <Route path="/purposes" element={<NameListPage master={purposeMaster} />} />
          <Route path="/purposes/new" element={<NameFormPage master={purposeMaster} />} />
          <Route path="/purposes/:recordId" element={<NameFormPage master={purposeMaster} />} />
          <Route path="/staff-members" element={<NameListPage master={staffMaster} />} />
          <Route path="/staff-members/new" element={<NameFormPage master={staffMaster} />} />
          <Route path="/staff-members/:recordId" element={<NameFormPage master={staffMaster} />} />
          <Route path="/tax-rates" element={<TaxRatesPage />} />
          <Route path="/tax-rates/:rateId" element={<TaxRateFormPage />} />
          <Route path="/account" element={<ProfilePage />} />
        </Route>
        </Routes>
      </MessageBoxProvider>
    </FlashProvider>
  )
}
